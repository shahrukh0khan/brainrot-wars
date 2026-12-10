import { audio } from '../audio/audio.ts';
import { botPlan } from '../engine/bot.ts';
import { CARDS, FUSIONS, LANES } from '../engine/cards.ts';
import { createMatch, planCost, resolveRound, snapshot, validatePlan, redactEvents } from '../engine/engine.ts';
import type { Action, CardId, CardInst, CharId, FusionId, GameEvent, GameState, Lane, Side, Snapshot, Winner } from '../engine/types.ts';
import { createRooms, roomsMode } from '../net/client.ts';
import type { MatchView, RoomClient } from '../net/types.ts';
import { decode, encode, highlight, type ReplayData } from '../replay/data.ts';
import { wait, type Stage } from '../stage/Stage.ts';

export interface UI {
  screen: 'loading' | 'title' | 'lobby' | 'match' | 'result' | 'clip';
  progress: number; mode: 'solo' | 'room'; side: Side; names: [string, string]; snap: Snapshot | null; hand: CardInst[]; plan: Action[]; selected: string | null; busy: boolean;
  ready: [boolean, boolean]; deadline: number | null; aura: [number, number]; auraHit: { side: Side; delta: number; id: number } | null; winner: Winner; toast: { text: string; id: number } | null; tutorial: boolean;
  found: FusionId[]; newFound: FusionId | null; lobby: { link: string; error: string | null; busy: boolean; quick?: boolean } | null; invite: string | null; scanned: boolean; replay: ReplayData | null; panel: 'settings' | 'memedex' | 'rules' | null; inspect: { card: CardId; fusion: FusionId | null } | null;
  muted: boolean; music: number; fx: number; reduced: boolean; low: boolean; fast: boolean;
}
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const guest = () => `${pick(['Feral', 'Certified', 'Buffering', 'Cursed', 'Lowkey', 'Verified', 'Unhinged', 'Terminal'])} ${pick(['Scroller', 'Lurker', 'Goblin', 'Moderator', 'Reply Guy', 'Toaster', 'Pigeon', 'Intern'])}`;
/** Pages inside a sandboxed viewer can't share their own URL or start downloads. */
export const embedded = (() => { try { return window.self !== window.top; } catch { return true; } })();
export const onlineMode = embedded ? 'off' : roomsMode;
const SOLO_SECONDS = 75;

