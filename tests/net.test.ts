import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { botPlan } from '../src/engine/bot.ts';
import { validatePlan } from '../src/engine/engine.ts';
import type { Action, GameState, Side } from '../src/engine/types.ts';
import type { MatchView } from '../src/net/types.ts';
import { createLocalRooms, type LocalRooms } from '../scripts/dev-rooms.ts';
// @ts-expect-error plain script without types
import { copies } from '../scripts/sync-engine.mjs';
import { handle, type Store } from '../supabase/functions/_shared/handler.ts';

const A = '00000000-0000-4000-8000-00000000000a', B = '00000000-0000-4000-8000-00000000000b', C = '00000000-0000-4000-8000-00000000000c';
let db: LocalRooms;
beforeAll(async () => { db = await createLocalRooms(); for (const u of [A, B, C]) await db.addUser(u); });
afterAll(() => db.pg.close());

const ask = (user: string, body: Record<string, unknown>) => handle(db.store, user, body);
const submit = (user: string, matchId: string, round: number, plan: Action[] = []) => ask(user, { action: 'submit', matchId, round, plan });
const state = (user: string, matchId: string, since = 0) => ask(user, { action: 'state', matchId, since });
const secret = async (id: string) => (await db.pg.query<{ state: GameState }>('select state from match_secret where match_id = $1', [id])).rows[0].state;
const count = async (table: string, id: string) => (await db.pg.query<{ n: number }>(`select count(*)::int as n from ${table} where match_id = $1`, [id])).rows[0].n;
const expire = (id: string, seconds = 3) => db.pg.query(`update matches set deadline = now() - make_interval(secs => $2) where id = $1`, [id, seconds]);
async function start() {
  const a = await ask(A, { action: 'create', name: 'Ann' });
  return { id: a.matchId, b: await ask(B, { action: 'join', matchId: a.matchId, name: 'Ben' }) };
}
async function playOut(id: string) {
  for (let v = await state(A, id); v.status === 'planning'; v = await state(A, id)) {
    const s = await secret(id);
    await Promise.all([submit(A, id, v.round, botPlan(s, 0)), submit(B, id, v.round, botPlan(s, 1))]);
  }
}

describe('rooms', () => {
  it('creates, joins and rejects a third player', async () => {
    const a = await ask(A, { action: 'create', name: '  Ann\u0000‮ ' });
    expect(a).toMatchObject({ side: 0, status: 'waiting', round: 1, names: ['Ann', null], deadline: null, rematchId: null, rounds: [] });
    expect(a.hand).toHaveLength(4);
    await expect(submit(A, a.matchId, 1)).rejects.toThrow('Waiting for an opponent');
    expect(await ask(A, { action: 'join', matchId: a.matchId, name: 'x' })).toMatchObject({ side: 0, status: 'waiting' });

    const b = await ask(B, { action: 'join', matchId: a.matchId, name: 'Ben' });
    expect(b).toMatchObject({ side: 1, status: 'planning', names: ['Ann', 'Ben'], ready: [false, false] });
    expect(Math.abs(b.deadline! - b.now - 75_000)).toBeLessThan(2000);
    expect(await ask(B, { action: 'join', matchId: a.matchId, name: 'x' })).toMatchObject({ side: 1, names: ['Ann', 'Ben'] });

    await expect(ask(C, { action: 'join', matchId: a.matchId, name: 'Cy' })).rejects.toThrow('already has two players');
    for (const action of ['state', 'submit', 'rematch'])
      await expect(ask(C, { action, matchId: a.matchId, round: 1, plan: [] })).rejects.toThrow('not a player');
  });

  it('gives the second seat to exactly one of two racing players', async () => {
    const { matchId } = await ask(A, { action: 'create', name: 'Ann' });
    const r = await Promise.allSettled([B, C].map(u => ask(u, { action: 'join', matchId, name: 'x' })));
    expect(r.map(x => x.status).sort()).toEqual(['fulfilled', 'rejected']);
  });

  it('quick match pairs two strangers, skips abandoned hosts and leaves private rooms alone', async () => {
    const quick = (u: string, name: string) => ask(u, { action: 'quick', name });
    await ask(C, { action: 'create', name: 'Private' });
    const a = await quick(A, 'Ann');
    expect(a.status).toBe('waiting');
    expect((await quick(A, 'Ann')).matchId).toBe(a.matchId); // heartbeat, not a second room
    const b = await quick(B, 'Ben');
    expect(b).toMatchObject({ matchId: a.matchId, status: 'planning', side: 1 });
    expect(await ask(A, { action: 'quick', name: 'Ann', matchId: a.matchId })).toMatchObject({ matchId: a.matchId, status: 'planning', side: 0 });
    const gone = await quick(A, 'Ann');
    expect(gone.matchId).not.toBe(a.matchId);
    await db.pg.query(`update matches set seen_at = now() - interval '1 minute' where id = $1`, [gone.matchId]);
    const c = await quick(C, 'Cy');
    expect(c.status).toBe('waiting');
    await ask(C, { action: 'unqueue', matchId: c.matchId });
    expect((await quick(B, 'Ben')).status).toBe('waiting');
  });
  it('rejects malformed requests with readable messages', async () => {
    const { id } = await start();
    for (const body of [null, [], 'x', { action: 'nope', matchId: id }, { action: 'state', matchId: id, pad: 'x'.repeat(9000) }])
      await expect(handle(db.store, A, body)).rejects.toThrow('Invalid request.');
    await expect(state(A, 'abc')).rejects.toThrow('invite link');
    await expect(state(A, C)).rejects.toThrow('doesn’t exist');
    for (const round of ['1', 1.5, 1e12, null]) await expect(ask(A, { action: 'submit', matchId: id, round, plan: [] })).rejects.toThrow('Invalid round.');
    for (const plan of [null, 'x', {}, [null], [{ type: 'deploy' }], Array(8).fill({})])
      await expect(ask(A, { action: 'submit', matchId: id, round: 1, plan })).rejects.toThrow(/Invalid plan|not in your hand/);
    expect(await count('submitted_actions', id)).toBe(0);
  });
});

