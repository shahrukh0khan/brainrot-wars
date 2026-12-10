import type gsap from 'gsap';
import { BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, Mesh, MeshStandardMaterial, Object3D, SphereGeometry } from 'three';
import type { FusionId } from '../../engine/types.ts';
import { canvasTexture, dress } from '../materials.ts';
import { Actor, wave, type AttackCtx, type Fx } from './Actor.ts';

/** A dancing cat as a 1999 screensaver would have rendered it: few polygons, smeared 32px textures, total commitment. */
const fur = () => canvasTexture(32, 32, c => {
  c.fillStyle = '#e8873a'; c.fillRect(0, 0, 32, 32);
  for (let i = 0; i < 260; i++) { c.fillStyle = ['#d97427', '#f39a50', '#e07f30'][i % 3]; c.fillRect((i * 13) % 32, (i * 29) % 32, 1, 1); }
  c.fillStyle = '#8f3f12'; for (const x of [3, 10, 17, 24]) for (let y = 0; y < 18; y++) c.fillRect(x + (y >> 2) % 2, y, 2, 1);
}, true);
const face = () => canvasTexture(64, 64, c => {
  c.fillStyle = '#e8873a'; c.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 400; i++) { c.fillStyle = i % 2 ? '#dd7a2b' : '#f09348'; c.fillRect((i * 23) % 64, (i * 41) % 64, 1, 1); }
  c.fillStyle = '#8f3f12'; for (const x of [24, 31, 38]) c.fillRect(x, 2, 3, 13);
  c.fillRect(1, 34, 9, 2); c.fillRect(1, 40, 8, 2); c.fillRect(54, 34, 9, 2); c.fillRect(55, 40, 8, 2);
  c.fillStyle = '#fff2dc'; c.fillRect(19, 37, 26, 18); c.fillRect(16, 41, 32, 11);
  for (const x of [12, 37]) { c.fillStyle = '#17120f'; c.fillRect(x - 1, 18, 17, 18); c.fillStyle = '#b7ff3c'; c.fillRect(x, 19, 15, 16); c.fillStyle = '#17120f'; c.fillRect(x + 5, 20, 6, 14); c.fillStyle = '#fff'; c.fillRect(x + 3, 21, 4, 4); }
  c.fillStyle = '#ff7a9a'; c.fillRect(29, 38, 6, 4); c.fillStyle = '#5b2414'; c.fillRect(31, 42, 2, 4); c.fillRect(24, 46, 16, 2); c.fillRect(22, 44, 2, 2); c.fillRect(40, 44, 2, 2); c.fillStyle = '#ff6b81'; c.fillRect(28, 48, 8, 4);
}, true);

