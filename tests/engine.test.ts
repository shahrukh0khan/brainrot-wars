import { describe, expect, it } from 'vitest';
import { CARDS, RULES, STARTER_DECK } from '../src/engine/cards';
import { attackOf, createMatch, redactEvents, resolveRound, validatePlan } from '../src/engine/engine';
import { botPlan } from '../src/engine/bot';
import type { Action, CardId, CharId, EventOf, GameEvent, GameState, Lane, Side, Unit } from '../src/engine/types';

const of = <T extends GameEvent['t']>(ev: GameEvent[], t: T) => ev.filter(e => e.t === t) as EventOf<T>[];
/** A match with chosen hands and board. Hand uids are h{side}-{card}, unit uids u{side}{lane}. */
function setup(o: { hands?: [CardId[], CardId[]]; board?: [(CharId | null)[], (CharId | null)[]]; round?: number; clout?: number } = {}): GameState {
  const s = createMatch(7);
  s.round = o.round ?? 1; s.clout = o.clout ?? 6;
  for (const side of [0, 1] as Side[]) {
    s.players[side].hand = (o.hands?.[side] ?? []).map((card, i) => ({ uid: `h${side}-${card}${i || ''}`, card }));
    s.players[side].lanes = [0, 1, 2].map(l => {
      const c = o.board?.[side][l]; if (!c) return null;
      const d = CARDS[c] as { hp: number };
      return { uid: `u${side}${l}`, card: c, hp: d.hp, maxHp: d.hp, sound: null, fusion: null, tempAtk: 0, stunned: false } as Unit;
    });
  }
  return s;
}
const deploy = (uid: string, lane: Lane): Action => ({ type: 'deploy', uid, lane });
const sound = (uid: string, target: string): Action => ({ type: 'sound', uid, target });
const react = (uid: string, target: string): Action => ({ type: 'react', uid, target });

describe('setup', () => {
  it('deals identical reproducible 15-card decks', () => {
    const s = createMatch(42);
    expect(createMatch(42)).toEqual(s);
    expect(STARTER_DECK).toHaveLength(15);
    for (const p of s.players) {
      expect(p.hand).toHaveLength(4);
      expect([...p.hand, ...p.deck].map(c => c.card).sort()).toEqual([...STARTER_DECK].sort());
    }
  });
  it('always opens with a character', () => {
    for (let i = 0; i < 400; i++) for (const p of createMatch(i).players)
      expect(p.hand.some(c => CARDS[c.card].kind === 'character')).toBe(true);
  });
  it('keeps duplicates in a rigged opening', () => {
    expect(createMatch(4, [undefined, ['npc', 'cat', 'npc']]).players[1].hand.slice(0, 3).map(c => c.card)).toEqual(['npc', 'cat', 'npc']);
  });
  it('supports a rigged tutorial opening without changing deck contents', () => {
    const s = createMatch(1, [['sigma', 'phonk', 'npc', 'cook']]);
    expect(s.players[0].hand.map(c => c.card)).toEqual(['sigma', 'phonk', 'npc', 'cook']);
    expect([...s.players[0].hand, ...s.players[0].deck].map(c => c.card).sort()).toEqual([...STARTER_DECK].sort());
  });
});

