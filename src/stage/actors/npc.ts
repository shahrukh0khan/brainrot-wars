import type gsap from 'gsap';
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { canvasTexture, dress } from '../materials.ts';
import { Actor, type AttackCtx, type Fx } from './Actor.ts';

const face = (broken: boolean) => canvasTexture(32, 32, c => {
  c.fillStyle = '#9a9fa8'; c.fillRect(0, 0, 32, 32);
  for (let i = 0; i < 160; i++) { c.fillStyle = i % 2 ? '#90959e' : '#a5aab3'; c.fillRect((i * 13) % 32, (i * 7 + (i >> 3)) % 32, 1, 1); }
  c.fillStyle = '#16181d'; c.fillRect(8, 12, 4, 4); c.fillRect(20, 12, 4, 4); c.fillRect(11, 23, 10, 1);
  c.fillStyle = '#737882'; c.fillRect(15, 14, 2, 6); c.fillRect(7, 9, 6, 1); c.fillRect(19, 9, 6, 1);
  if (broken) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { c.fillStyle = (x + y) % 2 ? '#ff00e6' : '#0a0a0a'; c.fillRect(17 + x * 4, 1 + y * 4, 4, 4); }
}, true);
const missing = () => canvasTexture(16, 16, c => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { c.fillStyle = (x + y) % 2 ? '#ff00e6' : '#101010'; c.fillRect(x * 4, y * 4, 4, 4); } }, true);
const cloth = () => canvasTexture(32, 32, c => {
  c.fillStyle = '#5f646e'; c.fillRect(0, 0, 32, 32); for (let i = 0; i < 300; i++) { c.fillStyle = i % 2 ? '#555a63' : '#6a6f79'; c.fillRect((i * 17) % 32, (i * 11 + (i >> 4)) % 32, 1, 1); }
  c.fillStyle = '#3d4149'; c.fillRect(15, 0, 2, 32); c.fillStyle = '#c9ccd2'; c.fillRect(21, 8, 6, 4);
}, true);

