import { CARDS, LANES, allLanes, charDef, fusionFor } from './cards.ts';
import { attackOf, cloutFor, other, snapshot, validatePlan } from './engine.ts';
import { rng } from './rng.ts';
import type { Action, CardInst, GameState, Lane, Side } from './types.ts';

/**
 * Seeded heuristic bot. It is handed the full state but only reads its own hand and the
 * public board; the human's hand, deck order and unconfirmed plan are never consulted.
 */
export function botPlan(s: GameState, side: Side): Action[] {
  const next = rng(s.seed * 31 + s.round * 977 + side);
  const me = s.players[side], foe = snapshot(s).lanes[other(side)];
  let clout = s.clout ?? cloutFor(s.round);
  const plan: Action[] = [];
  const hand = [...me.hand];
  const board: ({ uid: string; card: string; sound: string | null } | null)[] = me.lanes.map(u => u && { uid: u.uid, card: u.card, sound: u.sound });
  const cost = (c: CardInst) => CARDS[c.card].cost;
  const commit = (c: CardInst, a: Action) => {
    if (cost(c) > clout || validatePlan(s, side, [...plan, a])) return false;
    plan.push(a); clout -= cost(c); hand.splice(hand.indexOf(c), 1);
    return true;
  };

  // 1. Complete a fusion that's already on the board.
  for (const u of board) if (u) for (const c of [...hand]) {
    const d = CARDS[c.card];
    if (d.kind === 'sound' && fusionFor(u.card as 'cat', d.id) && u.sound !== d.id && next() > 0.15 && commit(c, { type: 'sound', uid: c.uid, target: u.uid })) u.sound = d.id;
  }
  // 2. Deploy, scoring every character/lane pair.
  for (;;) {
    let best: { c: CardInst; lane: Lane; v: number } | null = null;
    for (const c of hand) {
      const d = CARDS[c.card];
      if (d.kind !== 'character' || d.cost > clout) continue;
      for (const lane of allLanes) {
        if (board[lane]) continue;
        const threat = foe[lane];
        let v = d.atk + d.hp * 0.5 + (LANES[lane].faction === d.faction ? 1.5 : 0);
        if (threat) v += Math.min(threat.atk, 6) * 0.9 + (d.atk >= threat.hp ? 2 : 0) + (d.hp > threat.atk ? 1.5 : 0);
        else v += d.atk * 0.4;
        v += next() * 2.5; // the odd imperfect choice
        if (!best || v > best.v) best = { c, lane, v };
      }
    }
    if (!best || (plan.length > 1 && next() < 0.15)) break;
    if (!commit(best.c, { type: 'deploy', uid: best.c.uid, lane: best.lane })) break;
    board[best.lane] = { uid: best.c.uid, card: best.c.card, sound: null };
  }
  // 3. Spend what's left on reactions and spare soundtracks.
  for (const c of [...hand]) {
    const d = CARDS[c.card];
    if (d.cost > clout) continue;
    if (d.kind === 'reaction' && d.target === 'enemy') {
      const t = foe.filter(u => u && !(d.effect === 'stun' && charDef(u.card).immune))
        .sort((a, b) => b!.atk + (d.effect === 'damage' && b!.hp <= d.amount ? 4 : 0) - a!.atk - (d.effect === 'damage' && a!.hp <= d.amount ? 4 : 0))[0];
      if (t && (t.atk >= 3 || (d.effect === 'damage' && t.hp <= d.amount)) && next() > 0.2) commit(c, { type: 'react', uid: c.uid, target: t.uid });
    } else if (d.kind === 'reaction') {
      const lane = allLanes.filter(l => board[l]).sort((a, b) => attackOf(me, b) - attackOf(me, a))[0];
      if (lane !== undefined && next() > 0.35) commit(c, { type: 'react', uid: c.uid, target: board[lane]!.uid });
    } else if (d.kind === 'sound') {
      const u = board.find(x => x && !x.sound && fusionFor(x.card as 'cat', d.id)) ?? board.find(x => x && !x.sound);
      // Keep a track whose fusion partner may still turn up, most of the time.
      if (u && (fusionFor(u.card as 'cat', d.id) || next() > 0.6) && commit(c, { type: 'sound', uid: c.uid, target: u.uid })) u.sound = d.id;
    }
  }
  return plan;
}