describe('validation', () => {
  it('rejects unaffordable, occupied, duplicate, foreign and mistyped plays', () => {
    const s = setup({ hands: [['doge', 'sigma', 'phonk', 'skill'], []], board: [['npc', null, null], [null, 'cat', null]], clout: 3 });
    expect(validatePlan(s, 0, [deploy('h0-doge', 1), deploy('h0-sigma1', 2)])).toMatch(/Clout/);
    expect(validatePlan(s, 0, [deploy('h0-doge', 0)])).toMatch(/occupied/);
    expect(validatePlan(s, 0, [deploy('h0-doge', 1), deploy('h0-doge', 2)])).toMatch(/already/);
    expect(validatePlan(s, 0, [deploy('p1c3', 1)])).toMatch(/hand/);
    expect(validatePlan(s, 0, [deploy('h0-phonk2', 1)])).toMatch(/characters/);
    expect(validatePlan(s, 0, [sound('h0-phonk2', 'u11')])).toMatch(/own/);
    expect(validatePlan(s, 0, [react('h0-skill3', 'u00')])).toMatch(/enemy/);
    expect(validatePlan(s, 0, [deploy('h0-doge', 5 as Lane)])).toMatch(/lane/);
    expect(validatePlan(s, 0, [react('h0-skill3', 'u11')])).toBeNull();
  });
  it('treats an illegal plan as empty', () => {
    const s = setup({ hands: [['doge'], []], clout: 1 });
    expect(of(resolveRound(s, [[deploy('h0-doge', 0)], []]).events, 'deploy')).toHaveLength(0);
  });
});

describe('combat', () => {
  it('lets fresh characters hit Aura directly, with home-lane bonus', () => {
    const { state } = resolveRound(setup({ hands: [['sigma'], []] }), [[deploy('h0-sigma', 2)], []]);
    expect(state.players[1].aura).toBe(20 - 5);
    const off = resolveRound(setup({ hands: [['sigma'], []] }), [[deploy('h0-sigma', 0)], []]);
    expect(off.state.players[1].aura).toBe(20 - 4);
  });
  it('resolves damage simultaneously so both can fall', () => {
    const { state, events } = resolveRound(setup({ board: [['sigma', null, null], ['sigma', null, null]] }), [[], []]);
    expect(state.players.map(p => p.lanes[0])).toEqual([null, null]);
    expect(of(events, 'defeat')).toHaveLength(2);
    expect(state.players.map(p => p.aura)).toEqual([20, 20]);
  });
  it('Nostalgia Boost counts other OG allies only', () => {
    const s = setup({ board: [[null, 'doge', null], [null, null, null]] });
    expect(attackOf(s.players[0], 1)).toBe(4);
    const t = setup({ board: [['melancholy', 'doge', 'npc'], [null, null, null]] });
    expect(attackOf(t.players[0], 1)).toBe(5);
  });
  it('Chill Dude takes one less, never below zero', () => {
    const { state } = resolveRound(setup({ board: [['chill', null, null], ['npc', null, null]] }), [[], []]);
    expect(state.players[0].lanes[0]!.hp).toBe(5);
  });
  it('Melancholy draws when defeated', () => {
    const { events, state } = resolveRound(setup({ board: [['melancholy', null, null], ['doge', null, null]] }), [[], []]);
    expect(of(events, 'draw').filter(e => e.side === 0).map(e => e.reason)).toEqual(['melancholy', 'round']);
    expect(state.players[0].hand).toHaveLength(2);
  });
});

describe('reactions', () => {
  it('Ratio removes a character before it can attack', () => {
    const { state, events } = resolveRound(setup({ hands: [['ratio'], []], board: [[null, null, null], ['cat', null, null]] }), [[react('h0-ratio', 'u10')], []]);
    expect(of(events, 'defeat')).toHaveLength(1);
    expect(state.players[0].aura).toBe(20);
  });
  it('Let Him Cook lasts one round', () => {
    const s = setup({ hands: [['cook'], []], board: [['sigma', null, null], [null, null, null]] });
    const r1 = resolveRound(s, [[react('h0-cook', 'u00')], []]);
    expect(r1.state.players[1].aura).toBe(14);
    expect(resolveRound(r1.state, [[], []]).state.players[1].aura).toBe(10);
  });
  it('Skill Issue stuns, but Sigma is immune', () => {
    const s = setup({ hands: [['skill', 'skill'], []], board: [[null, null, null], ['doge', 'sigma', null]] });
    const { state, events } = resolveRound(s, [[react('h0-skill', 'u10'), react('h0-skill1', 'u11')], []]);
    expect(of(events, 'reaction').map(e => e.result)).toEqual(['hit', 'immune']);
    expect(state.players[0].aura).toBe(16);
    expect(state.players[1].lanes[0]!.stunned).toBe(false); // cleared for next round
  });
  it('fizzles and consumes a reaction whose target is gone, with alternating priority', () => {
    const mk = (round: number) => setup({ round, hands: [['ratio'], ['cook']], board: [[null, null, null], ['cat', null, null]] });
    const plans: [Action[], Action[]] = [[react('h0-ratio', 'u10')], [react('h1-cook', 'u10')]];
    const odd = resolveRound(mk(1), plans);
    expect(of(odd.events, 'fizzle').map(e => e.side)).toEqual([1]);
    expect(odd.state.players[1].hand.some(c => c.card === 'cook' && c.uid === 'h1-cook')).toBe(false);
    expect(of(resolveRound(mk(2), plans).events, 'fizzle')).toHaveLength(0);
  });
});

