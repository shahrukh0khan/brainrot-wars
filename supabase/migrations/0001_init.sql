-- Brainrot Wars multiplayer.
-- Clients may read `matches` (public state). Hands, decks, plans and unredacted events live in
-- server-only tables that are reached exclusively through the service_role functions below.

create table public.profiles (
  id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 20),
  updated_at timestamptz not null default now()
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'waiting' check (status in ('waiting', 'planning', 'finished')),
  round int not null default 1,
  p0 uuid not null references auth.users (id) on delete cascade,
  p1 uuid references auth.users (id) on delete cascade,
  name0 text not null check (char_length(name0) between 1 and 20),
  name1 text check (char_length(name1) between 1 and 20),
  ready0 boolean not null default false,
  ready1 boolean not null default false,
  snap jsonb not null,
  deadline timestamptz,
  winner text check (winner in ('0', '1', 'draw')),
  rematch_id uuid references public.matches (id) on delete set null,
  version int not null default 1,
  created_at timestamptz not null default now(),
  check (p0 <> p1),
  check (status = 'waiting' or p1 is not null)
);
create index on public.matches (p0);
create index on public.matches (p1);
create index on public.matches (rematch_id);

-- Full engine state: both hands, deck order, seed. Server only.
create table public.match_secret (
  match_id uuid primary key references public.matches (id) on delete cascade,
  state jsonb not null
);

-- Server only: showing an opponent's locked plan early would give the round away.
create table public.submitted_actions (
  match_id uuid not null references public.matches (id) on delete cascade,
  round int not null,
  side int not null check (side in (0, 1)),
  actions jsonb not null,
  created_at timestamptz not null default now(),
  primary key (match_id, round, side)
);

