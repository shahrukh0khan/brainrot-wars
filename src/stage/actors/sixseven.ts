import type gsap from 'gsap';
import { Group, Mesh, MeshPhysicalMaterial } from 'three';
import { dress } from '../materials.ts';
import { sculpt, type Prim } from '../sculpt.ts';
import { Actor, once, wave, type AttackCtx, type Fx } from './Actor.ts';

/** Two inflatable numerals who only know one gesture. */
const face = (x: number, y: number, z: number, s: number): Prim[] => [...[-0.09, 0.09].flatMap((d): Prim[] => [{ s: 'ball', p: [x + d * s, y, z], r: [0.062, 0.085, 0.05], c: 0xffffff, k: 0.008 }, { s: 'ball', op: 'paint', p: [x + d * s + 0.012, y - 0.01, z + 0.05], r: 0.034, c: 0x111111, soft: 0.01 }])];
const geo = () => once('67', () => {
  const ring = Array.from({ length: 14 }, (_, i): Prim => { const a = (i / 14) * 6.283, b = ((i + 1) / 14) * 6.283; return { s: 'cap', p: [Math.sin(a) * 0.27, 0.4 + Math.cos(a) * 0.27, 0], q: [Math.sin(b) * 0.27, 0.4 + Math.cos(b) * 0.27, 0], r: [0.15, 0.15], c: 0xff4fb4, k: 0.06 }; });
  const curve = [[-0.28, 0.46], [-0.24, 0.8], [-0.04, 1.1], [0.2, 1.2]];
  const six: Prim[] = [...ring, ...curve.slice(0, -1).map((p, i): Prim => ({ s: 'cap', p: [p[0], p[1], 0], q: [curve[i + 1][0], curve[i + 1][1], 0], r: [0.15, 0.15], c: 0xff4fb4, k: 0.06 })), ...face(-0.16, 0.88, 0.15, 0.9)];
  const seven: Prim[] = [{ s: 'cap', p: [-0.27, 1.16, 0], q: [0.27, 1.16, 0], r: [0.15, 0.15], c: 0x2fe0ff }, { s: 'cap', p: [0.27, 1.16, 0], q: [-0.08, 0.16, 0], r: [0.15, 0.16], c: 0x2fe0ff, k: 0.05 }, ...face(0.06, 1.17, 0.15, 1)];
  return { six: sculpt(six, 0.024), seven: sculpt(seven, 0.024), hand: sculpt([{ s: 'ball', p: [0, 0, 0], r: [0.17, 0.06, 0.13], c: 0xffffff }, ...[-0.09, -0.03, 0.03, 0.09].map((x): Prim => ({ s: 'cap', p: [x, 0, 0.08], q: [x * 1.2, 0.02, 0.2], r: [0.034, 0.03], c: 0xffffff, k: 0.02 })), { s: 'cap', p: [0.14, 0, 0], q: [0.23, 0.04, 0.08], r: [0.036, 0.03], c: 0xffffff, k: 0.03 }], 0.016) };
});
export class SixSeven extends Actor {
  id = 'sixseven' as const; palette = [0xff4fb4, 0x2fe0ff, 0xffffff, 0xc6ff3c]; private a = new Group(); private b = new Group(); private hands: Mesh[] = [];
  constructor(fx: Fx) {
    super(fx, 0xffffff, 0.4); this.height = 2.1; const g = geo(), mat = dress(new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.12 }), this.look), mk = (x: keyof ReturnType<typeof geo>) => { const m = new Mesh(g[x], mat); m.castShadow = m.receiveShadow = true; return m; };
    this.a.add(mk('six')); this.b.add(mk('seven')); this.a.scale.setScalar(1.12); this.b.scale.setScalar(1.12); this.body.add(this.a, this.b); for (let i = 0; i < 2; i++) { const h = mk('hand'); this.body.add(h); this.hands.push(h); }
  }
  protected pose(t: number) {
    const p = this.p, w = wave(t, 6.2) * (1 + p.win * 0.5 + p.wind * 0.6) * (1 - p.strike); this.a.position.set(-0.47, 0.14 + Math.max(0, w) * 0.26 + p.strike * 0.3, 0); this.b.position.set(0.46, 0.14 + Math.max(0, -w) * 0.26 + p.strike * 0.3, 0); this.a.rotation.set(p.strike * 0.5 - p.hurt * 0.4, 0.12, 0.07 + w * 0.07); this.b.rotation.set(p.strike * 0.5 - p.hurt * 0.4, -0.12, -0.05 + w * 0.07);
    this.hands.forEach((h, i) => { const s = i ? 1 : -1; h.position.set(s * 0.98, 0.78 + w * -s * 0.28 + p.strike * 0.5, 0.34); h.rotation.set(-0.1, s * -0.5, 0); });
  }
  /** Six. Then seven. */
  attack(tl: gsap.core.Timeline, c: AttackCtx) {
    const p = this.p, to = this.local(c.target);
    tl.to(p, { wind: 1, duration: 0.2 }, 0).add(() => this.fx.sfx('select'), 0.04).add(() => this.fx.sfx('ready'), 0.16).to(p, { x: to.x * 0.74, z: to.z * 0.74, duration: 0.26, ease: 'power2.in' }, 0.2).to(p, { lift: 1.2, duration: 0.15, ease: 'power2.out' }, 0.2).to(p, { lift: 0, strike: 1, duration: 0.11, ease: 'power3.in' }, 0.35)
      .add(() => { this.fx.burst('star', c.target, { n: 26, speed: 6, color: [0xff4fb4, 0x2fe0ff, 0xffffff] }); this.fx.ring(c.target, 0xff4fb4, 2, 0.4); this.fx.sfx('bigboom'); c.onHit(); }, 0.46).to(p, { wind: 0, strike: 0, x: 0, z: 0, duration: 0.32, ease: 'power2.inOut' }, 0.6).to(p, { lift: 0.4, duration: 0.16, yoyo: true, repeat: 1 }, 0.6);
  }
}
