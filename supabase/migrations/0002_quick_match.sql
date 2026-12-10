-- Quick match: whoever scans the QR code is paired with someone already waiting, or waits themselves.
-- `seen_at` is a heartbeat, so nobody is paired with a host who closed the page.
alter table public.matches add column is_open boolean not null default false;
alter table public.matches add column seen_at timestamptz not null default now();
create index on public.matches (created_at) where status = 'waiting' and is_open;

-- Seats the caller in the oldest live open match and returns its id. Returns the caller's own waiting
-- match if nobody else is around, or null if the caller needs to open one.
create function public.quick_match(p_user uuid, p_name text, p_current uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_mine uuid;
begin
  -- One at a time, so two people arriving together can't both miss each other.
  perform pg_advisory_xact_lock(727001);
  -- Someone took the second seat of the caller's match since they last asked.
  if exists (select from public.matches where id = p_current and p0 = p_user and status <> 'waiting') then return p_current; end if;
  select id into v_mine from public.matches where p0 = p_user and status = 'waiting' and is_open order by created_at desc limit 1;
  select id into v_id from public.matches
    where status = 'waiting' and is_open and p0 <> p_user and seen_at > clock_timestamp() - interval '12 seconds'
    order by created_at limit 1 for update;
  if v_id is not null then
    if public.join_match(v_id, p_user, p_name) = 'ok' then
      if v_mine is not null then delete from public.matches where id = v_mine and status = 'waiting'; end if;
      return v_id;
    end if;
  end if;
  if v_mine is not null then update public.matches set seen_at = clock_timestamp() where id = v_mine and status = 'waiting'; end if;
  return v_mine;
end $$;

create function public.open_match(p_match uuid) returns void
language sql security definer set search_path = '' as $$
  update public.matches set is_open = true, seen_at = clock_timestamp() where id = p_match and status = 'waiting'
$$;

create function public.leave_queue(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  update public.matches set is_open = false where p0 = p_user and status = 'waiting' and is_open
$$;

revoke all on function public.quick_match(uuid, text, uuid), public.open_match(uuid), public.leave_queue(uuid) from public, anon, authenticated;
grant execute on function public.quick_match(uuid, text, uuid), public.open_match(uuid), public.leave_queue(uuid) to service_role;