-- Unredacted (contains both players' draws). Server only; the handler redacts per viewer.
create table public.combat_events (
  match_id uuid not null references public.matches (id) on delete cascade,
  round int not null,
  events jsonb not null,
  primary key (match_id, round)
);

create table public.fusion_discoveries (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  fusion text not null check (fusion ~ '^[a-z-]{1,40}$'),
  discovered_at timestamptz not null default now(),
  primary key (user_id, fusion)
);

create table public.replays (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  code text not null check (octet_length(code) between 1 and 131072),
  created_at timestamptz not null default now()
);
create index on public.replays (user_id);

-- ---------- access ----------

alter table public.profiles enable row level security;
alter table public.matches enable row level security;
alter table public.match_secret enable row level security;
alter table public.submitted_actions enable row level security;
alter table public.combat_events enable row level security;
alter table public.fusion_discoveries enable row level security;
alter table public.replays enable row level security;

-- Supabase grants everything on new public tables by default; start from nothing instead.
revoke all on public.profiles, public.matches, public.match_secret, public.submitted_actions,
  public.combat_events, public.fusion_discoveries, public.replays from public, anon, authenticated;
grant select on public.matches to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, delete on public.fusion_discoveries to authenticated;
grant select, insert on public.replays to authenticated;

create policy "participants read their match" on public.matches for select to authenticated
  using ((select auth.uid()) in (p0, p1));
create policy "own profile" on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "own discoveries" on public.fusion_discoveries for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own replays" on public.replays for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Anyone signed in who has a replay's id may read it, but nobody can list other people's replays.
create function public.get_replay(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select code from public.replays where id = p_id
$$;

-- ---------- server functions (service_role only) ----------

create function public.next_deadline() returns timestamptz
language sql volatile set search_path = '' as $$ select clock_timestamp() + interval '75 seconds' $$;

-- Two seconds of grace for plans that were sent just before the displayed deadline.
create function public.is_expired(p_deadline timestamptz) returns boolean
language sql volatile set search_path = '' as $$
  select coalesce(clock_timestamp() > p_deadline + interval '2 seconds', false)
$$;

create function public.create_match(p_user uuid, p_name text, p_state jsonb, p_snap jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  insert into public.profiles (id, name) values (p_user, p_name)
    on conflict (id) do update set name = excluded.name, updated_at = now();
  insert into public.matches (p0, name0, snap) values (p_user, p_name, p_snap) returning id into v_id;
  insert into public.match_secret (match_id, state) values (v_id, p_state);
  return v_id;
end $$;

-- Takes the second seat. 'ok' also when the caller already sits in this match.
create function public.join_match(p_match uuid, p_user uuid, p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if not found then return 'missing'; end if;
  if p_user in (m.p0, m.p1) then return 'ok'; end if;
  if m.p1 is not null then return 'full'; end if;
  insert into public.profiles (id, name) values (p_user, p_name)
    on conflict (id) do update set name = excluded.name, updated_at = now();
  update public.matches set p1 = p_user, name1 = p_name, status = 'planning',
    deadline = public.next_deadline(), version = version + 1 where id = p_match;
  return 'ok';
end $$;

-- One consistent read of everything the handler needs.
create function public.load_match(p_match uuid, p_since int) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select jsonb_build_object(
    'match', to_jsonb(m),
    'state', s.state,
    'expired', m.status = 'planning' and public.is_expired(m.deadline),
    'now', floor(extract(epoch from clock_timestamp()) * 1000),
    'deadline', floor(extract(epoch from m.deadline) * 1000),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('round', a.round, 'side', a.side, 'actions', a.actions))
      from public.submitted_actions a where a.match_id = m.id), '[]'),
    'rounds', coalesce((select jsonb_agg(jsonb_build_object('round', e.round, 'events', e.events) order by e.round)
      from public.combat_events e where e.match_id = m.id and e.round > p_since), '[]'))
  from public.matches m join public.match_secret s on s.match_id = m.id
  where m.id = p_match
$$;

-- Locks in one plan. The first submission for a round wins; repeats are harmless.
create function public.submit_plan(p_match uuid, p_round int, p_side int, p_actions jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if not found then return 'missing'; end if;
  if exists (select from public.submitted_actions where match_id = p_match and round = p_round and side = p_side) then
    return 'duplicate';
  end if;
  if m.status <> 'planning' or m.round <> p_round or public.is_expired(m.deadline) then return 'stale'; end if;
  insert into public.submitted_actions (match_id, round, side, actions) values (p_match, p_round, p_side, p_actions);
  update public.matches set ready0 = ready0 or p_side = 0, ready1 = ready1 or p_side = 1,
    version = version + 1 where id = p_match;
  return 'ok';
end $$;

-- Stores a resolved round exactly once. p_ready0/1 say which plans the caller resolved with: if another
-- plan landed in the meantime the commit is refused, and the caller reloads and tries again.
create function public.commit_round(p_match uuid, p_round int, p_ready0 boolean, p_ready1 boolean,
  p_state jsonb, p_snap jsonb, p_events jsonb, p_winner text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare m public.matches;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or m.status <> 'planning' or m.round <> p_round
    or m.ready0 <> p_ready0 or m.ready1 <> p_ready1
    or not ((m.ready0 and m.ready1) or public.is_expired(m.deadline)) then return false; end if;
  insert into public.combat_events (match_id, round, events) values (p_match, p_round, p_events);
  update public.match_secret set state = p_state where match_id = p_match;
  update public.matches set round = (p_state ->> 'round')::int, snap = p_snap, ready0 = false, ready1 = false,
    winner = p_winner, status = case when p_winner is null then 'planning' else 'finished' end,
    deadline = case when p_winner is null then public.next_deadline() end,
    version = version + 1 where id = p_match;
  return true;
end $$;

-- Creates the follow-up match once, with both seats filled. False while the match is still running.
create function public.create_rematch(p_match uuid, p_state jsonb, p_snap jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare m public.matches; v_id uuid;
begin
  select * into m from public.matches where id = p_match for update;
  if not found or m.status <> 'finished' then return false; end if;
  if m.rematch_id is not null then return true; end if;
  insert into public.matches (status, p0, p1, name0, name1, snap, deadline)
    values ('planning', m.p0, m.p1, m.name0, m.name1, p_snap, public.next_deadline()) returning id into v_id;
  insert into public.match_secret (match_id, state) values (v_id, p_state);
  update public.matches set rematch_id = v_id, version = version + 1 where id = p_match;
  return true;
end $$;

revoke all on function
  public.get_replay(uuid), public.next_deadline(), public.is_expired(timestamptz),
  public.create_match(uuid, text, jsonb, jsonb), public.join_match(uuid, uuid, text),
  public.load_match(uuid, int), public.submit_plan(uuid, int, int, jsonb),
  public.commit_round(uuid, int, boolean, boolean, jsonb, jsonb, jsonb, text),
  public.create_rematch(uuid, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.get_replay(uuid) to authenticated;
grant execute on function
  public.create_match(uuid, text, jsonb, jsonb), public.join_match(uuid, uuid, text),
  public.load_match(uuid, int), public.submit_plan(uuid, int, int, jsonb),
  public.commit_round(uuid, int, boolean, boolean, jsonb, jsonb, jsonb, text),
  public.create_rematch(uuid, jsonb, jsonb)
  to service_role;

-- ---------- realtime ----------

do $$ begin
  if exists (select from pg_publication where pubname = 'supabase_realtime' and not puballtables) then
    alter publication supabase_realtime add table public.matches;
  end if;
end $$;