export class Cat extends Actor {
  id = 'cat' as const;
  palette = [0xe8873a, 0xfff2dc, 0xb7ff3c, 0x8f3f12];
  private hips = new Group(); private chest = new Group(); private head = new Group(); private arms: Group[] = []; private legs: Group[] = []; private tail: Group[] = [];
  private shades = new Group(); private ghostT = 0;
  constructor(fx: Fx) {
    super(fx, 0xff5cc8, 0.35);
    this.height = 1.95;
    const m = (o: object) => dress(new MeshStandardMaterial({ flatShading: true, roughness: 0.8, ...o }), this.look, { flat: true });
    const orange = m({ map: fur() }), cream = m({ color: 0xfff2dc }), pink = m({ color: 0xff8fa8 }), faceM = m({ map: face() });
    const mk = (g: BufferGeometry, mat: MeshStandardMaterial, p: Object3D, x = 0, y = 0, z = 0) => { const o = new Mesh(g, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    this.hips.position.y = 0.5; this.body.add(this.hips);
    mk(new SphereGeometry(0.29, 7, 5), orange, this.hips, 0, 0.02).scale.set(1, 0.9, 0.85);
    this.chest.position.y = 0.16; this.hips.add(this.chest);
    mk(new CylinderGeometry(0.18, 0.28, 0.44, 7), orange, this.chest, 0, 0.16);
    mk(new SphereGeometry(0.2, 6, 4), cream, this.chest, 0, 0.12, 0.11).scale.set(0.9, 1.15, 0.8);
    this.head.position.y = 0.42; this.chest.add(this.head);
    mk(new IcosahedronGeometry(0.4, 1), orange, this.head, 0, 0.28).scale.set(1.12, 0.9, 0.85);
    const plate = mk(new BoxGeometry(0.64, 0.58, 0.16, 1, 1, 1), orange, this.head, 0, 0.27, 0.29); plate.material = [orange, orange, orange, orange, faceM, orange] as never; plate.geometry = this.bevel(plate.geometry as BoxGeometry);
    mk(new BoxGeometry(0.2, 0.1, 0.1), cream, this.head, 0, 0.13, 0.38);
    for (const s of [1, -1]) {
      mk(new ConeGeometry(0.17, 0.32, 4), orange, this.head, 0.26 * s, 0.67, 0).rotation.set(0, Math.PI / 4, -0.28 * s);
      mk(new ConeGeometry(0.09, 0.2, 3), pink, this.head, 0.26 * s, 0.65, 0.08).rotation.set(0.1, 0, -0.28 * s);
      for (const y of [0, 1]) { const w = mk(new BoxGeometry(0.34, 0.012, 0.012), cream, this.head, 0.46 * s, 0.15 + y * 0.06, 0.34); w.rotation.z = s * (y - 0.5) * 0.4; }
      const a = new Group(); a.position.set(0.2 * s, 0.32, 0); this.chest.add(a); this.arms.push(a);
      mk(new CylinderGeometry(0.075, 0.095, 0.4, 5), orange, a, 0, -0.18); mk(new IcosahedronGeometry(0.115, 0), cream, a, 0, -0.42, 0.02);
      const l = new Group(); l.position.set(0.15 * s, -0.08, 0); this.hips.add(l); this.legs.push(l);
      mk(new CylinderGeometry(0.12, 0.085, 0.34, 5), orange, l, 0, -0.16); mk(new BoxGeometry(0.19, 0.11, 0.3), cream, l, 0, -0.36, 0.06);
    }
    let parent: Object3D = this.hips;
    for (let i = 0; i < 5; i++) { const g = new Group(); g.position.set(0, i ? 0.2 : 0, i ? 0 : -0.24); mk(new CylinderGeometry(0.062 - i * 0.005, 0.07 - i * 0.005, 0.23, 5), i === 4 ? cream : orange, g, 0, 0.1); parent.add(g); parent = g; this.tail.push(g); }
    // Infinite Groove gear: star shades and a mirror-ball crown.
    const lens = m({ color: 0x140a24, metalness: 0.9, roughness: 0.15, emissive: 0xff2fa0, emissiveIntensity: 0.5 });
    for (const s of [1, -1]) mk(new CylinderGeometry(0.17, 0.17, 0.06, 5), lens, this.shades, 0.165 * s, 0.32, 0.41).rotation.set(Math.PI / 2, Math.PI, 0);
    mk(new BoxGeometry(0.14, 0.04, 0.05), lens, this.shades, 0, 0.34, 0.41);
    mk(new IcosahedronGeometry(0.2, 2), m({ color: 0xffffff, metalness: 1, roughness: 0.18, emissive: 0x6f7cff, emissiveIntensity: 0.35 }), this.shades, 0, 0.86, 0);
    this.shades.visible = false; this.head.add(this.shades);
  }
  private bevel(g: BoxGeometry) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getZ(i) > 0) { p.setX(i, p.getX(i) * 0.86); p.setY(i, p.getY(i) * 0.86); } else { p.setX(i, p.getX(i) * 1.08); } g.computeVertexNormals(); return g; }
  protected override onFusion(f: FusionId | null) { this.shades.visible = !!f; this.energy = f ? 1.35 : 1; this.size = f ? 1.12 : 1; this.height = f ? 2.35 : 1.95; this.look.uRimPow.value = 0.35; }
  protected pose(t: number, dt: number) {
    const p = this.p, b = t * 7.33, u = this.fusion ? 1 : 0; // 140 BPM sways
    // Keyframes are held for 1/15s so the dance stutters like an old GIF.
    const s = (f: number, o = 0) => Math.sin(Math.floor(b * 4) / 4 * f + o), amp = 1 + u * 0.35 + p.win * 0.4;
    const bounce = Math.abs(s(1)) * 0.13 * amp;
    this.hips.position.y = 0.5 + bounce; this.hips.position.x = s(0.5) * 0.12 * amp; this.hips.rotation.set(0, s(0.5) * 0.35, s(0.5) * -0.16 * amp);
    this.chest.rotation.set(-p.hurt * 0.5, s(0.5) * -0.3, s(0.5) * 0.24 * amp);
    this.head.rotation.set(s(1, 0.6) * 0.1 + p.hurt * 0.4, s(0.25) * 0.2, s(0.5, 0.8) * 0.22 * amp);
    const armsUp = Math.max(0.75, p.strike, p.win) * (1 - p.hurt);
    this.arms.forEach((a, i) => { const k = i ? -1 : 1; a.rotation.set(-0.45 + s(1, i * 2.6) * 0.5, 0, k * (armsUp * 2.35 + s(1, i * Math.PI) * 0.5 * (1 - p.strike)) - k * p.strike * 0.75); });
    this.legs.forEach((l, i) => { const k = i ? -1 : 1; l.rotation.set(s(0.5, i * Math.PI) * 0.45, 0, k * 0.1 - this.hips.rotation.z); l.position.y = -0.08 - bounce * 0.4; });
    this.tail.forEach((g, i) => { g.rotation.set(i ? -0.2 : -0.75, 0, s(1, -i * 0.7) * 0.4); });
    this.look.uHue.value = u ? (t * 0.35) % 1 + 0.001 : 0;
    if (u && (this.ghostT += dt) > 0.22 && Math.abs(p.x) + Math.abs(p.spin) > 0.2) { this.ghostT = 0; this.fx.ghost(this.body, [0xff2fa0, 0x2fe0ff, 0xb7ff3c][(t * 5 | 0) % 3], 0.35); }
  }
  /** Becomes a spinning top made of cat. */
  attack(tl: gsap.core.Timeline, c: AttackCtx) {
    const p = this.p, to = this.local(c.target);
    tl.to(p, { squash: 0.35, duration: 0.14 }, 0).to(p, { spin: -0.6, duration: 0.14 }, 0)
      .add(() => { this.fx.sfx('spin'); this.fx.burst('note', this.at(0.8), { n: 8, speed: 2.5, color: [0xff5cc8, 0x5cf0ff, 0xc6ff3c], size: 0.42, up: 2 }); }, 0.14)
      .to(p, { spin: Math.PI * 6, duration: 0.62, ease: 'power1.inOut' }, 0.14).to(p, { strike: 1, squash: -0.05, duration: 0.1 }, 0.14)
      .to(p, { x: to.x * 0.82, z: to.z * 0.82, duration: 0.24, ease: 'power2.in' }, 0.16)
      .add(() => { this.fx.burst(c.fused ? 'note' : 'star', c.target, { n: c.fused ? 24 : 12, speed: 4.5, color: [0xff5cc8, 0x5cf0ff, 0xc6ff3c, 0xffd45c], size: 0.4 }); this.fx.sfx('slap'); c.onHit(); }, 0.4)
      .to(p, { x: 0, z: 0, duration: 0.3, ease: 'power2.inOut' }, 0.5).to(p, { strike: 0, duration: 0.15 }, 0.7).set(p, { spin: 0 }, 0.78);
  }
}
