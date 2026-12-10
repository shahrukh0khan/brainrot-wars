import { CARDS, FUSIONS } from '../engine/cards.ts';
import type { CharId, FusionId, GameEvent, Lane, Side, SoundId } from '../engine/types.ts';

/** The smallest record that can re-stage a finishing move. Safe to put in a link. */
export interface ReplayData { v: 1; a: CharId; f: FusionId | null; s: SoundId | null; t: CharId | null; d: number; l: Lane; w: string; o: string; au: [number, number]; r: number; draw?: boolean }

/** Picks the final blow, or the most dramatic strike if the match ended on points. */
export function highlight(events: GameEvent[], winner: Side | 'draw', names: [string, string]): ReplayData | null {
  let best: { score: number; data: ReplayData } | null = null; const end = events[events.length - 1]?.snap; if (!end) return null; const side = winner === 'draw' ? null : winner;
  events.forEach((e, i) => {
    if (e.t !== 'combat') return; const board = events[i - 1]?.snap ?? e.snap;
    for (const volley of e.volleys) for (const h of volley) {
      if (side !== null && h.side !== side) continue; const target = h.targetUid ? board.lanes[1 - h.side].find(u => u?.uid === h.targetUid)?.card ?? null : null;
      const unit = board.lanes[h.side].find(u => u?.uid === h.uid), score = (!h.targetUid && h.lethal ? 100 : 0) + (h.fusion ? 12 : 0) + h.damage * 2 + (h.lethal ? 5 : 0) + i / events.length;
      if (!best || score > best.score) best = { score, data: { v: 1, a: h.card, f: h.fusion, s: unit?.sound ?? null, t: target, d: h.damage, l: e.lane, w: names[h.side], o: names[1 - h.side], au: h.side === 0 ? [end.aura[0], end.aura[1]] : [end.aura[1], end.aura[0]], r: end.round, ...(winner === 'draw' ? { draw: true } : {}) } };
    }
  });
  return (best as { data: ReplayData } | null)?.data ?? null;
}
export function encode(d: ReplayData) { return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(d)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
/** Links are untrusted input: rebuild the object field by field and reject anything odd. */
export function decode(code: string): ReplayData | null {
  try {
    if (code.length > 2000) return null; const j = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))));
    const char = (x: unknown) => typeof x === 'string' && Object.hasOwn(CARDS, x) && CARDS[x as CharId].kind === 'character', n = (x: unknown, hi: number) => Math.max(0, Math.min(hi, Math.round(Number(x)) || 0)), name = (x: unknown) => String(x ?? 'guest').slice(0, 24);
    if (j?.v !== 1 || !char(j.a) || (j.t !== null && !char(j.t))) return null;
    return { v: 1, a: j.a, f: FUSIONS.some(f => f.id === j.f && f.card === j.a) ? j.f : null, s: ['phonk', 'eurodance', 'lofi'].includes(j.s) ? j.s : null, t: j.t, d: n(j.d, 99), l: n(j.l, 2) as Lane, w: name(j.w), o: name(j.o), au: [n(j.au?.[0], 20), n(j.au?.[1], 20)], r: n(j.r, 12), draw: !!j.draw };
  } catch { return null; }
}
