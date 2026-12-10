import type gsap from 'gsap';
import { Group, Mesh, MeshPhysicalMaterial } from 'three';
import { dress } from '../materials.ts';
import { sculpt, type Prim } from '../sculpt.ts';
import { Actor, once, wave, type AttackCtx, type Fx } from './Actor.ts';

const SKIN = 0xd9a05a, DARK = 0xa8642c, PALE = 0xf6e3b8, INK = 0x24120c, WET = 0x5cc3ff;
/** A glossy onion having the worst day of his life. */
const geo = () => once('sonion', () => {
  const bulb: Prim[] = [{ s: 'ball', p: [0, 0.78, 0], r: [0.68, 0.6, 0.64], c: SKIN }, { s: 'cap', p: [0, 1.2, 0], q: [0.03, 1.52, 0], r: [0.28, 0.09], c: SKIN, k: 0.22 }, { s: 'ball', p: [0, 0.2, 0], r: [0.2, 0.08, 0.2], c: PALE, k: 0.06 },
    ...Array.from({ length: 12 }, (_, i): Prim => { const a = (i / 12) * 6.283 + 0.26; return { s: 'ball', op: 'paint', p: [Math.sin(a) * 0.66, 0.8, Math.cos(a) * 0.62], r: [0.035, 0.62, 0.2], rot: [0, a, 0], c: DARK, soft: 0.03 }; }),
    { s: 'ball', op: 'paint', p: [0, 0.74, 0.62], r: [0.52, 0.4, 0.25], c: PALE, soft: 0.06 },
    { s: 'ball', op: 'cut', p: [0, 0.5, 0.66], r: [0.17, 0.12, 0.2], k: 0.05 }, { s: 'ball', op: 'paint', p: [0, 0.5, 0.56], r: [0.185, 0.135, 0.24], c: 0x5a1420, soft: 0.02 },
    ...[1, -1].flatMap((m): Prim[] => [{ s: 'cap', op: 'paint', p: [0.12 * m, 0.93, 0.66], q: [0.36 * m, 0.86, 0.56], r: [0.032, 0.032], c: INK, soft: 0.015 }, { s: 'cap', op: 'paint', p: [0.1 * m, 1.1, 0.6], q: [0.36 * m, 1.0, 0.52], r: [0.034, 0.026], c: INK, soft: 0.015 }]) ];
  const sprout: Prim[] = [0, 1, 2, 3].map((i): Prim => ({ s: 'cap', p: [0, 0, 0], q: [Math.sin(i * 1.7) * 0.22, 0.42 + (i % 2) * 0.14, Math.cos(i * 1.7) * 0.16], r: [0.055, 0.016], c: i % 2 ? 0x6fc23a : 0x4f9e2f, k: 0.05 }));
  const tear: Prim[] = [{ s: 'cap', p: [0, 0, 0], q: [0.03, -0.34, 0.03], r: [0.075, 0.1], c: WET, k: 0.05 }, { s: 'ball', p: [0.03, -0.4, 0.02], r: [0.13, 0.08, 0.1], c: 0xa8e2ff, k: 0.06 }];
  const limb: Prim[] = [{ s: 'cap', p: [0, 0, 0], q: [0, -0.26, 0], r: [0.055, 0.05], c: INK }, { s: 'ball', p: [0, -0.31, 0.04], r: [0.1, 0.075, 0.12], c: 0xffffff, k: 0.02 }];
  return { bulb: sculpt(bulb, 0.024), sprout: sculpt(sprout, 0.018), tear: sculpt(tear, 0.018), limb: sculpt(limb, 0.018) };
});
export class Sonion extends Actor {
  id = 'sonion' as const; palette = [SKIN, PALE, WET, 0x6fc23a]; private bulb = new Group(); private tears: Mesh[] = []; private arms: Mesh[] = []; private legs: Mesh[] = []; private leaf: Mesh; private drip = 0;
  constructor(fx: Fx) {
    super(fx, 0xffd08a, 0.35); this.height = 2.05; const g = geo(), mat = dress(new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.25 }), this.look), mk = (x: keyof ReturnType<typeof geo>) => { const m = new Mesh(g[x], mat); m.castShadow = m.receiveShadow = true; return m; };
    this.bulb.add(mk('bulb')); this.bulb.position.y = 0.22; this.body.add(this.bulb); this.leaf = mk('sprout'); this.leaf.position.set(0.03, 1.5, 0); this.bulb.add(this.leaf);
    for (const s of [1, -1]) { const t = mk('tear'); t.position.set(0.25 * s, 0.83, 0.62); t.scale.x = s; this.bulb.add(t); this.tears.push(t); const a = mk('limb'); a.position.set(0.62 * s, 0.8, 0.1); this.bulb.add(a); this.arms.push(a); const l = mk('limb'); l.position.set(0.22 * s, 0.36, 0); this.body.add(l); this.legs.push(l); }
  }
  protected pose(t: number, dt: number) {
    const p = this.p, sob = Math.abs(wave(t, 5.5)) * (0.6 + p.wind); this.bulb.position.y = 0.22 + sob * 0.05; this.bulb.scale.set(1 + sob * 0.04, 1 - sob * 0.05, 1 + sob * 0.04); this.bulb.rotation.set(p.wind * -0.25 + p.strike * 0.5 - p.hurt * 0.3, 0, wave(t, 1.1) * 0.06); this.leaf.rotation.set(wave(t, 5.5) * 0.14, 0, wave(t, 2.1) * 0.16);
    this.tears.forEach((m, i) => { m.scale.y = 1 + wave(t, 8, i) * 0.14 + p.wind * 0.8; }); this.arms.forEach((a, i) => { const s = i ? -1 : 1; a.rotation.set(-p.strike * 1.6, 0, s * (0.9 + wave(t, 5.5, i) * 0.2 + (p.wind + p.win) * 1.4)); }); this.legs.forEach((l, i) => { l.rotation.x = (i ? -1 : 1) * p.strike * 0.6; });
    if ((this.drip += dt) > 0.55) { this.drip = 0; this.fx.burst('tear', this.at(0.4), { n: 2, speed: 1, up: 1, color: [0x8fd6ff], size: 0.2, spread: 0.3 }); }
  }
  /** Rolls over and cries on you at close range. */
  attack(tl: gsap.core.Timeline, c: AttackCtx) {
    const p = this.p, to = this.local(c.target);
    tl.to(p, { wind: 1, squash: 0.25, duration: 0.2 }, 0).add(() => this.fx.sfx('sob'), 0.02).to(p, { x: to.x * 0.76, z: to.z * 0.76, spin: Math.PI * 2, duration: 0.24, ease: 'power2.in' }, 0.22).to(p, { strike: 1, squash: 0, duration: 0.08 }, 0.4)
      .add(() => { this.fx.burst('tear', c.target, { n: 30, speed: 5, up: 2, color: [0x5cc3ff, 0xd5f0ff], size: 0.36 }); this.fx.sfx('splash'); this.fx.sfx('punch'); c.onHit(); }, 0.47).to(p, { wind: 0, strike: 0, x: 0, z: 0, duration: 0.3, ease: 'power2.inOut' }, 0.58).set(p, { spin: 0 }, 0.9);
  }
}
