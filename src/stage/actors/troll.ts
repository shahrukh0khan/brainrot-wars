import type gsap from 'gsap';
import { rng } from '../../engine/rng.ts';
import { Actor, wave, type AttackCtx, type Fx } from './Actor.ts';
import { Sheet } from './flat.ts';

/** An original hand-drawn gremlin head, redrawn with fresh pen wobble several times a second. No body, no remorse. */
function sketch(c: CanvasRenderingContext2D, seed: number, grin: number, hurt: boolean) {
  const r = rng(seed * 131 + 7), j = (n: number) => (r() - 0.5) * n * 2;
  const path = (pts: number[][], close: boolean, jit = 3) => { const q = pts.map(([x, y]) => [x + j(jit), y + j(jit)]), n = q.length, mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; c.beginPath(); if (close) { let m = mid(q[n - 1], q[0]); c.moveTo(m[0], m[1]); q.forEach((p, i) => { m = mid(p, q[(i + 1) % n]); c.quadraticCurveTo(p[0], p[1], m[0], m[1]); }); c.closePath(); } else { c.moveTo(q[0][0], q[0][1]); for (let i = 1; i < n - 1; i++) { const m = mid(q[i], q[i + 1]); c.quadraticCurveTo(q[i][0], q[i][1], m[0], m[1]); } c.lineTo(q[n - 1][0], q[n - 1][1]); } };
  const shape = (pts: number[][], fill: string, w = 11) => { path(pts, true); c.fillStyle = fill; c.fill(); c.lineWidth = w; c.strokeStyle = '#141414'; c.stroke(); }, line = (pts: number[][], w = 7, col = '#141414') => { path(pts, false); c.lineWidth = w; c.strokeStyle = col; c.stroke(); };
  const g = grin * 26;
  // bat ears, then a lopsided bean of a head
  shape([[112, 210], [40, 120], [8, 70], [26, 190], [60, 290], [120, 310]], '#e9ecdf'); shape([[508, 200], [570, 110], [612, 66], [594, 190], [556, 286], [496, 304]], '#e9ecdf'); line([[88, 240], [54, 170], [40, 130]], 5, '#8a8d80'); line([[530, 232], [562, 164], [580, 124]], 5, '#8a8d80');
  shape([[300, 30], [440, 44], [524, 140], [540, 280], [506, 420 + g], [400, 520 + g], [270, 530 + g], [140, 470 + g], [84, 340], [92, 190], [170, 70]], '#fbfcf4', 13);
  shape([[322, 34], [306, -6], [340, 6], [346, 34]], '#fbfcf4', 8); // one hair
  for (let i = 0; i < 4; i++) line([[210 + i * 4, 82 + i * 17], [300, 70 + i * 17], [402 - i * 5, 86 + i * 17]], 4, '#9a9c90');
  // one brow up, one brow down
  line([[130, 168 - g], [186, 118 - g], [264, 150 - g]], 17); line([[352, 190], [420, 176], [488, 202]], 17);
  if (hurt) { for (const x of [200, 420]) { line([[x - 34, 200], [x + 30, 250]], 11); line([[x + 30, 200], [x - 34, 250]], 11); } }
  else { shape([[140, 220], [196, 180], [262, 216], [200, 246]], '#fff', 9); c.fillStyle = '#141414'; c.beginPath(); c.arc(220 + j(1), 216, 14, 0, 7); c.fill(); shape([[366, 232], [424, 204], [486, 230], [426, 250]], '#fff', 9); c.beginPath(); c.arc(440 + j(1), 230, 12, 0, 7); c.fill(); }
  line([[136, 262], [196, 278], [254, 258]], 5, '#777'); line([[370, 268], [430, 280], [486, 262]], 5, '#777'); line([[300, 230], [276, 292], [322, 306]], 8);
  // the grin
  const L = [104, 300 - g * 0.4], R = [524, 296 - g * 0.4], top = [[L[0], L[1]], [190, 350], [310, 366], [430, 350], [R[0], R[1]]], bot = [[500, 400 + g], [400, 474 + g], [290, 486 + g], [180, 440 + g], [118, 372 + g]];
  path([...top, ...bot], true, 2); c.save(); c.fillStyle = '#fff'; c.fill(); c.clip(); c.lineWidth = 6; c.strokeStyle = '#141414'; for (let i = 0; i < 11; i++) { const x = 110 + i * 41; c.beginPath(); c.moveTo(x + j(2), 280); c.lineTo(x + (x - 310) * -0.1, 520 + g); c.stroke(); } line([[96, 338 + g * 0.3], [200, 396 + g * 0.5], [310, 420 + g * 0.5], [430, 398 + g * 0.5], [532, 330 + g * 0.3]], 7); c.restore(); path([...top, ...bot], true, 2); c.lineWidth = 12; c.strokeStyle = '#141414'; c.stroke();
  line([[88, 270], [70, 300], [96, 326]], 8); line([[540, 262], [558, 292], [532, 322]], 8); line([[250, 506 + g], [300, 514 + g], [350, 504 + g]], 5, '#777');
}
export class Troll extends Actor {
  id = 'troll' as const; palette = [0xfbfcf4, 0x141414, 0xe9ecdf, 0xc6ff3c]; override flatArt = true; private sheet: Sheet; private frame = 0; private clock = 1;
  constructor(fx: Fx) { super(fx); this.height = 1.95; this.sheet = new Sheet(624, 600, 1.55, this.look); this.sheet.mesh.position.y = 0.38; this.body.add(this.sheet.mesh); this.redraw(); }
  private redraw() { this.sheet.draw(c => { c.translate(0, 16); sketch(c, ++this.frame % 5, Math.max(this.p.wind, this.p.win, Math.max(0, wave(this.t, 1.3)) ** 6), this.p.hurt > 0.2); }); }
  protected pose(t: number, dt: number) { if ((this.clock += dt) > 1 / 8) { this.clock = 0; this.redraw(); } this.body.position.y += wave(t, 1.9) * 0.07; const laugh = Math.max(this.p.win, Math.max(0, wave(t, 1.3)) ** 6); this.body.rotation.z += wave(t, 0.8) * 0.06 + wave(t, 30) * 0.03 * laugh; this.body.scale.y *= 1 + wave(t, 30, 1) * 0.02 * laugh; }
  /** Inflates with smugness, then headbutts. */
  attack(tl: gsap.core.Timeline, c: AttackCtx) {
    const p = this.p, to = this.local(c.target);
    tl.to(p, { wind: 1, squash: -0.3, duration: 0.24, ease: 'back.out(2)' }, 0).add(() => this.fx.sfx('sob'), 0.04).to(p, { x: to.x * 0.8, z: to.z * 0.8, duration: 0.16, ease: 'power3.in' }, 0.28).to(p, { tilt: -Math.sign(to.x || 1) * 0.5, duration: 0.12 }, 0.28)
      .add(() => { this.fx.burst('L', c.target, { n: 9, speed: 4, up: 2, color: [0xc6ff3c, 0xffffff], size: 0.55 }); this.fx.sfx('slap'); c.onHit(); }, 0.44).to(p, { x: 0, z: 0, tilt: 0, duration: 0.3, ease: 'power2.inOut' }, 0.54).to(p, { wind: 0, squash: 0, duration: 0.3 }, 0.6);
  }
  /** Leaves laughing. */
  override defeat() { const p = this.p; return this.gs().to(p, { win: 1, wind: 1, duration: 0.2 }).add(() => this.fx.sfx('spin')).to(p, { lift: 4, x: 1.5, tilt: -9, duration: 0.75, ease: 'power2.in' }).to(p, { emerge: 0.001, duration: 0.1 }); }
}