describe('hidden information', () => {
  it('never shows the opponent’s hand, plan, draws or the seed', async () => {
    const { id } = await start();
    const s0 = await secret(id);
    const waiting = await submit(A, id, 1, botPlan(s0, 0));
    expect(waiting).toMatchObject({ ready: [true, false], rounds: [] });
    const b = await state(B, id);
    expect(b.ready).toEqual([true, false]);
    for (const c of [...s0.players[0].hand, ...s0.players[0].deck]) expect(JSON.stringify(b)).not.toContain(`"${c.uid}"`);

    const after = await submit(B, id, 1);
    const s1 = await secret(id);
    for (const v of [after, await state(A, id)] as MatchView[]) {
      const foe = s1.players[v.side === 0 ? 1 : 0], text = JSON.stringify(v);
      for (const c of [...foe.hand, ...foe.deck]) expect(text).not.toContain(`"${c.uid}"`);
      expect(text).not.toMatch(/"(seed|deck)":[^[]/);
      const draws = v.rounds[0].events.filter(e => e.t === 'draw');
      expect(draws.some(e => e.side === v.side && e.card)).toBe(true);
      expect(draws.filter(e => e.side !== v.side).every(e => e.card === null)).toBe(true);
      expect(v.hand).toEqual(s1.players[v.side].hand);
    }
    // The row clients can read directly.
    const row = JSON.stringify((await db.pg.query('select * from matches where id = $1', [id])).rows[0]);
    expect(row).not.toContain('seed');
    for (const p of s1.players) for (const c of [...p.hand, ...p.deck]) expect(row).not.toContain(`"${c.uid}"`);
  });

  it('enforces row level security and grants', async () => {
    const { id } = await start();
    const rows = (user: string, sql: string, args: unknown[] = []) => db.asUser(user, async tx => (await tx.query(sql, args)).rows);
    expect(await rows(A, 'select id from matches where id = $1', [id])).toHaveLength(1);
    expect(await rows(B, 'select id from matches where id = $1', [id])).toHaveLength(1);
    expect(await rows(C, 'select id from matches where id = $1', [id])).toHaveLength(0);
    for (const table of ['match_secret', 'submitted_actions', 'combat_events'])
      for (const sql of [`select * from ${table}`, `delete from ${table}`]) await expect(rows(A, sql)).rejects.toThrow('permission denied');
    for (const sql of [`update matches set winner = '0'`, 'delete from matches', `select load_match('${id}', 0)`,
      `select join_match('${id}', '${C}', 'x')`, `select submit_plan('${id}', 1, 1, '[]')`, `select create_match('${A}', 'x', '{}', '{}')`,
      `select commit_round('${id}', 1, false, false, '{}', '{}', '[]', '0')`, `select create_rematch('${id}', '{}', '{}')`])
      await expect(rows(A, sql)).rejects.toThrow('permission denied');
    await expect(db.pg.transaction(async tx => { await tx.exec('set local role anon'); await tx.query('select * from matches'); })).rejects.toThrow('permission denied');
  });

  it('keeps profiles and discoveries private, and replays readable by id only', async () => {
    const q = <T,>(user: string, sql: string, args: unknown[] = []) => db.asUser(user, async tx => (await tx.query<T>(sql, args)).rows);
    await q(A, `insert into fusion_discoveries (fusion) values ('ultra-sigma')`);
    expect(await q(B, 'select * from fusion_discoveries')).toHaveLength(0);
    expect(await q(C, `select * from profiles where id <> '${C}'`)).toHaveLength(0);
    await expect(q(B, `insert into fusion_discoveries (user_id, fusion) values ('${A}', 'x')`)).rejects.toThrow('row-level security');
    const [{ id }] = await q<{ id: string }>(A, `insert into replays (code) values ('abc') returning id`);
    expect(await q(B, 'select * from replays')).toHaveLength(0);
    expect(await q(B, 'select get_replay($1) as code', [id])).toEqual([{ code: 'abc' }]);
    await expect(q(A, `insert into replays (code) values (repeat('x', 131073))`)).rejects.toThrow('check constraint');
  });
});

describe('rounds', () => {
  it('treats a repeated submission as already done', async () => {
    const { id } = await start();
    const plan = botPlan(await secret(id), 0);
    await submit(A, id, 1, plan);
    expect(await submit(A, id, 1, [])).toMatchObject({ round: 1, ready: [true, false] });
    expect((await db.pg.query<{ actions: Action[] }>('select actions from submitted_actions where match_id = $1', [id])).rows).toEqual([{ actions: plan }]);
    await submit(B, id, 1);
    const late = await submit(A, id, 1, plan); // the retry arrives after the round was resolved
    expect(late.round).toBe(2);
    expect(late.rounds.map(r => r.round)).toEqual([1]);
    expect(await count('combat_events', id)).toBe(1);
  });

  it('rejects the wrong round and illegal plans', async () => {
    const { id } = await start();
    await expect(submit(A, id, 2)).rejects.toThrow('on round 1');
    const s = await secret(id);
    const foreign: Action[] = [{ type: 'deploy', uid: s.players[1].hand[0].uid, lane: 0 }];
    await expect(submit(A, id, 1, foreign)).rejects.toThrow(validatePlan(s, 0, foreign)!);
    const undrawn: Action[] = [{ type: 'deploy', uid: s.players[0].deck[0].uid, lane: 0 }];
    await expect(submit(A, id, 1, undrawn)).rejects.toThrow('not in your hand');
    expect((await state(A, id)).ready).toEqual([false, false]);
  });

  it('resolves exactly once under concurrent requests', async () => {
    const { id } = await start();
    const s = await secret(id);
    await Promise.all([
      ...[1, 2, 3].flatMap(() => [submit(A, id, 1, botPlan(s, 0)), submit(B, id, 1, botPlan(s, 1))]),
      ...[1, 2, 3].flatMap(() => [state(A, id), state(B, id)]),
    ]);
    expect((await state(A, id)).round).toBe(2);
    expect(await count('combat_events', id)).toBe(1);
    expect(await count('submitted_actions', id)).toBe(2);
  });

  it('lets only one of two commits of the same round through', async () => {
    const { id } = await start();
    // Both callers read the state with both plans in, and only then commit.
    let waiting = 0, release = () => {};
    const gate = new Promise<void>(r => { release = r; });
    const results: unknown[] = [];
    const held: Store = {
      async rpc(fn, args) {
        if (fn !== 'commit_round') return db.store.rpc(fn, args);
        if (++waiting === 2) release();
        await gate;
        const ok = await db.store.rpc(fn, args);
        results.push(ok);
        return ok;
      },
    };
    await submit(A, id, 1);
    await db.store.rpc('submit_plan', { p_match: id, p_round: 1, p_side: 1, p_actions: [] });
    const views = await Promise.all([A, B].map(u => handle(held, u, { action: 'state', matchId: id, since: 0 })));
    expect(results.sort()).toEqual([false, true]);
    expect(views.map(v => v.round)).toEqual([2, 2]);
  });

  it('refuses a commit that would drop a plan it has not seen', async () => {
    const { id } = await start();
    await submit(A, id, 1);
    await expire(id);
    const s = await secret(id);
    expect(await db.store.rpc('commit_round', { p_match: id, p_round: 1, p_ready0: false, p_ready1: false, p_state: s, p_snap: {}, p_events: [], p_winner: null })).toBe(false);
  });

  it('resolves with empty plans after the deadline, but not within the grace period', async () => {
    const { id } = await start();
    const plan = botPlan(await secret(id), 0);
    await submit(A, id, 1, plan);
    await expire(id, 1);
    expect((await state(A, id)).round).toBe(1);
    await expire(id);
    const v = await state(A, id);
    expect(v).toMatchObject({ round: 2, ready: [false, false] });
    expect(v.deadline! - v.now).toBeGreaterThan(70_000);
    const sides = v.rounds[0].events.flatMap(e => (e.t === 'deploy' ? [e.side] : []));
    expect(sides.length).toBeGreaterThan(0);
    expect(sides.every(s => s === 0)).toBe(true);
    await expect(submit(B, id, 1)).rejects.toThrow('Time ran out for round 1.');
  });

  it('returns only the missed rounds after a reconnect', async () => {
    const { id } = await start();
    for (const round of [1, 2, 3]) { await submit(A, id, round); await submit(B, id, round); }
    expect((await state(A, id, 1)).rounds.map(r => r.round)).toEqual([2, 3]);
    expect((await state(A, id, 3)).rounds).toEqual([]);
    expect((await ask(B, { action: 'join', matchId: id, name: 'Ben' })).rounds).toHaveLength(3);
  });
});

describe('whole matches', () => {
  it('plays to the end, then accepts nothing but one rematch', async () => {
    const { id } = await start();
    await expect(ask(A, { action: 'rematch', matchId: id })).rejects.toThrow('Finish this match first.');
    await playOut(id);
    const [a, b] = [await state(A, id), await state(B, id)];
    expect(a.status).toBe('finished');
    expect(a.winner).not.toBeNull();
    expect(b.winner).toBe(a.winner);
    expect(a.deadline).toBeNull();
    expect(a.rounds.at(-1)!.events.at(-1)!.t).toBe('end');
    expect(a.rounds.map(r => r.round)).toEqual(a.rounds.map((_, i) => i + 1));
    const before = await count('submitted_actions', id);
    await expect(submit(A, id, a.rounds.length + 1)).rejects.toThrow('The match is over.');
    expect(await count('submitted_actions', id)).toBe(before);

    const ids = (await Promise.all([A, B, A, B].map(u => ask(u, { action: 'rematch', matchId: id })))).map(v => v.rematchId);
    expect(new Set(ids).size).toBe(1);
    expect((await state(B, id)).rematchId).toBe(ids[0]);
    for (const [user, side] of [[A, 0], [B, 1]] as [string, Side][])
      expect(await state(user, ids[0]!)).toMatchObject({ side, status: 'planning', round: 1, names: ['Ann', 'Ben'], rematchId: null });
    await playOut(ids[0]!);
    expect((await state(A, ids[0]!)).status).toBe('finished');
  });
});

describe('setup', () => {
  it('keeps the server copy of the engine in sync (node scripts/sync-engine.mjs)', () => {
    for (const { to, text } of copies()) expect(readFileSync(to, 'utf8') === text, to).toBe(true);
  });

  it('publishes matches to realtime, and migrates where that publication does not exist', async () => {
    const tables = (await db.pg.query(`select tablename from pg_publication_tables where pubname = 'supabase_realtime'`)).rows;
    expect(tables).toEqual([{ tablename: 'matches' }]);
    await (await createLocalRooms(false)).pg.close();
  });
});