export class Game {
  s: UI; private subs = new Set<() => void>(); stage!: Stage; private solo: GameState | null = null; private rooms: RoomClient | null = null; private room: { id: string; since: number; unsub: () => void } | null = null;
  private log: GameEvent[] = []; private pumping = false; private pending: MatchView | null = null; private ids = 0; private run = 0; private timer = 0; private clipAbort: AbortController | null = null; myName: string;
  constructor() {
    this.myName = read('bw.name', ''); if (!this.myName) write('bw.name', (this.myName = guest()));
    const hash = location.hash.slice(1); const reduced = read('bw.reduced', matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.s = { screen: 'loading', progress: 0, mode: 'solo', side: 0, names: [this.myName, ''], snap: null, hand: [], plan: [], selected: null, busy: false, ready: [false, false], deadline: null, aura: [20, 20], auraHit: null, winner: null, toast: null, tutorial: false, found: read('bw.dex', []), newFound: null, lobby: null, invite: hash.startsWith('join-') ? hash.slice(5) : null, scanned: hash === 'play', replay: hash.startsWith('r-') ? decode(hash.slice(2)) : null, panel: null, inspect: null, muted: audio.muted, music: audio.musicVol, fx: audio.fxVol, reduced, low: read('bw.low', false), fast: false };
    if (hash.startsWith('clip-')) void this.client()?.loadReplay(hash.slice(5)).then(c => { const d = c && decode(c); if (d) this.set({ replay: d, screen: this.s.screen === 'title' ? 'clip' : this.s.screen }); }).catch(() => {});
    window.setInterval(() => this.clock(), 500);
  }
  sub = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  get = () => this.s;
  set(p: Partial<UI>) { this.s = { ...this.s, ...p }; this.subs.forEach(f => f()); }
  toast(text: string) { const id = ++this.ids; this.set({ toast: { text, id } }); setTimeout(() => { if (this.s.toast?.id === id) this.set({ toast: null }); }, 2400); }
  private client() { if (onlineMode === 'off') return null; return (this.rooms ??= createRooms()); }

  attach(stage: Stage) {
    this.stage = stage; stage.reduced = this.s.reduced; if (this.s.low) stage.setLow(true); stage.onLow = () => this.set({ low: true });
    stage.onAura = (side, value, delta) => { const aura = [...this.s.aura] as [number, number]; aura[side] = value; this.set({ aura, auraHit: { side, delta, id: ++this.ids } }); if (delta < 0) document.body.animate([{ transform: 'translate(0,0)' }, { transform: `translate(${side === this.s.side ? -7 : 4}px,4px)` }, { transform: 'translate(0,0)' }], this.s.reduced ? 0 : 140); };
  }
  ready() { this.stage.showcase(true); this.set({ screen: this.s.replay ? 'clip' : 'title' }); }
  /** Any first tap unlocks sound. */
  gesture() { audio.init(); if (this.s.screen === 'title' || this.s.screen === 'lobby') void audio.music('menu', { fade: 1 }); }

  // ---------- settings ----------
  setting(p: Partial<Pick<UI, 'muted' | 'music' | 'fx' | 'reduced' | 'low'>>) {
    this.set(p); if (p.muted !== undefined) audio.setMuted(p.muted); if (p.music !== undefined) audio.setMusic(p.music); if (p.fx !== undefined) audio.setFx(p.fx);
    if (p.reduced !== undefined) { this.stage.reduced = p.reduced; write('bw.reduced', p.reduced); } if (p.low !== undefined) { this.stage.setLow(p.low); write('bw.low', p.low); }
  }

  // ---------- solo ----------
  playSolo() {
    this.leave(); this.run++; const first = this.s.found.length === 0 && !read('bw.played', false), seed = crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;
    // The first match deals an obvious fusion; both decks still hold the same 15 cards.
    this.solo = createMatch(seed, first ? [['sigma', 'phonk', 'npc', 'cook'], ['npc', 'cat', 'sonion', 'troll', 'cook', 'doge']] : []);
    this.set({ mode: 'solo', side: 0, names: [this.myName, guest()], tutorial: first }); this.begin(snapshot(this.solo), this.solo.players[0].hand);
    this.set({ deadline: first ? null : Date.now() + SOLO_SECONDS * 1000 });
  }
  private begin(snap: Snapshot, hand: CardInst[]) {
    this.log = []; this.stage.near = this.s.side; if (this.stage.title) this.stage.showcase(false); else this.stage.clear(); this.stage.sync(snap); void audio.music('battle', { fade: 1 }); this.stage.setSpeed(1);
    this.set({ screen: 'match', snap, hand, plan: [], selected: null, aura: [...snap.aura], winner: null, busy: false, ready: [false, false], replay: null, newFound: null, lobby: null, fast: false }); if (!this.s.reduced) this.stage.slam(`Round ${snap.round}`, 'small', 0.7);
  }
  private clock() {
    const s = this.s; if (s.screen !== 'match' || s.busy || !s.deadline) return; const left = Math.ceil((s.deadline - Date.now()) / 1000); if (left !== this.timer) { this.timer = left; if (left <= 5 && left > 0 && !s.ready[s.side]) audio.sfx('tick'); this.subs.forEach(f => f()); }
    if (left <= 0 && !s.ready[s.side]) void this.lock();
  }

  // ---------- planning ----------
  /** A throwaway state with just enough to validate this player's plan. */
  private asState(): GameState { const { snap, hand, side } = this.s, p = (i: Side) => ({ aura: snap!.aura[i], hand: i === side ? hand : [], deck: [], lanes: snap!.lanes[i], fatigue: 0 }); return { seed: 0, round: snap!.round, clout: snap!.clout, players: [p(0), p(1)], winner: null }; }
  get spent() { return planCost(this.asState().players[this.s.side], this.s.plan); }
  private action(uid: string, side: Side, lane: Lane): Action | string {
    const inst = this.s.hand.find(c => c.uid === uid); if (!inst) return 'That card is gone.'; const d = CARDS[inst.card], mine = side === this.s.side, unit = this.s.snap!.lanes[side][lane]?.uid ?? (mine ? this.s.plan.find(a => a.type === 'deploy' && a.lane === lane)?.uid : undefined);
    if (d.kind === 'character') return mine ? { type: 'deploy', uid, lane } : 'Deploy on your own side.'; if (!unit) return d.kind === 'reaction' && d.target === 'enemy' ? 'Pick an enemy character.' : 'Pick one of your characters.'; return { type: d.kind === 'sound' ? 'sound' : 'react', uid, target: unit };
  }
  can(uid: string, side: Side, lane: Lane) { const a = this.action(uid, side, lane); return typeof a !== 'string' && validatePlan(this.asState(), this.s.side, [...this.s.plan, a]) === null; }
  playable(c: CardInst) { return CARDS[c.card].cost <= (this.s.snap?.clout ?? 0) - this.spent; }
  select(uid: string | null) { if (this.s.busy || this.s.ready[this.s.side]) return; audio.sfx(uid ? 'select' : 'cancel'); this.set({ selected: this.s.selected === uid ? null : uid }); }
  place(uid: string, side: Side, lane: Lane): boolean {
    if (this.s.busy || this.s.ready[this.s.side]) return false; const a = this.action(uid, side, lane), err = typeof a === 'string' ? a : validatePlan(this.asState(), this.s.side, [...this.s.plan, a]);
    if (typeof a === 'string' || err) { audio.sfx('error'); this.toast(err!); return false; } const inst = this.s.hand.find(c => c.uid === uid)!; this.setPlan([...this.s.plan, a]); if (CARDS[inst.card].kind !== 'character') audio.sfx(CARDS[inst.card].kind === 'sound' ? 'chime' : 'place'); this.set({ selected: null }); return true;
  }
  private setPlan(plan: Action[]) { this.set({ plan }); this.stage.setPlanned(plan.flatMap(a => (a.type === 'deploy' ? [{ uid: a.uid, lane: a.lane, card: this.s.hand.find(c => c.uid === a.uid)!.card as CharId }] : []))); }
  /** Removing a character also removes anything aimed at it. */
  unplan(uid: string) { if (this.s.busy || this.s.ready[this.s.side]) return; audio.sfx('cancel'); this.setPlan(this.s.plan.filter(a => a.uid !== uid && !('target' in a && a.target === uid))); }
  undo() { const last = this.s.plan[this.s.plan.length - 1]; if (last) this.unplan(last.uid); }

  async lock() {
    const s = this.s; if (s.screen !== 'match' || s.busy || s.ready[s.side]) return; audio.sfx('ready'); const ready = [...s.ready] as [boolean, boolean]; ready[s.side] = true; this.set({ ready, selected: null });
    if (s.mode === 'solo') {
      const me = this.run, st = this.solo!, bot = botPlan(st, 1); await wait(0.35); if (me !== this.run) return; this.set({ ready: [true, true] }); await wait(0.25); if (me !== this.run) return;
      const r = resolveRound(st, [this.s.plan, bot]); this.solo = r.state; await this.perform(redactEvents(r.events, 0), r.state.players[0].hand, me); if (me === this.run && r.state.winner === null && !s.tutorial) this.set({ deadline: Date.now() + SOLO_SECONDS * 1000 });
    } else if (this.room) {
      try { this.take(await this.rooms!.submit(this.room.id, s.snap!.round, s.plan)); } catch (e) { this.toast((e as Error).message); const r2 = [...this.s.ready] as [boolean, boolean]; r2[s.side] = false; this.set({ ready: r2 }); void this.refresh(); }
    }
  }
  private async perform(events: GameEvent[], hand: CardInst[], me: number) {
    const used = new Set(this.s.plan.map(a => a.uid)); this.set({ busy: true, hand: this.s.hand.filter(c => !used.has(c.uid)), plan: [], deadline: null }); this.log.push(...events);
    for (const e of events) {
      if (me !== this.run) return;
      if (e.t === 'draw' && e.side === this.s.side && e.card) { audio.sfx('draw'); this.set({ hand: [...this.s.hand, e.card] }); }
      if (e.t === 'handFull' && e.side === this.s.side) this.toast('Your hand is full.');
      await this.stage.play(e); if (me !== this.run) return;
      if (e.t === 'fusion' && e.side === this.s.side && !this.s.found.includes(e.fusion)) { const found = [...this.s.found, e.fusion]; write('bw.dex', found); this.set({ found, newFound: e.fusion }); void this.client()?.discover(e.fusion); }
      this.set({ snap: e.snap, ...(e.t === 'round' || e.t === 'end' ? { aura: [...e.snap.aura] as [number, number] } : {}) });
      if (e.t === 'end') { this.finish(e.winner); return; }
    }
    this.stage.sync(this.s.snap!); this.set({ busy: false, hand, ready: [false, false], newFound: null, aura: [...this.s.snap!.aura] }); this.stage.slam(`Round ${this.s.snap!.round}`, 'small', 0.5);
  }
  private finish(winner: Side | 'draw') {
    write('bw.played', true); const replay = highlight(this.log, winner, this.s.names); this.stage.setSpeed(1); this.set({ busy: false, winner, replay, screen: 'result', tutorial: false, fast: false }); if (!replay) void audio.music(winner === this.s.side ? 'victory' : 'defeat');
  }
  toggleFast() { const fast = !this.s.fast; this.set({ fast }); this.stage.setSpeed(fast ? 3 : 1); }

  // ---------- rooms ----------
  async challenge() {
    const c = this.client(); if (!c) { this.set({ screen: 'lobby', lobby: { link: '', busy: false, error: 'Online rooms aren’t connected in this build. The bot is free, though.' } }); return; }
    this.set({ screen: 'lobby', lobby: { link: '', error: null, busy: true } }); try { const v = await c.create(this.myName); this.enter(v); this.set({ lobby: { link: `${location.href.split('#')[0]}#join-${v.matchId}`, error: null, busy: false } }); } catch (e) { this.set({ lobby: { link: '', error: (e as Error).message, busy: false } }); }
  }
  /** Pairs with whoever else is waiting. Repeating the call keeps this seat live on the server. */
  async quick() {
    const c = this.client(); if (!c) { this.playSolo(); return; } this.leave(); const me = ++this.run; this.set({ screen: 'lobby', lobby: { link: '', error: null, busy: true, quick: true } });
    while (me === this.queue(me)) {
      try { const v = await c.quick(this.myName, this.queued); if (me !== this.run || this.s.screen !== 'lobby') { if (v.status === 'waiting') void c.unqueue(v.matchId).catch(() => {}); return; } if (v.status === 'waiting') this.queued = v.matchId; else { this.queued = null; this.enter(v); this.take(v); return; } if (this.s.lobby?.busy || this.s.lobby?.error) this.set({ lobby: { link: '', error: null, busy: false, quick: true } }); }
      catch (e) { if (me !== this.run) return; this.set({ lobby: { link: '', error: (e as Error).message, busy: false, quick: true } }); }
      await new Promise(r => setTimeout(r, 2500));
    }
  }
  private queued: string | null = null;
  private queue(me: number) { return this.s.screen === 'lobby' && this.run === me ? me : -1; }
  async acceptInvite() { const id = this.s.invite, c = this.client(); if (!id || !c) { this.toast('Online rooms aren’t connected in this build.'); return; } this.set({ screen: 'lobby', lobby: { link: '', error: null, busy: true } }); try { const v = await c.join(id, this.myName); this.enter(v); this.take(v); } catch (e) { this.set({ lobby: { link: '', error: (e as Error).message, busy: false }, invite: null }); } }
  private enter(v: MatchView) { this.leave(); this.run++; this.room = { id: v.matchId, since: 0, unsub: () => {} }; history.replaceState(null, '', `#join-${v.matchId}`); /* a reload returns to this seat */ this.set({ mode: 'room', side: v.side, names: [v.names[0], v.names[1] ?? '...'], tutorial: false }); this.room.unsub = this.rooms!.subscribe(v.matchId, () => void this.refresh()); }
  private async refresh() { const r = this.room; if (!r) return; try { this.take(await this.rooms!.state(r.id, r.since)); } catch { /* the next poll retries */ } }
  /** Views can arrive in any order; only the newest is kept and rounds are played one at a time. */
  private take(v: MatchView) { if (this.room?.id !== v.matchId) return; if (!this.pending || v.now >= this.pending.now) this.pending = v; void this.pump(); }
  private async pump() {
    if (this.pumping) return; this.pumping = true; const me = this.run;
    try {
      while (this.pending && me === this.run) {
        const v = this.pending; this.pending = null; const r = this.room!; if (v.status === 'waiting') continue;
        if (v.rematchId && this.s.screen === 'result') { const n = await this.rooms!.state(v.rematchId, 0); if (me !== this.run) break; this.enter(n); this.begin(n.snap, n.hand); this.syncView(n); break; }
        if (this.s.screen !== 'match' && this.s.screen !== 'result') { if (v.rounds.length) r.since = v.rounds[v.rounds.length - 1].round; this.set({ names: [v.names[0], v.names[1] ?? '...'] }); this.begin(v.snap, v.hand); for (const x of v.rounds) this.log.push(...x.events); if (v.status === 'finished') { this.finish(v.winner!); continue; } }
        const fresh = v.rounds.filter(x => x.round > r.since); if (fresh.length > 1) { const last = fresh[fresh.length - 1]; for (const x of fresh.slice(0, -1)) this.log.push(...x.events); const snap = fresh[fresh.length - 2].events.at(-1)!.snap; this.stage.setPlanned([]); this.stage.sync(snap); this.set({ snap, aura: [...snap.aura] }); fresh.splice(0, fresh.length, last); }
        for (const x of fresh) { r.since = x.round; this.set({ ready: [true, true] }); await this.perform(x.events, v.hand, me); if (me !== this.run) return; }
        if (this.s.screen === 'match') this.syncView(v);
      }
    } finally { this.pumping = false; if (this.pending) void this.pump(); }
  }
  private syncView(v: MatchView) { const drift = Date.now() - v.now, ready = [...v.ready] as [boolean, boolean]; if (this.s.ready[v.side] && v.round === this.s.snap?.round) ready[v.side] = true; this.set({ ready, deadline: v.deadline ? v.deadline + drift : null, names: [v.names[0], v.names[1] ?? '...'] }); }
  async again() { if (this.s.mode === 'solo' || !this.room) { this.playSolo(); return; } try { this.toast('Rematch requested.'); this.take(await this.rooms!.rematch(this.room.id)); } catch (e) { this.toast((e as Error).message); } }
  private leave() { if (this.queued) { const q = this.queued; this.queued = null; void this.client()?.unqueue(q).catch(() => {}); } this.room?.unsub(); this.room = null; this.pending = null; this.solo = null; this.stopClip(); }
  toTitle() { this.leave(); this.run++; this.stage.setSpeed(1); this.stage.post.reset(); if (location.hash) history.replaceState(null, '', location.pathname + location.search); this.stage.showcase(true); this.set({ screen: 'title', lobby: null, invite: null, scanned: false, replay: null, panel: null, fast: false, busy: false }); void audio.music('menu', { fade: 0.8 }); }

  // ---------- finishing replay ----------
  async watch(canvas: HTMLCanvasElement, record = false) {
    const d = this.s.replay; if (!d) return null; this.clipAbort?.abort(); const a = (this.clipAbort = new AbortController()); while (this.clipping) await new Promise(r => setTimeout(r, 30)); if (a.signal.aborted) return null; this.clipping = true;
    try { const { playReplay } = await import('../replay/replay.ts'); return await playReplay(this.stage, canvas, d, { record, signal: a.signal }); } finally { this.clipping = false; if (!a.signal.aborted && this.s.screen === 'result') void audio.music(this.s.winner === this.s.side ? 'victory' : this.s.winner === 'draw' ? 'battle' : 'defeat'); if (!a.signal.aborted && this.s.snap) this.stage.sync(this.s.snap); }
  }
  private clipping = false;
  stopClip() { this.clipAbort?.abort(); this.clipAbort = null; }
  async shareLink() { const code = encode(this.s.replay!), id = await this.client()?.saveReplay(code).catch(() => null); return `${location.href.split('#')[0]}#${id ? `clip-${id}` : `r-${code}`}`; }

  /** One line of coaching at a time, only in the very first match. */
  get hint(): string | null {
    const s = this.s; if (!s.tutorial || s.busy || s.screen !== 'match' || !s.snap) return null; if (s.ready[0]) return null; const sel = s.hand.find(c => c.uid === s.selected), has = (c: CardId) => s.hand.some(h => h.card === c && !s.plan.some(a => a.uid === h.uid)), sig = s.snap.lanes[0].some(u => u?.card === 'sigma' && !u.fusion);
    if (sel) { const k = CARDS[sel.card].kind; return k === 'character' ? `Now tap a lane. ${sel.card === 'sigma' ? `${LANES[2].name} gives Aura characters +1 attack.` : 'A matching lane gives +1 attack.'}` : sel.card === 'phonk' ? 'Put it on Sigma. Trust us.' : 'Now tap a highlighted character.'; }
    if (s.snap.round === 1 && s.plan.length === 0) return 'Tap Sigma to pick him up.'; if (sig && has('phonk') && s.snap.clout - this.spent >= 2) return 'Sigma is missing something. Pick the Phonk card.'; if (s.plan.length) return 'Hit Ready. Both players reveal at once, then lanes fight left to right.'; if (s.snap.round <= 3) return 'Spend Clout on cards, then hit Ready. Empty enemy lanes mean free Aura damage.'; return null;
  }
}
export const game = new Game();
export const fusionCard = (f: FusionId) => FUSIONS.find(x => x.id === f)!;