export class Npc extends Actor {
  id = 'npc' as const;
  palette = [0x9a9fa8, 0x5f646e, 0xff00e6, 0x00ffe1];
  private torso = new Group(); private head = new Group(); private arms: Group[] = []; private legs: Group[] = []; private faces: Mesh[] = []; private shard: Mesh;
  constructor(fx: Fx) {
    super(fx, 0x00ffe1, 0.3);
    this.height = 2.02;
    const m = (o: object) => dress(new MeshStandardMaterial({ flatShading: true, roughness: 0.9, ...o }), this.look, { flat: true });
    const skin = m({ color: 0x9a9fa8 }), shirt = m({ map: cloth() }), legsM = m({ color: 0x3a3e47 }), bad = m({ map: missing(), emissive: 0xff00e6, emissiveIntensity: 0.25 });
    const mk = (g: BoxGeometry | CylinderGeometry, mat: MeshStandardMaterial, p: Group, x = 0, y = 0, z = 0) => { const o = new Mesh(g, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    this.torso.position.y = 0.8; this.body.add(this.torso);
    mk(new CylinderGeometry(0.36, 0.25, 0.62, 6), shirt, this.torso, 0, 0.32).scale.z = 0.62;
    mk(new CylinderGeometry(0.1, 0.1, 0.14, 6), skin, this.torso, 0, 0.68);
    this.shard = mk(new BoxGeometry(0.2, 0.2, 0.2), bad, this.torso, 0.24, 0.16, 0.1);
    this.head.position.y = 0.74; this.torso.add(this.head);
    for (const broken of [false, true]) { const mats = [skin, skin, m({ color: 0x4a4e57 }), skin, m({ map: face(broken) }), skin]; const h = new Mesh(new BoxGeometry(0.42, 0.48, 0.42), mats); h.position.y = 0.24; h.castShadow = true; this.head.add(h); this.faces.push(h); }
    for (const s of [1, -1]) {
      const a = new Group(); a.position.set(0.4 * s, 0.54, 0); this.torso.add(a); this.arms.push(a);
      mk(new CylinderGeometry(0.1, 0.085, 0.34, 5), shirt, a, 0, -0.14); mk(new CylinderGeometry(0.075, 0.065, 0.32, 5), skin, a, 0, -0.45); mk(new BoxGeometry(0.13, 0.15, 0.09), s === 1 ? bad : skin, a, 0, -0.66);
      const l = new Group(); l.position.set(0.14 * s, 0, 0); this.body.add(l); l.position.y = 0.82; this.legs.push(l);
      mk(new CylinderGeometry(0.125, 0.09, 0.72, 5), legsM, l, 0, -0.36); mk(new BoxGeometry(0.17, 0.12, 0.32), m({ color: 0x22252b }), l, 0, -0.76, 0.06);
    }
  }
  protected pose(t: number) {
    const p = this.p, loop = t % 4.2, st = Math.floor(t * 8) / 8; // stepped, like a stuck walk cycle
    const tpose = loop > 3.55 && loop < 3.95 ? 1 : 0, wave_ = loop < 1.6 ? 1 : 0, stuck = loop > 2 && loop < 3.2 ? 1 : 0;
    const g = (tpose || (loop > 1.9 && loop < 2.02)) ? 0.55 : 0;
    this.look.uGlitch.value = Math.max(g * 0.5, p.hurt * 0.7, p.special);
    this.faces[0].visible = !(g || p.strike || p.hurt > 0.2); this.faces[1].visible = !this.faces[0].visible;
    this.torso.rotation.set(p.strike * 0.3, Math.sin(st * 1.5) * 0.06 - p.strike * 0.5, 0);
    this.head.rotation.set(0, stuck ? (Math.floor(t * 10) % 2) * 0.5 : Math.round(Math.sin(st * 0.8) * 2) * 0.25, tpose * 0.5);
    this.arms.forEach((a, i) => {
      const s = i ? -1 : 1;
      a.rotation.set(i === 0 ? -p.strike * 1.7 : 0, 0, s * (tpose ? 1.57 : i === 0 && wave_ && !p.strike ? 2.5 + Math.round(Math.sin(t * 9)) * 0.3 : 0.1));
    });
    const walk = stuck * Math.sin(Math.floor(t * 12) / 12 * 10) * 0.5; this.legs.forEach((l, i) => { l.rotation.x = i ? -walk : walk; });
    this.shard.rotation.set(Math.floor(t * 3), Math.floor(t * 4), 0); this.shard.position.y = 0.16 + (Math.floor(t * 5) % 3) * 0.08;
  }
  /** Teleports by dropping frames, strikes, snaps back. */
  attack(tl: gsap.core.Timeline, c: AttackCtx) {
    const p = this.p, to = this.local(c.target);
    tl.to(p, { special: 0.9, duration: 0.16 }, 0).add(() => this.fx.sfx('glitch'), 0.02)
      .add(() => this.fx.chunks(this.at(0.5), [0xff00e6, 0x00ffe1, 0x111111], 14, 2), 0.16)
      .set(p, { x: to.x * 0.76, z: to.z * 0.76 }, 0.2).to(p, { special: 0, duration: 0.1 }, 0.22)
      .to(p, { strike: 1, duration: 0.06, ease: 'power4.in' }, 0.32)
      .add(() => { this.fx.burst('square', c.target, { n: 18, speed: 4, color: [0xff00e6, 0x00ffe1, 0xffffff], size: 0.22 }); this.fx.sfx('zap'); c.onHit(); }, 0.38)
      .to(p, { special: 0.9, strike: 0, duration: 0.12 }, 0.52).set(p, { x: 0, z: 0 }, 0.64).to(p, { special: 0, duration: 0.15 }, 0.66);
  }
  override defeat() {
    const p = this.p;
    return this.gs().to(p, { special: 1.6, duration: 0.5, ease: 'steps(5)' }).add(() => { this.fx.sfx('glitch'); this.fx.chunks(this.at(0.5), this.palette, 50, 3.5); }, 0.35)
      .to(this.look.uDissolve, { value: 1.1, duration: 0.4 }, 0.35);
  }
}
