import gsap from 'gsap';
import { ACESFilmicToneMapping, DoubleSide, Mesh, MeshBasicMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, Scene, SRGBColorSpace, CanvasTexture, Vector3, WebGLRenderer } from 'three';
import { audio } from '../audio/audio.ts';
import { CARDS, charDef, fusionDef } from '../engine/cards.ts';
import type { CardId, CharId, EventOf, FusionId, GameEvent, Lane, Side, Snapshot, SoundId, Strike, UnitView } from '../engine/types.ts';
import type { Actor } from './actors/Actor.ts';
import { createActor } from './actors/index.ts';
import { cardBack, cardFace, cardUrl } from './cardface.ts';
import { FxSystem } from './fx.ts';
import { Post } from './post.ts';
import { World, layout, slotPos } from './world.ts';

interface Body { actor: Actor; side: Side; lane: Lane; pad: Mesh; badge: HTMLElement; sound: SoundId | null; note: number }
interface Cam { x: number; y: number; z: number; tx: number; ty: number; tz: number; fov: number; roll: number }
export interface Planned { uid: string; card: CharId; lane: Lane }
const SOUND_COLORS: Record<SoundId, number[]> = { phonk: [0x9a4dff, 0xd58bff], eurodance: [0xff3cab, 0x2fe0ff, 0xc6ff3c], lofi: [0xffc27a, 0xff9a6a] };
export const wait = (s: number) => new Promise<void>(ok => { gsap.delayedCall(s, ok); });

/** Owns the 3D scene and turns combat events into performances. It never decides an outcome. */
export class Stage {
  renderer: WebGLRenderer; scene = new Scene(); cam = new PerspectiveCamera(36, 1, 0.1, 140); world: World; fx: FxSystem; post: Post;
  c: Cam = { x: 0, y: 6, z: 14, tx: 0, ty: 0, tz: 0, fov: 36, roll: 0 }; private shakeAmt = 0;
  near: Side = 0; units = new Map<string, Body>(); private planned = new Map<string, Mesh>(); private anchors = new Map<Element, () => Vector3>();
  speed = 1; reduced = false; low = false; private last = 0; private w = 1; private h = 1; private cardGeo = new PlaneGeometry(1.1, 1.54); private texes = new Map<HTMLCanvasElement, CanvasTexture>();
  private stopped = 0; private lastBeat = -1; title = true; frozenSize: [number, number] | null = null; onFrame: ((dt: number) => void) | null = null; private slow = 0; private frames = 0;
  /** Set by the UI: called at the exact frame Aura changes. */
  onAura: (side: Side, value: number, delta: number) => void = () => {};
  onLow: () => void = () => {};

  constructor(public host: HTMLElement, public layer: HTMLElement, public cine: HTMLElement) {
    const r = (this.renderer = new WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' }));
    r.toneMapping = ACESFilmicToneMapping; r.toneMappingExposure = 1.08; r.outputColorSpace = SRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = PCFShadowMap; host.append(r.domElement);
    this.world = new World(this.scene); this.fx = new FxSystem(this.scene); this.fx.onSfx = (n, v) => audio.sfx(n, v); this.post = new Post(r, this.scene, this.cam);
    addEventListener('resize', this.resize); this.resize();
  }
  start() { this.last = performance.now(); this.renderer.setAnimationLoop(this.tick); }
  setLow(v: boolean) { this.low = v; this.post.low = v; this.renderer.shadowMap.autoUpdate = !v; this.world.key.castShadow = !v; this.fx.density = v ? 0.45 : 1; this.resize(); }

  resize = () => {
    const [w, h] = this.frozenSize ?? [innerWidth, innerHeight]; this.w = w; this.h = h; const dpr = this.frozenSize ? 1 : Math.min(this.low ? 1 : 1.75, devicePixelRatio);
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h); this.post.size(w, h, dpr); this.cam.aspect = w / h; this.fx.scale.value = h * dpr * 1.5;
    const tall = !this.frozenSize && w / h < 0.85, was = layout.scale; this.world.relayout(tall);
    if (was !== layout.scale) for (const u of this.units.values()) { u.actor.root.position.copy(slotPos(u.lane, u.side === this.near)); u.actor.root.scale.setScalar(tall ? 0.82 : 1); u.pad.position.copy(slotPos(u.lane, u.side === this.near)).setY(0.025); }
    if (!this.frozenSize) Object.assign(this.c, this.title ? this.titleCam() : this.homeCam());
  };
  get tall() { return layout.scale < 1; }
  homeCam(): Cam {
    const a = this.w / this.h, half = this.tall ? 4.85 : 7.35, d = Math.max(13.4, half / (Math.tan((18 * Math.PI) / 180) * a) + 1.2);
    return this.tall ? { x: 0, y: d * 0.5, z: d * 0.9, tx: 0, ty: -0.9, tz: 0, fov: 36, roll: 0 } : { x: 0, y: d * 0.43, z: d * 0.96, tx: 0, ty: -0.62, tz: 0.1, fov: 36, roll: 0 };
  }
  titleCam(): Cam { return this.tall ? { x: 0, y: 2.2, z: 19, tx: 0, ty: 3.4, tz: 0, fov: 40, roll: 0 } : { x: 0, y: 1.1, z: 12.6, tx: 0, ty: 2.55, tz: 0, fov: 38, roll: 0 }; }
  to(c: Partial<Cam>, d = 0.6, ease = 'power2.inOut') { return gsap.to(this.c, { ...c, duration: this.reduced ? Math.min(d, 0.25) : d, ease, overwrite: true }); }
  home(d = 0.55) { gsap.to(this.post.u.uFocus.value, { x: 0.5, y: 0.5, duration: d }); return this.to(this.homeCam(), d); }
  focus(p: Vector3, dist = 7.5, d = 0.5, h = 0.32, side = 0) { return this.to({ x: p.x + side, y: p.y + dist * h, z: p.z + dist, tx: p.x, ty: p.y, tz: p.z, roll: 0 }, d); }
  shake(a: number) { if (!this.reduced) this.shakeAmt = Math.max(this.shakeAmt, a); }
  flash(v = 0.5, d = 0.3) { const k = this.reduced ? v * 0.2 : v; gsap.fromTo(this.post.u.flash, { value: k }, { value: 0, duration: d, ease: 'power2.out' }); }
  /** A few frozen frames on impact. */
  hitstop(ms: number) { if (this.reduced || this.speed > 1.5) return; const me = ++this.stopped; gsap.globalTimeline.timeScale(0.04); setTimeout(() => { if (me === this.stopped) gsap.globalTimeline.timeScale(this.speed); }, ms); }
  setSpeed(v: number) { this.speed = v; gsap.globalTimeline.timeScale(v); }