describe('soundtracks and fusions', () => {
  it('replacing a track never stacks', () => {
    let s = setup({ hands: [['phonk', 'phonk', 'lofi'], []], board: [['npc', null, null], [null, null, null]] });
    s = resolveRound(s, [[sound('h0-phonk', 'u00')], []]).state;
    expect(attackOf(s.players[0], 0)).toBe(3);
    s = resolveRound(s, [[sound('h0-phonk1', 'u00')], []]).state;
    expect(attackOf(s.players[0], 0)).toBe(3);
    s = resolveRound(s, [[sound('h0-lofi2', 'u00')], []]).state;
    expect(attackOf(s.players[0], 0)).toBe(1);
  });
  it('Ultra Sigma: +3 instead of +2, on the turn he lands', () => {
    const { state, events } = resolveRound(setup({ hands: [['sigma', 'phonk'], []] }), [[sound('h0-phonk1', 'h0-sigma'), deploy('h0-sigma', 0)], []]);
    expect(of(events, 'fusion')).toMatchObject([{ fusion: 'ultra-sigma', first: true }]);
    expect(state.players[1].aura).toBe(13);
  });
  it('Infinite Groove strikes twice against characters, once against Aura', () => {
    const s = setup({ hands: [['eurodance'], []], board: [['cat', null, null], ['chill', null, null]] });
    const { events, state } = resolveRound(s, [[sound('h0-eurodance', 'u00')], []]);
    const c = of(events, 'combat')[0];
    expect(c.volleys.map(v => v.length)).toEqual([2, 1]);
    expect(c.volleys[0].find(h => h.side === 0)!.damage).toBe(4); // 2+1+2, minus armour
    expect(state.players[1].lanes[0]).toBeNull();
    const free = resolveRound(setup({ hands: [['eurodance'], []], board: [['cat', null, null], [null, null, null]] }), [[sound('h0-eurodance', 'u00')], []]);
    expect(of(free.events, 'combat')[0].volleys).toHaveLength(1);
  });
  it('Enlightened Chill heals itself and Aura, capped', () => {
    const s = setup({ hands: [['lofi'], []], board: [['chill', null, null], ['cat', null, null]] });
    s.players[0].aura = 19;
    const { events, state } = resolveRound(s, [[sound('h0-lofi', 'u00')], []]);
    expect(of(events, 'heal')).toHaveLength(1);
    expect(state.players[0].lanes[0]!.hp).toBe(5);
    expect(state.players[0].aura).toBe(20);
  });
  it('a lost fusion is dropped when the track changes, and later activations are not first', () => {
    let s = setup({ hands: [['phonk', 'lofi', 'phonk'], []], board: [['sigma', null, null], [null, null, null]] });
    s = resolveRound(s, [[sound('h0-phonk', 'u00')], []]).state;
    s = resolveRound(s, [[sound('h0-lofi1', 'u00')], []]).state;
    expect(s.players[0].lanes[0]!.fusion).toBeNull();
    s.players[1].aura = 20;
    expect(of(resolveRound(s, [[sound('h0-phonk2', 'u00')], []]).events, 'fusion')[0].first).toBe(false);
  });
});

