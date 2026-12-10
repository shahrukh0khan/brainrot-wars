import type gsap from 'gsap';
import { Group, Mesh, MeshPhysicalMaterial } from 'three';
import { dress } from '../materials.ts';
import { sculpt, type Prim } from '../sculpt.ts';
import { Actor, once, wave, type AttackCtx, type Fx } from './Actor.ts';

const FUR = 0xd98a35, DARK = 0xb8651f, CREAM = 0xf8e3bd, RED = 0xc9202e, INK = 0x1d1210;

const geo = () => once('doge', () => {
  const torso: Prim[] = [
    { s: 'ball', p: [0, 0.74, 0], r: [0.27, 0.2, 0.2], c: RED },
    { s: 'ball', p: [0, 0.92, 0.01], r: [0.27, 0.24, 0.2], c: FUR, k: 0.1 },
    { s: 'ball', p: [0, 1.22, -0.03], r: [0.5, 0.3, 0.27], c: FUR, k: 0.14 },
    { s: 'ball', p: [0.21, 1.25, 0.17], r: [0.235, 0.165, 0.14], rot: [0.1, 0.25, -0.12], c: FUR, k: 0.035, m: true },
    { s: 'ball', p: [0.2, 1.46, -0.04], r: [0.2, 0.13, 0.15], rot: [0, 0, -0.5], c: FUR, k: 0.1, m: true },
    { s: 'ball', p: [0.38, 1.05, -0.04], r: [0.15, 0.25, 0.17], rot: [0, 0, -0.35], c: FUR, k: 0.1, m: true },
    ...[0.83, 0.94, 1.05].map((y): Prim => ({ s: 'ball', p: [0.078, y, 0.185], r: [0.075, 0.05, 0.045], c: CREAM, k: 0.02, m: true })),
    { s: 'cap', p: [0.15, 0.7, 0.01], q: [0.24, 0.5, 0.02], r: [0.17, 0.16], c: RED, k: 0.06, m: true },
    { s: 'box', p: [0, 0.83, 0], r: [0.275, 0.028, 0.215], c: 0xffffff, k: 0.02 },
    { s: 'ball', op: 'paint', p: [0, 1.1, 0.26], r: [0.25, 0.3, 0.2], c: CREAM, soft: 0.05 },
    { s: 'box', op: 'paint', p: [0, 0.71, 0], r: [0.4, 0.1, 0.4], c: RED, soft: 0.012 },
    { s: 'box', op: 'paint', p: [0, 0.825, 0], r: [0.4, 0.03, 0.4], round: 0.01, c: 0xfdfaf2, soft: 0.012 },
  ];
  // Curled tail
  for (let i = 0; i < 9; i++) { const a = i * 0.62 - 0.5, R = 0.2 - i * 0.012; torso.push({ s: 'ball', p: [0, 1.0 + Math.sin(a) * R, -0.34 - Math.cos(a) * R * 0.9], r: 0.095 - i * 0.005, c: i > 5 ? CREAM : FUR, k: 0.06 }); }
  const leg: Prim[] = [
    { s: 'cap', p: [0, 0, 0], q: [0.03, -0.2, 0.02], r: [0.155, 0.13], c: RED },
    { s: 'cap', p: [0.03, -0.2, 0.02], q: [0.03, -0.42, 0], r: [0.12, 0.08], c: FUR, k: 0.04 },
    { s: 'ball', p: [0.04, -0.27, -0.05], r: [0.09, 0.12, 0.09], c: FUR, k: 0.05 },
    { s: 'ball', p: [0.04, -0.46, 0.08], r: [0.12, 0.07, 0.17], c: CREAM, k: 0.05 },
  ];
  const head: Prim[] = [
    { s: 'cap', p: [0, -0.12, -0.03], q: [0, 0.1, 0], r: [0.22, 0.2], c: FUR },
    { s: 'ball', p: [0, 0.2, 0.02], r: [0.3, 0.265, 0.27], c: FUR, k: 0.08 },
    { s: 'ball', p: [0.17, 0.1, 0.1], r: [0.15, 0.14, 0.15], c: CREAM, k: 0.07, m: true },
    { s: 'cap', p: [0, 0.1, 0.2], q: [0, 0.085, 0.38], r: [0.14, 0.1], c: CREAM, k: 0.06 },
    { s: 'ball', p: [0, 0.155, 0.47], r: [0.062, 0.045, 0.04], c: INK, k: 0.01 },
    { s: 'cap', p: [0.18, 0.36, 0], q: [0.25, 0.56, -0.02], r: [0.115, 0.03], c: FUR, k: 0.05, m: true },
    { s: 'ball', op: 'cut', p: [0.205, 0.42, 0.095], r: [0.05, 0.1, 0.045], rot: [0, 0, -0.3], k: 0.03, m: true },
    { s: 'cap', op: 'paint', p: [0, 0.05, 0.49], q: [0.09, 0.06, 0.45], r: [0.018, 0.018], c: INK, soft: 0.012 },
    { s: 'cap', op: 'paint', p: [0.09, 0.06, 0.45], q: [0.15, 0.115, 0.34], r: [0.018, 0.026], c: INK, soft: 0.012 },
    { s: 'cap', op: 'paint', p: [0, 0.05, 0.49], q: [0, 0.13, 0.5], r: [0.012, 0.012], c: INK, soft: 0.01 },
    { s: 'cap', op: 'paint', p: [0, 0.05, 0.49], q: [-0.1, 0.055, 0.44], r: [0.018, 0.014], c: INK, soft: 0.012 },
    { s: 'ball', op: 'cut', p: [0.115, 0.245, 0.29], r: [0.055, 0.035, 0.05], k: 0.03, m: true },
    { s: 'ball', op: 'paint', p: [0.12, 0.345, 0.25], r: [0.05, 0.032, 0.08], rot: [0, 0, 0.35], c: CREAM, m: true, soft: 0.02 },
    { s: 'ball', op: 'paint', p: [0, 0.48, -0.05], r: [0.12, 0.12, 0.3], c: DARK, soft: 0.1 },
    { s: 'ball', op: 'paint', p: [0.205, 0.43, 0.09], r: [0.05, 0.1, 0.07], rot: [0, 0, -0.3], c: 0x8a4420, m: true, soft: 0.02 },
  ];
  const eye: Prim[] = [{ s: 'ball', p: [0, 0, 0], r: [0.05, 0.038, 0.035], c: INK }, { s: 'ball', op: 'paint', p: [0.018, 0.018, 0.035], r: 0.014, c: 0xffffff, soft: 0.006 }];
  const upper: Prim[] = [
    { s: 'ball', p: [0, 0, 0], r: [0.21, 0.2, 0.2], c: FUR },
    { s: 'cap', p: [0, 0, 0], q: [0, -0.34, 0], r: [0.13, 0.105], c: FUR, k: 0.04 },
    { s: 'ball', p: [0, -0.2, 0.06], r: [0.125, 0.15, 0.125], c: FUR, k: 0.04 },
    { s: 'ball', p: [0, -0.19, -0.07], r: [0.115, 0.15, 0.1], c: FUR, k: 0.04 },
  ];
  const fore: Prim[] = [
    { s: 'cap', p: [0, 0, 0], q: [0, -0.3, 0], r: [0.135, 0.075], c: FUR },
    { s: 'ball', p: [0.03, -0.1, 0], r: [0.125, 0.14, 0.12], c: FUR, k: 0.04 },
    { s: 'cap', p: [0, -0.27, 0], q: [0, -0.33, 0], r: [0.095, 0.095], c: 0xf5f0e6, k: 0.02 },
    { s: 'ball', p: [0, -0.43, 0], r: [0.13, 0.11, 0.12], c: CREAM, k: 0.03 },
    ...[-0.075, -0.025, 0.025, 0.075].map((x): Prim => ({ s: 'ball', p: [x, -0.475, 0.075], r: [0.035, 0.055, 0.05], c: CREAM, k: 0.012 })),
  ];
  const L = 0.004;
  return { torso: sculpt(torso, 0.026, L), leg: sculpt(leg, 0.026, L), head: sculpt(head, 0.019, L * 0.6), eye: sculpt(eye, 0.009), upper: sculpt(upper, 0.026, L), fore: sculpt(fore, 0.022, L) };
});

