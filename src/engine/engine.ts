import { CARDS, LANES, RULES, STARTER_DECK, allLanes, charDef, fusionDef, fusionFor, soundDef } from './cards.ts';
import { rng, shuffle } from './rng.ts';
import type {
  Action, CardId, CardInst, FusionId, GameEvent, GameState, Lane, PlayerState, Side, Snapshot, Strike, Unit, UnitView,
} from './types.ts';

export const other = (s: Side): Side => (s === 0 ? 1 : 0);
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

// ---------- setup ----------

/** `opening[side]` forces the first cards of that side's (otherwise identical) deck; used by the first-match tutorial. */
export function createMatch(seed: number, opening: [CardId[]?, CardId[]?] = []): GameState {
  const player = (side: Side): PlayerState => {
    const next = rng(seed * 2 + side + 1);
    let deck: CardInst[] = shuffle(STARTER_DECK.map((card, i) => ({ uid: `p${side}c${i}`, card })), next);
    const first: CardInst[] = [];
    for (const card of opening[side] ?? []) {
      const i = deck.findIndex(c => c.card === card);
      if (i >= 0) first.push(...deck.splice(i, 1));
    }
    deck = [...first, ...deck];
    // Guarantee something to play in round one.
    const n = RULES.openingHand;
    if (!deck.slice(0, n).some(c => CARDS[c.card].kind === 'character')) {
      const i = deck.findIndex(c => CARDS[c.card].kind === 'character');
      [deck[0], deck[i]] = [deck[i], deck[0]];
    }
    return { aura: RULES.startAura, hand: deck.slice(0, n), deck: deck.slice(n), lanes: [null, null, null], fatigue: 0 };
  };
  return { seed, round: 1, clout: RULES.startClout, players: [player(0), player(1)], winner: null };
}

export const cloutFor = (round: number) => Math.min(RULES.maxClout, RULES.startClout + round - 1);

// ---------- derived values ----------

/** Attack is always derived, never accumulated, so re-equipping can't stack bonuses. */
export function attackOf(p: PlayerState, lane: number): number {
  const u = p.lanes[lane];
  if (!u) return 0;
  const d = charDef(u.card);
  let atk = d.atk + u.tempAtk;
  if (LANES[lane].faction === d.faction) atk += RULES.homeLaneAtk;
  if (d.allyBoost) atk += p.lanes.filter((a, i) => a && i !== lane && charDef(a.card).faction === d.allyBoost).length;
  if (u.sound) atk += (u.fusion ? fusionDef(u.fusion).atk : soundDef(u.sound).atk) + (d.soundBonus?.[u.sound] ?? 0);
  return Math.max(0, atk);
}

export function snapshot(s: GameState): Snapshot {
  const lanes = (p: PlayerState) => p.lanes.map((u, i): UnitView | null => (u ? { ...u, atk: attackOf(p, i) } : null));
  const [a, b] = s.players;
  return {
    round: s.round, clout: s.clout, aura: [a.aura, b.aura], hand: [a.hand.length, b.hand.length],
    deck: [a.deck.length, b.deck.length], lanes: [lanes(a), lanes(b)],
  };
}

// ---------- validation ----------

export const planCost = (p: PlayerState, plan: Action[]) =>
  plan.reduce((n, a) => n + (CARDS[p.hand.find(c => c.uid === a.uid)?.card as CardId]?.cost ?? 0), 0);

/** Returns null when the whole plan is legal, otherwise a player-facing reason. */
export function validatePlan(s: GameState, side: Side, plan: Action[]): string | null {
  if (s.winner !== null) return 'The match is over.';
  if (!Array.isArray(plan) || plan.length > RULES.maxHand) return 'Invalid plan.';
  const me = s.players[side], foe = s.players[other(side)];
  const used = new Set<string>();
  const friends = new Set(me.lanes.flatMap(u => (u ? [u.uid] : [])));
  const taken = me.lanes.map(u => !!u);
  const sounded = new Set<string>();
  // Deployments count first, so a soundtrack may target a character deployed in the same plan.
  for (const a of plan) {
    const inst = me.hand.find(c => c.uid === a?.uid);
    if (!inst) return 'That card is not in your hand.';
    if (used.has(a.uid)) return 'That card is already planned.';
    used.add(a.uid);
    const kind = CARDS[inst.card].kind;
    if (a.type === 'deploy') {
      if (kind !== 'character') return 'Only characters can be deployed.';
      if (!allLanes.includes(a.lane)) return 'No such lane.';
      if (taken[a.lane]) return 'That lane is occupied.';
      taken[a.lane] = true;
      friends.add(a.uid);
    }
  }
  for (const a of plan) {
    const def = CARDS[me.hand.find(c => c.uid === a.uid)!.card];
    if (a.type === 'sound') {
      if (def.kind !== 'sound') return 'That card is not a soundtrack.';
      if (!friends.has(a.target)) return 'Soundtracks go on your own characters.';
      if (sounded.has(a.target)) return 'One soundtrack per character.';
      sounded.add(a.target);
    } else if (a.type === 'react') {
      if (def.kind !== 'reaction') return 'That card is not a reaction.';
      if (def.target === 'friend' && !friends.has(a.target)) return 'Pick one of your own characters.';
      if (def.target === 'enemy' && !foe.lanes.some(u => u?.uid === a.target)) return 'Pick an enemy character.';
    } else if (a.type !== 'deploy') return 'Invalid action.';
  }
  if (planCost(me, plan) > s.clout) return 'Not enough Clout.';
  return null;
}