describe('match end', () => {
  it('double knockout is a draw', () => {
    const s = setup({ board: [['sigma', null, null], [null, 'sigma', null]] });
    s.players[0].aura = s.players[1].aura = 2;
    const { state, events } = resolveRound(s, [[], []]);
    expect(state.winner).toBe('draw');
    expect(events.at(-1)).toMatchObject({ t: 'end', reason: 'aura' });
  });
  it('all lanes resolve before the knockout is checked, and a knocked-out player cannot heal', () => {
    const s = setup({ board: [['doge', null, 'npc'], [null, null, 'chill']] });
    s.players[1].aura = 1;
    s.players[1].lanes[2]!.sound = 'lofi'; s.players[1].lanes[2]!.fusion = 'enlightened-chill';
    const { state, events } = resolveRound(s, [[], []]);
    expect(of(events, 'combat')).toHaveLength(2);
    expect(state.winner).toBe(0);
  });
  it('fatigue escalates on an empty deck', () => {
    let s = setup(); s.players[0].deck = [];
    s = resolveRound(s, [[], []]).state; expect(s.players[0].aura).toBe(19);
    s = resolveRound(s, [[], []]).state; expect(s.players[0].aura).toBe(17);
  });
  it('round 12 is decided on Aura', () => {
    const s = setup({ round: RULES.maxRounds }); s.players[0].aura = 9;
    expect(resolveRound(s, [[], []]).state.winner).toBe(1);
    s.players[1].aura = 9;
    expect(resolveRound(s, [[], []]).state.winner).toBe('draw');
  });
  it('a full hand keeps the card in the deck', () => {
    const s = setup({ hands: [Array(7).fill('npc'), []] });
    const n = s.players[0].deck.length, r = resolveRound(s, [[], []]);
    expect(of(r.events, 'handFull')).toHaveLength(1);
    expect(r.state.players[0].deck).toHaveLength(n);
  });
});

describe('bot and determinism', () => {
  it('bot vs bot: 300 seeded matches stay legal, finish and replay identically', () => {
    const wins = { 0: 0, 1: 0, draw: 0 } as Record<string, number>; let rounds = 0, fused = 0;
    for (let seed = 0; seed < 300; seed++) {
      const play = () => {
        let s = createMatch(seed); const all: GameEvent[] = [];
        while (s.winner === null) {
          const plans: [Action[], Action[]] = [botPlan(s, 0), botPlan(s, 1)];
          expect(validatePlan(s, 0, plans[0])).toBeNull(); expect(validatePlan(s, 1, plans[1])).toBeNull();
          const r = resolveRound(s, plans); s = r.state; all.push(...r.events);
          for (const p of s.players) {
            expect(p.aura).toBeGreaterThanOrEqual(0); expect(p.aura).toBeLessThanOrEqual(20); expect(p.hand.length).toBeLessThanOrEqual(7);
            for (const u of p.lanes) if (u) { expect(u.hp).toBeGreaterThan(0); expect(u.hp).toBeLessThanOrEqual(u.maxHp); }
          }
        }
        return { s, all };
      };
      const a = play(); wins[String(a.s.winner)]++; rounds += a.s.round; fused += of(a.all, 'fusion').length;
      if (seed < 20) expect(play()).toEqual(a);
    }
    console.log('bot v bot', wins, 'avg rounds', rounds / 300, 'fusions/match', fused / 300);
  });
  it('does not depend on the human hand', () => {
    const s = createMatch(5), t = createMatch(5);
    t.players[0].hand = []; t.players[0].deck.reverse();
    expect(botPlan(s, 1)).toEqual(botPlan(t, 1));
  });
  it('redacts opponent draws', () => {
    const { events } = resolveRound(createMatch(3), [[], []]);
    expect(of(redactEvents(events, 0), 'draw').map(e => e.card === null)).toEqual([false, true]);
  });
});
