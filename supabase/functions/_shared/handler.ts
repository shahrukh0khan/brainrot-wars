import { createMatch, redactEvents, resolveRound, snapshot, validatePlan } from './engine/engine.ts';
import { shuffle } from './engine/rng.ts';
import type { Action, GameEvent, GameState, Side } from './engine/types.ts';
import type { MatchView } from './net/types.ts';

/** All persistence goes through the SQL functions of 0001_init.sql, called as service_role. */
export interface Store { rpc(fn: string, args: Record<string, unknown>): Promise<unknown> }

/** An error whose message is meant for the player. */
export class RoomError extends Error {}

interface Loaded {
  match: {
    id: string; status: MatchView['status']; round: number; p0: string; p1: string | null;
    name0: string; name1: string | null; ready0: boolean; ready1: boolean; rematch_id: string | null;
  };
  state: GameState;
  expired: boolean;
  now: number;
  deadline: number | null;
  plans: { round: number; side: Side; actions: Action[] }[];
  rounds: { round: number; events: GameEvent[] }[];
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const random32 = () => crypto.getRandomValues(new Uint32Array(1))[0];

/**
 * A 32-bit seed shared by both decks could be brute-forced from one player's own draws and would then
 * reveal the opponent's deck. So each side gets its own seed, and the undrawn cards are shuffled again
 * with a cryptographic source.
 */
function deal(): GameState {
  const state = createMatch(random32());
  state.players[1] = createMatch(random32()).players[1];
  for (const p of state.players) p.deck = shuffle(p.deck, () => random32() / 2 ** 32);
  return state;
}

function cleanName(v: unknown): string {
  if (typeof v !== 'string') return 'Player';
  // Control characters, lone surrogates and text-direction overrides.
  const text = v.slice(0, 200).replace(/[\p{Cc}\p{Cs}\s‪-‮⁦-⁩]+/gu, ' ').trim();
  return [...text].slice(0, 20).join('').trim() || 'Player';
}

const load = async (store: Store, id: string, since: number) =>
  (await store.rpc('load_match', { p_match: id, p_since: since })) as Loaded | null;

/** Loads the match as seen by a participant, first resolving the round if it is due. */
async function settled(store: Store, id: string, userId: string, since: number): Promise<{ m: Loaded; side: Side }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const m = await load(store, id, since);
    if (!m) throw new RoomError('That match doesn’t exist. Check the invite link.');
    const side = m.match.p0 === userId ? 0 : m.match.p1 === userId ? 1 : null;
    if (side === null) throw new RoomError('You’re not a player in this match.');
    const { status, round, ready0, ready1 } = m.match;
    if (status !== 'planning' || !((ready0 && ready1) || m.expired)) return { m, side };

    const plan = (s: Side) => m.plans.find(p => p.round === round && p.side === s)?.actions ?? [];
    const { state, events } = resolveRound(m.state, [plan(0), plan(1)]);
    // Returns false when another request got there first; either way the next pass reads the result.
    await store.rpc('commit_round', {
      p_match: id, p_round: round, p_ready0: ready0, p_ready1: ready1, p_state: state, p_snap: snapshot(state),
      p_events: events, p_winner: state.winner === null ? null : String(state.winner),
    });
  }
  throw new RoomError('The match is busy. Try again.');
}

async function view(store: Store, id: string, userId: string, since = 0): Promise<MatchView> {
  const { m, side } = await settled(store, id, userId, since);
  const { match, state } = m;
  return {
    matchId: match.id, side, status: match.status, round: state.round, snap: snapshot(state),
    hand: state.players[side].hand, ready: [match.ready0, match.ready1], names: [match.name0, match.name1],
    deadline: m.deadline, now: m.now, winner: state.winner, rematchId: match.rematch_id,
    rounds: m.rounds.map(r => ({ round: r.round, events: redactEvents(r.events, side) })),
  };
}