  private tick = (now: number) => {
    const raw = (now - this.last) / 1000, dt = Math.min(0.05, raw) * Math.min(gsap.globalTimeline.timeScale(), 1.6); this.last = now;
    // Drop to the lighter mode by itself if the machine is clearly struggling.
    if (!this.low && document.visibilityState === 'visible' && raw < 0.5 && ++this.frames > 90) { this.slow = this.slow * 0.97 + (raw > 0.034 ? 1 : 0) * 0.03; if (this.slow > 0.85) { this.setLow(true); this.onLow(); } }
    const b = audio.beat(); if (b && b.index !== this.lastBeat) { this.lastBeat = b.index; if (audio.track !== 'battle') this.world.beat.value = this.reduced ? 0.3 : 1; }
    this.world.update(dt); this.fx.update(dt);
    for (const u of this.units.values()) {
      u.actor.update(dt);
      if (u.sound && (u.note -= dt) < 0) { u.note = 0.7 + Math.random() * 0.6; this.fx.burst('note', u.actor.at(0.95), { n: 1, speed: 0.5, up: 0.9, color: SOUND_COLORS[u.sound], size: 0.3, life: 1.1, gravity: -0.3, spread: 0.45 }); }
    }
    const c = this.c, s = this.shakeAmt; this.shakeAmt *= Math.exp(-9 * dt); const t = now * 0.001, idle = this.reduced ? 0 : 1;
    this.cam.position.set(c.x + Math.sin(t * 0.31) * 0.12 * idle + (Math.random() - 0.5) * s, c.y + Math.sin(t * 0.43) * 0.07 * idle + (Math.random() - 0.5) * s, c.z); this.cam.lookAt(c.tx, c.ty, c.tz); this.cam.rotateZ(c.roll); if (this.cam.fov !== c.fov) this.cam.fov = c.fov; this.cam.updateProjectionMatrix();
    this.onFrame?.(dt); this.post.render(dt);
    if (!this.frozenSize) for (const [el, pos] of this.anchors) { const p = this.project(pos()); (el as HTMLElement).style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0)`; }
  };
  project(v: Vector3) { const p = v.clone().project(this.cam); return { x: (p.x * 0.5 + 0.5) * this.w, y: (-p.y * 0.5 + 0.5) * this.h }; }
  anchor(el: Element | null, pos: () => Vector3) { if (!el) return () => {}; this.anchors.set(el, pos); return () => { this.anchors.delete(el); }; }
  slot(side: Side, lane: Lane, y = 0) { return slotPos(lane, side === this.near).setY(y); }
  /** Pixel radius of a slot, for hit areas. */
  slotPx() { const a = this.project(new Vector3(-1, 0, 0)), b = this.project(new Vector3(1, 0, 0)); return Math.abs(b.x - a.x) * layout.scale; }

  // ---------- bodies ----------
  private tex(c: HTMLCanvasElement) { if (!this.texes.has(c)) { const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; this.texes.set(c, t); } return this.texes.get(c)!; }
  card(id: CardId, faceUp = true): Mesh {
    const g = new Mesh(this.cardGeo, new MeshBasicMaterial({ map: this.tex(faceUp ? cardFace(id) : cardBack()), transparent: true, side: DoubleSide, alphaTest: 0.2, color: 0xd8d8d8 })); g.castShadow = true; return g;
  }
  makeBody(uid: string, card: CharId, side: Side, lane: Lane): Body {
    const near = side === this.near, actor = createActor(card, this.fx), pos = slotPos(lane, near); actor.root.position.copy(pos); actor.root.scale.setScalar(this.tall ? 0.82 : 1); actor.faceY = near ? 0.5 : -0.42; this.scene.add(actor.root);
    if (actor.flatArt) actor.faceY *= 0.3; if (!near && card === 'troll') actor.faceY = -0.1;
    const pad = this.card(card); pad.rotation.x = -Math.PI / 2; pad.position.copy(pos).setY(0.025); pad.scale.setScalar(0.95 * layout.scale); pad.castShadow = false; pad.receiveShadow = false; (pad.material as MeshBasicMaterial).color.set(0x8a8a8a); this.scene.add(pad);
    const badge = document.createElement('div'); badge.className = `badge ${near ? 'mine' : 'theirs'}`; badge.innerHTML = '<i class="bs"></i><b class="ba"></b><b class="bh"></b>'; this.layer.append(badge);
    const b: Body = { actor, side, lane, pad, badge, sound: null, note: 1 }; this.units.set(uid, b); this.anchor(badge, () => actor.root.localToWorld(new Vector3(0, actor.height + 0.2, 0))); return b;
  }
  private removeBody(uid: string) { const b = this.units.get(uid); if (!b) return; this.units.delete(uid); this.anchors.delete(b.badge); b.badge.remove(); gsap.to(b.pad.material, { opacity: 0, duration: 0.3, onComplete: () => { b.pad.removeFromParent(); } }); b.actor.dispose(); }
  private badge(b: Body, u: UnitView) {
    const set = (q: string, v: number) => { const e = b.badge.querySelector(q) as HTMLElement; if (e.textContent !== String(v)) { const old = Number(e.textContent || v); e.textContent = String(v); if (old !== v) gsap.fromTo(e, { scale: 1.8 }, { scale: 1, duration: 0.4, ease: 'back.out(3)' }); } };
    set('.ba', u.atk); set('.bh', u.hp); const base = charDef(u.card); b.badge.classList.toggle('buffed', u.atk > base.atk); b.badge.classList.toggle('wounded', u.hp < u.maxHp); b.badge.classList.toggle('stunned', u.stunned); b.badge.classList.toggle('fused', !!u.fusion);
    const s = b.badge.querySelector('.bs') as HTMLElement; s.textContent = u.fusion ? fusionDef(u.fusion).name : u.sound ? CARDS[u.sound].name : ''; s.dataset.s = u.sound ?? ''; b.sound = u.sound;
  }
  applySnap(snap: Snapshot) { for (const side of [0, 1] as Side[]) for (const u of snap.lanes[side]) if (u) { const b = this.units.get(u.uid); if (b) { this.badge(b, u); if (!u.stunned) b.actor.energy = b.actor.energy < 0.5 && b.actor.energy > 0 ? 1 : b.actor.energy; } } }
  /** Jumps straight to a board state (match start, reconnect, skipped rounds). */
  sync(snap: Snapshot) {
    const live = new Set(snap.lanes.flat().flatMap(u => (u ? [u.uid] : []))); for (const uid of [...this.units.keys()]) if (!live.has(uid)) this.removeBody(uid);
    for (const side of [0, 1] as Side[]) snap.lanes[side].forEach((u, lane) => { if (!u) return; const b = this.units.get(u.uid) ?? this.makeBody(u.uid, u.card, side, lane as Lane); b.actor.setFusion(u.fusion); this.badge(b, u); });
  }
  clear() { for (const uid of [...this.units.keys()]) this.removeBody(uid); this.setPlanned([]); }
  setPlanned(list: Planned[]) {
    for (const [uid, m] of this.planned) if (!list.some(p => p.uid === uid)) { this.planned.delete(uid); gsap.to(m.scale, { x: 0.01, y: 0.01, duration: 0.15, onComplete: () => { m.removeFromParent(); } }); }
    for (const p of list) if (!this.planned.has(p.uid)) {
      const m = this.card(p.card), at = this.slot(this.near, p.lane, 1.0); this.planned.set(p.uid, m); this.scene.add(m); m.position.set(at.x * 0.6, 2.4, 8); m.rotation.set(-0.5, 0, 0.3); m.scale.setScalar(1.6);
      gsap.to(m.position, { x: at.x, y: 0.95, z: at.z, duration: 0.32, ease: 'power3.in' }); gsap.to(m.rotation, { x: -0.12, y: 0.16, z: 0, duration: 0.32 }); gsap.to(m.scale, { x: layout.scale, y: layout.scale, duration: 0.32, ease: 'power2.in', onComplete: () => { audio.sfx('place'); this.shake(0.06); this.fx.ring(at.clone().setY(0.05), 0xc6ff3c, 1.1, 0.35); gsap.fromTo(m.position, { y: 0.95 }, { y: 1.06, duration: 1.1, yoyo: true, repeat: -1, ease: 'sine.inOut' }); } });
    }
  }

  // ---------- floating text ----------
  pop(at: Vector3, text: string, cls: string, dur = 0.9) {
    const p = this.project(at), e = document.createElement('div'); e.className = `pop ${cls}`; e.textContent = text; this.layer.append(e); p.y = Math.max(96, p.y); p.x = Math.max(90, Math.min(this.w - 90, p.x)); gsap.set(e, { x: p.x, y: p.y, xPercent: -50, yPercent: -50 });
    gsap.timeline({ onComplete: () => e.remove() }).fromTo(e, { scale: 0.2, rotation: (Math.random() - 0.5) * 24 }, { scale: 1.25, duration: 0.12, ease: 'back.out(3)' }).to(e, { scale: 1, duration: 0.12 }).to(e, { y: p.y - 46, opacity: 0, duration: dur * 0.5, ease: 'power2.in' }, dur * 0.5); return e;
  }
  /** Big cinematic type. `cls` picks the edit style. */
  slam(text: string, cls: string, hold = 1.1) {
    const e = document.createElement('div'); e.className = `slam ${cls}`; for (const w of text.split(' ')) { const s = document.createElement('span'); s.textContent = w; s.dataset.t = w; e.append(s); } this.cine.append(e); const sp = [...e.children], tl = gsap.timeline({ onComplete: () => e.remove() });
    if (cls === 'chillx') tl.fromTo(sp, { opacity: 0, y: 24, filter: 'blur(12px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.8, stagger: 0.25, ease: 'sine.out' }).to(e, { opacity: 0, duration: 0.5 }, `+=${hold}`);
    else if (cls === 'groovex') tl.fromTo(sp, { scale: 0, rotation: -25 }, { scale: 1, rotation: i => (i % 2 ? 4 : -5), duration: 0.5, stagger: 0.2, ease: 'elastic.out(1.1,.45)' }).to(sp, { y: i => (i % 2 ? 14 : -14), duration: 0.21, yoyo: true, repeat: 3, ease: 'sine.inOut' }, 0.45).to(e, { scale: 3, opacity: 0, duration: 0.22, ease: 'power3.in' }, 0.5 + hold);
    else tl.fromTo(sp, { scale: 3.4, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.14, stagger: 0.1, ease: 'power4.in' }).to(e, { scale: 1.06, duration: hold, ease: 'none' }).to(e, { scaleY: 0.02, scaleX: 1.5, opacity: 0, duration: 0.14, ease: 'power3.in' }); return tl;
  }
  private bars(on: boolean) { this.cine.classList.toggle('bars', on); document.body.classList.toggle('cinema', on); }

  // ---------- the combat director ----------
  async play(e: GameEvent): Promise<void> {
    const b = 'uid' in e ? this.units.get(e.uid) : undefined;
    switch (e.t) {
      case 'reveal': this.world.blink(); await wait(0.15); break;
      case 'deploy': await this.summon(e); break;
      case 'sound': if (b) await this.equip(b, e); break;
      case 'fusion': if (b) await this.fuse(b, e.fusion, e.first); break;
      case 'reaction': if (b) await this.react(b, e); break;
      case 'fizzle': this.pop(this.slot(e.side, 1, 2.2), `${CARDS[e.card].name} fizzled`, 'fizz', 1.2); audio.sfx('fizzle'); this.fx.burst('smoke', this.slot(e.side, 1, 1.6), { n: 12, speed: 1.5, color: [0x9a93b8], size: 0.6 }); await wait(0.7); break;
      case 'combat': await this.combat(e); break;
      case 'defeat': if (b) { audio.sfx('thud', 0.5); gsap.to(b.badge, { opacity: 0, duration: 0.2 }); const tl = b.actor.defeat(); tl.then(() => this.removeBody(e.uid)); await wait(0.5); } break;
      case 'heal': if (b) { audio.sfx('heal'); this.pop(b.actor.at(0.8), `+${e.amount}`, 'heal'); this.fx.burst('petal', b.actor.at(0.5), { n: 10, speed: 1.3, up: 1.5, color: [0xffd89a, 0xc6ff9a], size: 0.22, gravity: -0.5 }); await wait(0.35); } break;
      case 'healAura': if (b) { audio.sfx('heal'); const a = b.actor.at(0.7); for (let i = 0; i < 6; i++) this.fx.burst('petal', a, { n: 4, speed: 2, up: 1, color: [0xffc27a, 0xfff0b0], size: 0.3, gravity: -1, life: 0.9 }); this.onAura(e.side, e.snap.aura[e.side], e.amount); await wait(0.5); } break;
      case 'fatigue': audio.sfx('hurtAura'); this.onAura(e.side, e.snap.aura[e.side], -e.amount); this.slam('Touch grass', 'small', 0.7); await wait(0.9); break;
      case 'round': await this.home(0.4); break;
      case 'end': this.setSpeed(1); this.bars(true); this.post.u.mono.value = 0; gsap.to(this.post.u.lines, { value: this.reduced ? 0 : 0.7, duration: 0.3 }); audio.sfx('bigboom'); this.slam(e.winner === 'draw' ? 'Double KO' : e.winner === this.near ? 'Aura farmed' : 'Aura lost', e.winner === this.near ? 'win' : 'lose', 1.3); for (const u of this.units.values()) if (u.side === e.winner) u.actor.victory(); await wait(2); this.bars(false); this.post.reset(); break;
      default: break;
    }
    this.applySnap(e.snap);
  }

  private async summon(e: EventOf<'deploy'>) {
    const near = e.side === this.near, at = this.slot(e.side, e.lane), d = charDef(e.card), big = d.rarity === 'legendary'; let m = this.planned.get(e.uid); this.planned.delete(e.uid); this.world.watch(at); const face = this.tex(cardFace(e.card));
    if (!m) { // opponent's card arrives face down, then flips
      m = this.card(e.card, false); m.position.set(at.x, 5.5, near ? 7 : -6); m.rotation.y = Math.PI * 3; m.scale.setScalar(1.5); this.scene.add(m); audio.sfx('whoosh'); const mat = m.material as MeshBasicMaterial;
      gsap.to(m.position, { x: at.x, y: 1.05, z: at.z, duration: 0.36, ease: 'power2.in' }); gsap.to(m.rotation, { y: 0, duration: 0.36 }); gsap.delayedCall(0.24, () => { mat.map = face; }); await wait(0.38);
    }
    const card = m; gsap.killTweensOf(card.position); if (big) { this.focus(at.clone().setY(1.3), 6.5, 0.35); gsap.to(this.post.u.dark, { value: 0.25, duration: 0.2 }); }
    audio.sfx('portal'); const col = this.world.lanes[e.lane].pads[e.side].color.getHex(), L = layout.scale; gsap.to(card.position, { y: 1.35, duration: 0.2, ease: 'power2.out' }); gsap.to(card.scale, { x: 1.4 * L, y: 1.4 * L, duration: 0.2 }); gsap.to((card.material as MeshBasicMaterial).color, { r: 2.4, g: 2.2, b: 2.6, duration: 0.2 });
    this.fx.ring(at.clone().setY(1.2), col, 1.6, 0.5, true); await wait(0.2);
    const b = this.makeBody(e.uid, e.card, e.side, e.lane); b.pad.visible = false; b.badge.style.opacity = '0'; b.actor.deploy(); this.fx.burst('star', at.clone().setY(1.2), { n: 26, speed: 5, color: [col, 0xffffff] }); this.fx.ring(at.clone().setY(1.2), 0xffffff, 2.1, 0.35, true);
    // the portal folds down to become the ground the character stands on
    gsap.to(card.rotation, { x: -Math.PI / 2, y: 0, z: 0, duration: 0.42, ease: 'power3.in' }); gsap.to(card.position, { x: at.x, y: 0.04, z: at.z, duration: 0.42, ease: 'power3.in' }); gsap.to(card.scale, { x: 0.95 * L, y: 0.95 * L, duration: 0.42 });
    gsap.delayedCall(0.46, () => { card.removeFromParent(); b.pad.visible = true; audio.sfx('land'); this.shake(big ? 0.28 : 0.14); this.fx.ring(at.clone().setY(0.06), col, 2, 0.45); this.fx.burst('smoke', at.clone().setY(0.1), { n: 10, speed: 2.2, size: 0.5, color: [0x8a80b0] }); gsap.to(b.badge, { opacity: 1, duration: 0.2 }); const u = e.snap.lanes[e.side][e.lane]; if (u) this.badge(b, u); if (e.homeLane) this.pop(b.actor.at(1.2), 'Home turf +1', 'buff', 1); });
    if (big) { await wait(0.45); this.flash(0.35); this.slam(d.name, 'legend', 0.55); await wait(0.95); gsap.to(this.post.u.dark, { value: 0, duration: 0.3 }); this.home(0.4); await wait(0.25); } else await wait(0.5);
  }

  private flyCard(id: CardId, to: Vector3, side: Side) { const m = this.card(id), near = side === this.near; m.position.set(to.x * 0.5, near ? 1.5 : 5.5, near ? 8 : -5); m.scale.setScalar(1.2); this.scene.add(m); audio.sfx('whoosh'); gsap.to(m.rotation, { y: Math.PI * 2, duration: 0.36 }); return gsap.to(m.position, { x: to.x, y: to.y, z: to.z, duration: 0.36, ease: 'power2.in', onComplete: () => { m.removeFromParent(); } }); }
  private async equip(b: Body, e: EventOf<'sound'>) {
    const at = b.actor.at(0.6), cols = SOUND_COLORS[e.sound]; this.world.watch(at); await this.flyCard(e.sound, at, e.side); if (e.replaced) { audio.sfx('scratch'); b.actor.setFusion(null); } b.sound = e.sound;
    this.fx.burst('note', at, { n: 18, speed: 3, up: 1.5, color: cols, size: 0.45, life: 0.9 }); this.fx.ring(b.actor.at(0.02), cols[0], 2, 0.6); b.actor.p.squash = 0.4; gsap.to(b.actor.p, { squash: 0, duration: 0.6, ease: 'elastic.out(1,.35)' });
    const fused = e.snap.lanes[e.side][e.lane]?.fusion; this.pop(b.actor.at(1.15), `${CARDS[e.sound].name} on`, 'buff', 1);
    if (!fused) { audio.sfx('chime'); void audio.music(e.sound, { fade: 0.2 }); await wait(0.7); gsap.delayedCall(2.6, () => { if (audio.track === e.sound) void audio.music('battle', { fade: 1 }); }); } else await wait(0.25);
  }

  private async react(b: Body, e: EventOf<'reaction'>) {
    const a = b.actor, at = a.at(0.6); this.world.watch(at); this.focus(at, this.tall ? 13 : 9, 0.3); await this.flyCard(e.card, a.at(1.1), e.side);
    if (e.result === 'immune') { audio.sfx('immune'); this.fx.ring(at, 0xffffff, 2, 0.5, true); this.pop(a.at(1.2), 'Unbothered', 'immune', 1.3); await wait(0.9); this.home(0.35); return; }
    if (e.card === 'ratio') {
      audio.sfx('ratio'); const n = ['1', '47', '902', '8.1K', '44K', '99.9K']; for (let i = 0; i < n.length; i++) { this.fx.burst('heart', a.at(0.9), { n: 4, speed: 2.4, up: 1.5, color: [0xff3c5f], size: 0.34 }); this.pop(a.at(0.7 + i * 0.11).add(new Vector3((i % 2 ? 0.5 : -0.5), 0, 0)), `♥ ${n[i]}`, 'count', 0.5); await wait(0.075); }
      audio.sfx('punch'); this.shake(0.3); this.hitstop(70); this.pop(a.at(0.9), `-${e.amount}`, 'dmg', 1); a.hit(a.root.position.clone().add(new Vector3(-2, 0, 0)), 5); this.fx.burst('L', at, { n: 7, speed: 4, color: [0xff3c5f, 0xffffff], size: 0.6 }); this.slam('Ratio', 'small', 0.4);
    } else if (e.card === 'cook') {
      audio.sfx('cook'); gsap.fromTo(this.post.u.warm, { value: 0.7 }, { value: 0, duration: 0.9 }); for (let i = 0; i < 5; i++) gsap.delayedCall(i * 0.09, () => { this.fx.burst('flame', a.at(0.1), { n: 10, speed: 1.4, up: 3, color: [0xff5a1f, 0xffc23c], size: 0.7, spread: 0.5 }); }); gsap.to(a.p, { win: 1, squash: -0.15, duration: 0.2, yoyo: true, repeat: 1, repeatDelay: 0.5 }); this.slam('Let him cook', 'cook', 0.55); this.pop(a.at(1.15), `+${e.amount} attack`, 'buff', 1.2); await wait(0.3);
    } else {
      audio.sfx('glitch'); gsap.fromTo(this.post.u.glitch, { value: this.reduced ? 0.15 : 0.8 }, { value: 0, duration: 0.45 }); a.look.uGlitch.value = 0.8; gsap.to(a.look.uGlitch, { value: 0, duration: 0.5 }); a.energy = 0.15;
      const w = this.pop(a.at(0.75), '', 'window', 1.6); w.innerHTML = '<u>skill.exe</u><span>Skill not found.</span><em>cope</em>'; await wait(0.25); audio.sfx('fail'); await wait(0.4);
    }
    await wait(0.6); this.home(0.35);
  }

  private async combat(e: EventOf<'combat'>) {
    const x = this.slot(this.near, e.lane).x + 0.88 * layout.scale, mid = new Vector3(x, 1.0, 0); this.world.watch(mid.clone().setZ(3)); this.focus(mid, this.tall ? 15 : 9.4, 0.32, 0.3);
    for (const s of e.stunned) { const u = e.snap.lanes[s][e.lane]; const b = u && this.units.get(u.uid); if (b) this.pop(b.actor.at(1.1), 'Skill issue', 'fizz', 1); }
    await wait(0.22); if (!e.volleys.length) { await wait(0.4); return; }
    for (const [vi, volley] of e.volleys.entries()) { if (vi) this.pop(mid.clone().setY(2.6), 'Again!', 'again', 0.7); const runs = volley.map((s, i) => wait(i * 0.46).then(() => this.strike(s, e.lane))); await Promise.all(runs); }
  }
  private strike(s: Strike, lane: Lane): Promise<void> {
    const me = this.units.get(s.uid); if (!me) return Promise.resolve(); const foe = s.targetUid ? this.units.get(s.targetUid) : undefined, near = s.side === this.near, foeSide = (1 - s.side) as Side;
    const target = foe ? foe.actor.at(0.55) : new Vector3(me.actor.root.position.x * 0.8, near ? 2.6 : 1.5, near ? -4.6 : 3.1), heavy = s.damage >= 5 || (!foe && s.lethal);
    if (heavy && s.lethal && !foe) { gsap.to(this.post.u.lines, { value: this.reduced ? 0 : 0.9, duration: 0.2 }); gsap.to(this.post.u.mono, { value: 0.85, duration: 0.2 }); }
    if (!foe && near) this.focus(new Vector3(target.x * 0.8, 1.6, -2), this.tall ? 14 : 9, 0.4, 0.24); if (s.damage === 0) target.y += 0.4;
    const tl = gsap.timeline({ onComplete: () => done() }); let done = () => {}; const finished = new Promise<void>(ok => { done = ok; }); me.actor.attack(tl, { target, fused: !!s.fusion, heavy, onHit: () => {
      const k = Math.min(1, s.damage / 7); this.shake(0.08 + k * 0.4); this.hitstop(40 + k * 80); gsap.fromTo(this.post.u.aberr, { value: this.reduced ? 0 : 0.4 + k * 1.6 }, { value: 0, duration: 0.35 }); if (s.damage > 2) { this.flash(0.05 + k * 0.12, 0.18); this.fx.ring(target, 0xffffff, (1 + k * 1.6) * (foe || near ? 1 : 0.5), 0.3, true); }
      if (foe) { if (s.damage > 0) foe.actor.hit(me.actor.root.position, s.damage); this.pop(foe.actor.at(0.85), s.damage ? `-${s.damage}` : 'Blocked', s.damage ? (heavy ? 'dmg big' : 'dmg') : 'fizz', 0.95); const h = foe.badge.querySelector('.bh'); if (h) { h.textContent = String(s.left); gsap.fromTo(h, { scale: 2 }, { scale: 1, duration: 0.4 }); } }
      else { audio.sfx('hurtAura'); this.pop(target.clone().setZ(near ? -3 : 2.6), `-${s.damage} Aura`, heavy ? 'dmg big' : 'dmg', 1.1); this.fx.burst('skull', target, { n: 5, speed: 3, color: [0xffffff], size: 0.5 }); this.onAura(foeSide, s.left, -s.damage); }
      if (heavy && s.lethal && !foe) { gsap.to([this.post.u.lines, this.post.u.mono], { value: 0, duration: 0.5, delay: 0.35 }); }
    } }); void lane; return finished;
  }

  // ---------- fusions: three deliberately different edits ----------
  private async fuse(b: Body, f: FusionId, full: boolean) {
    this.world.watch(b.actor.at(0.8)); document.body.classList.add('fusing'); if (f === 'ultra-sigma') await this.ultra(b, full); else if (f === 'infinite-groove') await this.groove(b, full); else await this.enlighten(b, full);
    this.post.reset(); this.bars(false); document.body.classList.remove('fusing'); audio.duck(1, 0.6); this.home(0.5); gsap.delayedCall(2.5, () => { if (audio.track === fusionDef(f).sound) void audio.music('battle', { fade: 1.2 }); }); await wait(0.4);
  }
  /** Hard monochrome, smash cuts on the beat, then the drop. */
  async ultra(b: Body, full: boolean) {
    const a = b.actor, u = this.post.u, r = a.root.position, beat = 60 / 140, k = this.tall ? 0.82 : 1, cut = (dx: number, y: number, dz: number, ty: number, roll = 0, fov = 30) => { gsap.killTweensOf(this.c); Object.assign(this.c, { x: r.x + dx, y: y * k, z: r.z + dz, tx: r.x, ty: ty * k, tz: r.z, roll, fov }); };
    this.bars(true); const face = b.side === this.near ? 1 : -1;
    if (full) {
      const lead = beat * 4; void audio.music('phonk', { delay: lead / this.speed, fade: 0.2 }); audio.duck(0.9); audio.sfx('riser'); gsap.to(u.mono, { value: 1, duration: 0.25 }); gsap.to(u.dark, { value: 0.4, duration: 0.3 }); gsap.to(a.p, { wind: 1, duration: lead });
      const shots: [number, number, number, number, number, number][] = [[1.1 * face, 0.5, 3.6, 1.5, 0.1, 34], [0.35 * face, 2.0, 1.7, 1.95, -0.08, 26], [-0.8 * face, 1.75, 1.35, 1.88, 0.14, 22], [0, 1.2, 4.6, 1.5, 0, 32]];
      for (const [i, s] of shots.entries()) { if (!this.reduced || i === 0) { cut(...s); this.to({ z: r.z + s[2] * 0.86 }, beat, 'none'); gsap.fromTo(u.aberr, { value: 1.6 }, { value: 0.2, duration: beat * 0.8 }); } audio.sfx('beat'); await wait(beat); }
    } else { void audio.music('phonk', { fade: 0.05 }); u.mono.value = 1; cut(0.8 * face, 0.9, 4.4, 1.5, 0.06); await wait(0.28); }
    // drop
    a.setFusion('ultra-sigma'); audio.sfx('bigboom'); this.flash(0.8, 0.35); this.shake(0.55); u.mono.value = 0; u.dark.value = 0; u.lines.value = this.reduced ? 0 : 1; gsap.fromTo(u.aberr, { value: 2.4 }, { value: 0.5, duration: 0.8 }); gsap.to(a.p, { wind: 0, duration: 0.5 });
    const c = a.at(0.45); this.fx.burst('flame', c, { n: 70, speed: 6, up: 3, color: [0x9a4dff, 0xff4dd8, 0xffffff], size: 0.9, life: 1 }); this.fx.burst('star', c, { n: 40, speed: 8, color: [0xd58bff, 0xffffff] }); for (let i = 0; i < 4; i++) gsap.delayedCall(i * 0.08, () => this.fx.ring(a.at(0.02), 0xa34dff, 3 + i, 0.6)); this.fx.chunks(a.at(0.1), [0x241d33, 0x9a4dff], 40, 4);
    this.to({ x: r.x, y: 0.8 * k, z: r.z + 6.2, ty: 1.7 * k, roll: 0, fov: 36 }, 0.5, 'power3.out'); this.slam('Ultra Sigma', 'ultrax', full ? 1.1 : 0.5); await wait(full ? 1.6 : 0.9);
  }
  /** Saturated mirror-tile dance break with an orbiting camera. */
  async groove(b: Body, full: boolean) {
    const a = b.actor, u = this.post.u, r = a.root.position, beat = 60 / 140, d = this.world.disco, bars = full ? 8 : 3; d.visible = true; d.position.set(r.x, 0, r.z); d.scale.setScalar(0.01); gsap.to(d.scale, { x: 1, y: 1, z: 1, duration: 0.4, ease: 'back.out(1.6)' }); this.bars(true);
    void audio.music('eurodance', { fade: 0.05 }); audio.sfx('spin'); gsap.to(u.dark, { value: 0.12, duration: 0.2 }); const orbit = { a: -0.7 }; a.energy = 1.6;
    const tw = gsap.to(orbit, { a: 0.9, duration: bars * beat + 0.9, ease: 'none', onUpdate: () => { Object.assign(this.c, { x: r.x + Math.sin(orbit.a) * 5.2, y: 1.9, z: r.z + Math.cos(orbit.a) * 5.2, tx: r.x, ty: 1.15, tz: r.z, fov: 36 }); } }); gsap.killTweensOf(this.c);
    for (let i = 0; i < bars; i++) { const on = i % 2; if (!this.reduced) { u.kaleido.value = on ? (i % 4 === 3 ? 1 : 0.5) : 0; gsap.fromTo(u.zoom, { value: 0.16 }, { value: 0, duration: beat * 0.8 }); } u.hue.value = this.reduced ? 0 : (i * 0.13) % 1; this.fx.burst('note', a.at(0.6), { n: 9, speed: 4, up: 1, color: [0xff3cab, 0x2fe0ff, 0xc6ff3c, 0xffd23c], size: 0.5 }); this.fx.ghost(a.body, [0xff2fa0, 0x2fe0ff, 0xb7ff3c][i % 3], 0.4); gsap.to(a.p, { spin: `+=${Math.PI}`, duration: beat, ease: 'power2.inOut' }); await wait(beat); }
    u.kaleido.value = 0; u.hue.value = 0; gsap.to(a.p, { spin: Math.ceil((a.p.spin + 6) / 6.2832) * 6.2832, duration: 0.5, ease: 'power2.out', onComplete: () => { a.p.spin = 0; } }); a.setFusion('infinite-groove'); audio.sfx('slap'); this.flash(0.4); this.shake(0.25); this.fx.burst('star', a.at(), { n: 50, speed: 7, color: [0xff3cab, 0x2fe0ff, 0xc6ff3c, 0xffd23c], size: 0.5 });
    this.slam('Infinite Groove', 'groovex', full ? 1.1 : 0.6); await wait(full ? 1.5 : 0.9); tw.kill(); gsap.to(d.scale, { x: 0.01, y: 0.01, z: 0.01, duration: 0.3, onComplete: () => { d.visible = false; } });
  }
  /** Everything gets quieter. No cuts, no shake. */
  async enlighten(b: Body, full: boolean) {
    const a = b.actor, u = this.post.u, r = a.root.position; this.bars(true); audio.duck(0.15, 0.4); gsap.to(u.warm, { value: 1, duration: 0.9 }); gsap.to(u.vig, { value: 0.95, duration: 0.9 });
    this.to({ x: r.x + 0.2, y: 1.5, z: r.z + 4.9, tx: r.x, ty: 1.35, tz: r.z }, full ? 1.8 : 0.6, 'sine.inOut'); if (full) await wait(0.5); gsap.to(a.p, { wind: 1, duration: 0.35, yoyo: true, repeat: 1, ease: 'sine.inOut' }); void audio.music('lofi', { fade: 0.3 }); audio.duck(1, 0.8); await wait(full ? 0.75 : 0.3);
    a.setFusion('enlightened-chill'); audio.sfx('chime'); a.p.lift = -0.35; gsap.to(a.p, { lift: 0, duration: 1.2, ease: 'sine.out' }); for (let i = 0; i < 6; i++) gsap.delayedCall(i * 0.22, () => { this.fx.burst('petal', a.at(0.6), { n: 8, speed: 1.1, up: 0.8, color: [0xffb0a0, 0xffe0a0, 0xffffff], size: 0.3, life: 2, gravity: 0.2, spread: 1 }); if (i % 2 === 0) this.fx.ring(a.at(0.3), 0xffc27a, 2.4 + i * 0.3, 1.3); });
    this.slam('Enlightened Chill', 'chillx', full ? 0.7 : 0.15); await wait(full ? 2.1 : 1.0); gsap.to(u.vig, { value: 0.55, duration: 0.5 });
  }

  /** Characters posing behind the logo. */
  showcase(on: boolean) {
    this.clear(); this.title = on; if (!on) { this.home(1.1); return; }
    const cast: [CharId, number, number, number, number][] = this.tall ? [['sigma', -1.0, 5.2, 1.15, 0.1], ['cat', 1.2, 6.2, 1.05, -0.1], ['doge', 2.0, 3.2, 1.1, -0.35], ['chill', -2.2, 3.4, 1.05, 0.25]] : [['doge', -4.5, 3.6, 1.25, 0.45], ['sigma', 2.6, 5.1, 1.15, -0.25], ['cat', -2.15, 6.1, 1.0, 0.35], ['chill', 4.25, 4.6, 1.1, -0.2], ['troll', -6.2, 2.6, 1.1, 0.2], ['sonion', -3.4, 1.6, 1.15, 0.3], ['sixseven', 3.4, 1.8, 1.1, -0.2], ['npc', 6.5, 3.0, 1.1, -0.5]];
    cast.forEach(([id, x, z, s, ry], i) => { const b = this.makeBody(`t${i}`, id, this.near, 1); b.pad.visible = false; b.badge.style.display = 'none'; b.actor.root.position.set(x, -0.1, z); b.actor.root.scale.setScalar(s); b.actor.faceY = ry * (b.actor.flatArt ? 0.3 : 1); }); Object.assign(this.c, this.titleCam()); this.world.watch(new Vector3(0, 2, 20));
  }
  urlOf(id: CardId, f: FusionId | null = null) { return cardUrl(id, f); }
}