// ---------- round resolution ----------

const find = (p: PlayerState, uid: string): { unit: Unit; lane: Lane } | null => {
  const lane = p.lanes.findIndex(u => u?.uid === uid);
  return lane < 0 ? null : { unit: p.lanes[lane]!, lane: lane as Lane };
};

/**
 * Resolves one full round and, if the match goes on, recharges into the next planning phase.
 * Pure: same state + same plans always gives the same result. An illegal plan is treated as empty.
 */
export function resolveRound(prev: GameState, plans: [Action[], Action[]]): { state: GameState; events: GameEvent[] } {
  const s = clone(prev);
  const events: GameEvent[] = [];
  type Bare = GameEvent extends infer E ? (E extends GameEvent ? Omit<E, 'snap'> : never) : never;
  const emit = (e: Bare) => events.push({ ...e, snap: snapshot(s) } as GameEvent);
  const sides: Side[] = [0, 1];
  const seenFusions = new Set<FusionId>(prev.seenFusions ?? []);
  if (s.winner !== null) return { state: s, events };

  const draw = (side: Side, reason: 'round' | 'melancholy') => {
    const p = s.players[side];
    if (!p.deck.length) {
      p.fatigue++;
      p.aura = Math.max(0, p.aura - p.fatigue);
      emit({ t: 'fatigue', side, amount: p.fatigue });
    } else if (p.hand.length >= RULES.maxHand) {
      emit({ t: 'handFull', side });
    } else {
      const card = p.deck.shift()!;
      p.hand.push(card);
      emit({ t: 'draw', side, card, reason });
    }
  };
  const bury = (side: Side, lane: Lane) => {
    const u = s.players[side].lanes[lane]!;
    s.players[side].lanes[lane] = null;
    emit({ t: 'defeat', side, lane, uid: u.uid, card: u.card });
    if (charDef(u.card).drawOnDeath) draw(side, 'melancholy');
  };

  // Reveal: take committed cards out of hand.
  const committed = sides.map(side => {
    const plan = validatePlan(prev, side, plans[side]) ? [] : plans[side];
    const p = s.players[side];
    return plan.map(a => {
      const inst = p.hand.find(c => c.uid === a.uid)!;
      p.hand = p.hand.filter(c => c.uid !== a.uid);
      return { a, card: inst.card };
    });
  });
  emit({ t: 'reveal' });

  // Player one acts first in odd rounds, player two in even rounds.
  const order: Side[] = s.round % 2 ? [0, 1] : [1, 0];
  for (const side of order) for (const { a, card } of committed[side]) if (a.type === 'deploy') {
    const d = charDef(card as Unit['card']);
    s.players[side].lanes[a.lane] = { uid: a.uid, card: d.id, hp: d.hp, maxHp: d.hp, sound: null, fusion: null, tempAtk: 0, stunned: false };
    emit({ t: 'deploy', side, lane: a.lane, uid: a.uid, card: d.id, homeLane: LANES[a.lane].faction === d.faction });
  }
  for (const side of order) for (const { a, card } of committed[side]) if (a.type === 'sound') {
    const { unit, lane } = find(s.players[side], a.target)!; // nothing can remove a unit before this step
    const sound = soundDef(card as 'phonk').id, replaced = unit.sound;
    const fusion = fusionFor(unit.card, sound);
    const wasFused = unit.fusion;
    unit.sound = sound;
    unit.fusion = fusion?.id ?? null;
    emit({ t: 'sound', side, lane, uid: unit.uid, sound, replaced });
    if (fusion && wasFused !== fusion.id) {
      const first = !seenFusions.has(fusion.id);
      seenFusions.add(fusion.id);
      emit({ t: 'fusion', side, lane, uid: unit.uid, fusion: fusion.id, first });
    }
  }
  for (const side of order) for (const { a, card } of committed[side]) if (a.type === 'react') {
    const d = CARDS[card];
    if (d.kind !== 'reaction') continue;
    const targetSide = d.target === 'enemy' ? other(side) : side;
    const hit = find(s.players[targetSide], a.target);
    if (!hit) { emit({ t: 'fizzle', side, card }); continue; }
    const { unit, lane } = hit;
    const at = { side, card: d.id, targetSide, lane, uid: unit.uid, amount: d.amount };
    if (d.effect === 'stun' && charDef(unit.card).immune) { emit({ t: 'reaction', ...at, result: 'immune' }); continue; }
    if (d.effect === 'damage') unit.hp = Math.max(0, unit.hp - d.amount);
    if (d.effect === 'buff') unit.tempAtk += d.amount;
    if (d.effect === 'stun') unit.stunned = true;
    emit({ t: 'reaction', ...at, result: 'hit' });
    if (unit.hp <= 0) bury(targetSide, lane);
  }

  // Combat, left to right. Every volley is simultaneous.
  for (const lane of allLanes) {
    const units = sides.map(side => s.players[side].lanes[lane]);
    if (!units[0] && !units[1]) continue;
    const atk = sides.map(side => attackOf(s.players[side], lane));
    const can = sides.map(side => !!units[side] && !units[side]!.stunned);
    const doubles = sides.map(side => !!units[side]?.fusion && !!fusionDef(units[side]!.fusion!).doubleStrike);
    const volleys: Strike[][] = [];
    for (let v = 0; v < 2; v++) {
      // Extra strikes need a living attacker and a living character to hit.
      if (v > 0 && !units.every(u => u && u.hp > 0)) break;
      const strikers = sides.filter(side => can[side] && (v === 0 || doubles[side]));
      if (!strikers.length) continue;
      const hits = strikers.map((side): Strike => {
        const u = units[side]!, foe = units[other(side)];
        const damage = foe ? Math.max(0, atk[side] - (charDef(foe.card).armor ?? 0)) : atk[side];
        return { side, uid: u.uid, card: u.card, fusion: u.fusion, targetUid: foe?.uid ?? null, damage, left: 0, lethal: false };
      });
      for (const h of hits) {
        const foeSide = other(h.side), foe = units[foeSide];
        if (foe) h.left = foe.hp = Math.max(0, foe.hp - h.damage);
        else h.left = s.players[foeSide].aura = Math.max(0, s.players[foeSide].aura - h.damage);
        h.lethal = h.left === 0;
      }
      volleys.push(hits);
    }
    emit({ t: 'combat', lane, volleys, stunned: sides.filter(side => units[side]?.stunned) });
    for (const side of order) if (units[side] && units[side]!.hp <= 0) bury(side, lane);
  }

  // Post-combat healing. A player already at zero Aura is knocked out and can't be saved.
  for (const side of order) for (const lane of allLanes) {
    const p = s.players[side], u = p.lanes[lane];
    if (!u?.sound) continue;
    const hp = Math.min(soundDef(u.sound).heal, u.maxHp - u.hp);
    if (hp > 0) { u.hp += hp; emit({ t: 'heal', side, lane, uid: u.uid, amount: hp }); }
    const aura = p.aura > 0 ? Math.min(u.fusion ? fusionDef(u.fusion).auraHeal ?? 0 : 0, RULES.startAura - p.aura) : 0;
    if (aura > 0) { p.aura += aura; emit({ t: 'healAura', side, lane, uid: u.uid, amount: aura }); }
  }

  s.seenFusions = [...seenFusions];
  const finish = (reason: 'aura' | 'rounds') => {
    const [a, b] = [s.players[0].aura, s.players[1].aura];
    s.winner = a === b ? 'draw' : a > b ? 0 : 1;
    emit({ t: 'end', winner: s.winner, reason });
    return { state: s, events };
  };
  const down = () => s.players.some(p => p.aura <= 0);
  for (const p of s.players) for (const u of p.lanes) if (u) { u.tempAtk = 0; u.stunned = false; }
  if (down()) return finish('aura');
  if (s.round >= RULES.maxRounds) return finish('rounds');

  s.round++;
  s.clout = cloutFor(s.round);
  emit({ t: 'round', round: s.round });
  for (const side of sides) draw(side, 'round');
  if (down()) return finish('aura'); // fatigue
  return { state: s, events };
}

/** Hides what `viewer` must not know: the identity of cards the opponent draws. */
export const redactEvents = (events: GameEvent[], viewer: Side): GameEvent[] =>
  events.map(e => (e.t === 'draw' && e.side !== viewer ? { ...e, card: null } : e));
