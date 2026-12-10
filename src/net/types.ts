import type { Action, CardInst, GameEvent, Side, Snapshot, Winner } from '../engine/types.ts';

/** Everything one player is allowed to see about a multiplayer match. */
export interface MatchView {
  matchId: string;
  side: Side;
  status: 'waiting' | 'planning' | 'finished';
  round: number;
  snap: Snapshot;
  /** Only the viewer's own hand. */
  hand: CardInst[];
  ready: [boolean, boolean];
  names: [string, string | null];
  /** Epoch ms when the server will auto-resolve the round. */
  deadline: number | null;
  /** Server clock at the time of the response, for drift correction. */
  now: number;
  winner: Winner;
  /** Set when a rematch has been created; both players move there. */
  rematchId: string | null;
  /** Redacted events of every round resolved after `since`, oldest first. */
  rounds: { round: number; events: GameEvent[] }[];
}

export interface RoomClient {
  create(name: string): Promise<MatchView>;
  join(matchId: string, name: string): Promise<MatchView>;
  /** Pairs with anyone waiting, or waits. Call again every few seconds, with the match it returned, to stay in the queue. */
  quick(name: string, matchId: string | null): Promise<MatchView>;
  unqueue(matchId: string): Promise<MatchView>;
  state(matchId: string, since: number): Promise<MatchView>;
  submit(matchId: string, round: number, plan: Action[]): Promise<MatchView>;
  rematch(matchId: string): Promise<MatchView>;
  /** Calls `onChange` whenever the public match row changes; returns an unsubscribe function. */
  subscribe(matchId: string, onChange: () => void): () => void;
  saveReplay(code: string): Promise<string | null>;
  loadReplay(id: string): Promise<string | null>;
  discover(fusion: string): Promise<void>;
}