export class Doge extends Actor {
  id = 'doge' as const;
  palette = [FUR, CREAM, RED, DARK];
  private torso = new Group(); private head = new Group();
  private arms: { sh: Group; el: Group; s: number }[] = [];
  private legs: Mesh[] = [];
  constructor(fx: Fx) {
    super(fx, 0xff9a4a, 0.3);
    this.height = 2.15;
    const g = geo();
    const mat = dress(new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.6, sheen: 0.3 }), this.look, { bump: 0.0055, scale: 26 });
    const mk = (x: keyof ReturnType<typeof geo>) => { const m = new Mesh(g[x], mat); m.castShadow = m.receiveShadow = true; return m; };
    for (const s of [1, -1]) { const l = mk('leg'); l.position.set(0.2 * s, 0.53, 0); l.scale.x = s; this.legs.push(l); this.body.add(l); }
    this.torso.add(mk('torso')); this.body.add(this.torso);
    this.head.position.set(0, 1.56, 0.02); this.head.add(mk('head'));
    for (const s of [1, -1]) { const e = mk('eye'); e.position.set(0.115 * s, 0.243, 0.262); this.head.add(e); }
    this.torso.add(this.head);
    for (const s of [1, -1]) {
      const sh = new Group(), el = new Group();
      sh.position.set(0.55 * s, 1.33, -0.02); el.position.y = -0.36;
      sh.add(mk('upper'), el); el.add(mk('fore')); this.torso.add(sh); this.arms.push({ sh, el, s });
    }
  }
  protected pose(t: number) {
    const p = this.p, br = wave(t, 2.1), cyc = (t * 0.22) % 1;
    // Cycles between a relaxed stance and a double-biceps flex.
    const flex = Math.max(p.wind, p.win, cyc > 0.62 ? Math.sin(((cyc - 0.62) / 0.38) * Math.PI) ** 0.6 : 0) * (1 - p.strike);
    this.torso.scale.set(1 + br * 0.012 + flex * 0.05, 1 + br * 0.012, 1 + br * 0.02 + flex * 0.05);
    this.torso.rotation.set(p.strike * 0.35 - p.hurt * 0.25, wave(t, 0.7) * 0.08 - p.strike * 0.7 + p.wind * 0.5, wave(t, 1.05) * 0.025);
    this.head.rotation.set(-flex * 0.18 + p.hurt * 0.4, wave(t, 0.55) * 0.22 * (1 - p.strike) + p.strike * 0.6, wave(t, 0.8) * 0.06);
    for (const { sh, el, s } of this.arms) {
      const lead = s === 1 ? p.strike : 0, pump = flex * wave(t, 9) * 0.05;
      sh.rotation.set(-lead * 1.65 - p.hurt * 0.5, 0, s * (0.35 + flex * 1.3 - lead * 0.2 + br * 0.03 + pump));
      el.rotation.set(-0.35 * (1 - flex) * (1 - lead), 0, s * (flex * 1.95 + pump * 2));
    }
    this.legs.forEach((l, i) => { l.rotation.x = (i ? -1 : 1) * p.strike * 0.5; });
  }
  attack(tl: gsap.core.Timeline, c: AttackCtx) {
    const p = this.p, to = this.local(c.target), d = 0.78;
    tl.to(p, { wind: 1, squash: 0.16, duration: 0.2, ease: 'power2.out' }, 0)
      .add(() => this.fx.sfx('whoosh'), 0.22)
      .to(p, { x: to.x * d, z: to.z * d, duration: 0.2, ease: 'power3.in' }, 0.22)
      .to(p, { lift: 0.55, duration: 0.1, yoyo: true, repeat: 1, ease: 'power1.out' }, 0.22)
      .to(p, { wind: 0, strike: 1, squash: -0.12, duration: 0.1, ease: 'power4.in' }, 0.32)
      .add(() => { this.fx.burst('star', c.target, { n: 14, speed: 4.5, color: [0xffd45c, 0xff7a2a] }); this.fx.sfx('punch'); c.onHit(); }, 0.42)
      .to(p, { strike: 0, squash: 0, duration: 0.25 }, 0.54)
      .to(p, { x: 0, z: 0, duration: 0.28, ease: 'power2.inOut' }, 0.52)
      .to(p, { lift: 0.35, duration: 0.14, yoyo: true, repeat: 1 }, 0.52);
  }
  /** Comedic collapse: freezes, topples like a statue, bounces, sinks. */
  override defeat() {
    const p = this.p;
    return this.gs().to(p, { wind: 1, duration: 0.12 }).to(p, { tilt: 0.12, duration: 0.25, ease: 'sine.inOut' })
      .to(p, { tilt: -1.55, duration: 0.32, ease: 'power3.in' })
      .add(() => { this.fx.sfx('thud'); this.fx.burst('smoke', this.at(0.1), { n: 14, speed: 2, color: [0x8a7a66], size: 0.6 }); })
      .to(p, { lift: 0.22, duration: 0.1, yoyo: true, repeat: 1 }).to(p, { lift: -1.2, duration: 0.35, ease: 'power2.in' }, '+=.12');
  }
}