async function submit(store: Store, id: string, userId: string, round: unknown, plan: unknown): Promise<MatchView> {
  if (typeof round !== 'number' || !Number.isInteger(round) || round < 1 || round > 1000) throw new RoomError('Invalid round.');
  const { m, side } = await settled(store, id, userId, round);
  const done = () => view(store, id, userId, round - 1); // includes this round's events once it is resolved
  // A retry of something already locked in, even if that round has been resolved since.
  if (m.plans.some(p => p.round === round && p.side === side)) return done();
  if (m.match.status === 'finished') throw new RoomError('The match is over.');
  if (m.match.status === 'waiting') throw new RoomError('Waiting for an opponent to join.');
  if (round < m.match.round) throw new RoomError(`Time ran out for round ${round}.`);
  if (round > m.match.round) throw new RoomError(`Round ${round} isn’t open. The match is on round ${m.match.round}.`);

  const problem = validatePlan(m.state, side, plan as Action[]);
  if (problem) throw new RoomError(problem);
  // Keep only the fields the engine knows.
  const actions = (plan as Action[]).map((a): Action =>
    a.type === 'deploy' ? { type: a.type, uid: a.uid, lane: a.lane } : { type: a.type, uid: a.uid, target: a.target });
  const result = await store.rpc('submit_plan', { p_match: id, p_round: round, p_side: side, p_actions: actions });
  if (result !== 'ok' && result !== 'duplicate') throw new RoomError(`Time ran out for round ${round}.`);
  return done();
}

/** Runs one request of an authenticated user. Throws RoomError with a player-readable message. */
export async function handle(store: Store, userId: string, body: unknown): Promise<MatchView> {
  if (!body || typeof body !== 'object' || Array.isArray(body) || JSON.stringify(body).length > 8192) throw new RoomError('Invalid request.');
  const b = body as Record<string, unknown>;

  if (b.action === 'create') {
    const state = deal();
    const id = await store.rpc('create_match', { p_user: userId, p_name: cleanName(b.name), p_state: state, p_snap: snapshot(state) });
    return view(store, id as string, userId);
  }

  // Called repeatedly while waiting: it doubles as the heartbeat that keeps the caller's seat live.
  if (b.action === 'quick') {
    const name = cleanName(b.name);
    const found = await store.rpc('quick_match', {
      p_user: userId, p_name: name, p_current: typeof b.matchId === 'string' && UUID.test(b.matchId) ? b.matchId : null,
    });
    if (typeof found === 'string') return view(store, found, userId);
    const state = deal();
    const id = await store.rpc('create_match', { p_user: userId, p_name: name, p_state: state, p_snap: snapshot(state) }) as string;
    await store.rpc('open_match', { p_match: id });
    return view(store, id, userId);
  }

  if (typeof b.matchId !== 'string' || !UUID.test(b.matchId)) throw new RoomError('That invite link isn’t valid.');
  const id = b.matchId.toLowerCase();
  switch (b.action) {
    case 'join': {
      const result = await store.rpc('join_match', { p_match: id, p_user: userId, p_name: cleanName(b.name) });
      if (result === 'full') throw new RoomError('This match already has two players.');
      return view(store, id, userId);
    }
    case 'state':
      return view(store, id, userId, Number.isInteger(b.since) ? Math.min(Math.max(b.since as number, 0), 1000) : 0);
    case 'unqueue':
      await store.rpc('leave_queue', { p_user: userId });
      return view(store, id, userId);
    case 'submit':
      return submit(store, id, userId, b.round, b.plan);
    case 'rematch': {
      await settled(store, id, userId, 0);
      const state = deal();
      if (!await store.rpc('create_rematch', { p_match: id, p_state: state, p_snap: snapshot(state) }))
        throw new RoomError('Finish this match first.');
      return view(store, id, userId);
    }
    default:
      throw new RoomError('Invalid request.');
  }
}
