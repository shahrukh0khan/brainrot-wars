import type gsap from 'gsap';
import { rng } from '../../engine/rng.ts';
import { Actor, wave, type AttackCtx, type Fx } from './Actor.ts';
import { Sheet } from './flat.ts';

type Mood = 'idle' | 'cry' | 'hurt';
/** Redrawn from scratch with fresh pen wobble several times a second: a real boiling line, not a static sticker. */
function sketch(c: CanvasRenderingContext2D, seed: number, mood: Mood, sag: number, tear: number) {
  const r = rng(seed * 131 + 7), j = (n = 3) => (r() - 0.5) * n * 2;
  const path = (pts: number[][], close = false, jit = 2.6) => {
    const q = pts.map(([x, y]) => [x + j(jit), y + j(jit)]); c.beginPath();
    if (close) { const n = q.length, mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; let m = mid(q[n - 1], q[0]); c.moveTo(m[0], m[1]); q.forEach((p, i) => { m = mid(p, q[(i + 1) % n]); c.quadraticCurveTo(p[0], p[1], m[0], m[1]); }); c.closePath(); }
    else { c.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length - 1; i++) c.quadraticCurveTo(q[i][0], q[i][1], (q[i][0] + q[i + 1][0]) / 2, (q[i][1] + q[i + 1][1]) / 2); const l = q[q.length - 1]; c.lineTo(l[0], l[1]); }
  };
  const shape = (pts: number[][], fill: string, w = 9) => { path(pts, true); c.fillStyle = fill; c.fill(); c.lineWidth = w; c.strokeStyle = '#141414'; c.stroke(); };
  const line = (pts: number[][], w = 7, col = '#141414') => { path(pts); c.lineWidth = w; c.strokeStyle = col; c.stroke(); };
  const s = sag * 16;
  // legs and shoes
  shape([[190, 560], [178, 690], [250, 692], [258, 580]], '#8d8d8d'); shape([[270, 580], [276, 692], [346, 690], [340, 560]], '#8d8d8d');
  shape([[150, 700], [172, 674], [250, 682], [254, 712], [160, 716]], '#f4f4f4'); shape([[274, 712], [278, 682], [350, 674], [382, 700], [370, 716]], '#f4f4f4');
  // slumped hoodie
  shape([[170, 380 + s], [118, 470 + s], [136, 590], [262, 612], [392, 590], [408, 470 + s], [352, 376 + s], [262, 356 + s]], '#c9c9c9', 10);
  for (let i = 0; i < 9; i++) line([[150 + i * 10, 560 - i * 3], [176 + i * 10, 520 - i * 4]], 3, '#6a6a6a');
  line([[186, 540], [262, 552], [340, 540]], 5); line([[240, 420 + s], [236, 476 + s]], 4); line([[288, 420 + s], [294, 470 + s]], 4);
  if (mood === 'cry') { // both hands to the face
    shape([[140, 450 + s], [104, 380 + s], [140, 300 + s], [186, 296 + s], [176, 372 + s], [190, 452 + s]], '#c9c9c9'); shape([[384, 450 + s], [420, 380 + s], [384, 300 + s], [338, 296 + s], [348, 372 + s], [334, 452 + s]], '#c9c9c9');
  } else {
    shape([[140, 420 + s], [92, 520 + s], [98, 640], [140, 644], [150, 530 + s], [184, 450 + s]], '#c9c9c9'); shape([[386, 420 + s], [430, 520 + s], [424, 640], [384, 644], [372, 530 + s], [340, 450 + s]], '#c9c9c9');
    shape([[100, 636], [98, 682], [140, 684], [142, 640]], '#fbfbfb', 7); shape([[384, 640], [384, 684], [426, 682], [424, 636]], '#fbfbfb', 7);
  }
  // egg of sorrow
  c.save(); c.translate(0, s);
  shape([[262, 44], [372, 76], [412, 190], [396, 306], [330, 388], [254, 398], [176, 378], [124, 298], [118, 180], [160, 76]], '#fbfbfb', 11);
  for (let i = 0; i < 7; i++) line([[366 + i * 4, 246 + i * 9], [392 + i, 226 + i * 9]], 3, '#8a8a8a');
  line([[176, 148], [206, 124], [238, 130]], 7); line([[290, 130], [324, 122], [356, 146]], 7);
  line([[196, 100], [262, 92], [330, 102]], 4, '#777'); line([[214, 78], [262, 72], [312, 80]], 3, '#999');
  const shut = mood === 'cry' || mood === 'hurt';
  for (const x of [204, 322]) {
    if (shut) { line([[x - 32, 198], [x, 182], [x + 32, 200]], 8); line([[x - 28, 212], [x, 204], [x + 28, 212]], 4); }
    else { c.beginPath(); c.ellipse(x + j(1), 194 + j(1), 33, 25, 0, 0, 7); c.fillStyle = '#fff'; c.fill(); c.lineWidth = 7; c.strokeStyle = '#141414'; c.stroke(); c.beginPath(); c.arc(x + 4 + j(1), 202, 10, 0, 7); c.fillStyle = '#141414'; c.fill(); line([[x - 38, 180], [x, 174], [x + 38, 184]], 9); }
    line([[x - 28, 234], [x, 246], [x + 26, 234]], 4, '#555'); line([[x - 20, 248], [x, 257], [x + 18, 248]], 3, '#888');
  }
  line([[258, 216], [244, 268], [270, 276]], 6);
  if (mood === 'cry') { shape([[222, 320], [262, 300], [304, 320], [296, 358], [262, 366], [230, 356]], '#2a2a2a', 7); line([[236, 322], [262, 314], [290, 322]], 9, '#fff'); }
  else if (mood === 'hurt') line([[214, 336], [236, 320], [258, 338], [282, 320], [308, 338]], 8);
  else { line([[222, 342], [262, 318], [308, 344]], 8); line([[244, 362], [264, 356], [284, 364]], 4, '#777'); }
  // tears
  const ty = (tear % 1) * 110;
  const drop = (x: number, y: number, k: number) => { c.beginPath(); c.moveTo(x, y - 24 * k); c.quadraticCurveTo(x + 20 * k, y + 6 * k, x, y + 14 * k); c.quadraticCurveTo(x - 20 * k, y + 6 * k, x, y - 24 * k); c.fillStyle = '#a9d4ff'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#141414'; c.stroke(); };
  if (mood === 'cry') { for (const x of [180, 346]) { path([[x - 12, 216], [x - 16, 300], [x - 14, 384], [x + 14, 384], [x + 14, 300], [x + 12, 216]], true); c.fillStyle = '#a9d4ff'; c.fill(); c.lineWidth = 5; c.strokeStyle = '#141414'; c.stroke(); } }
  else drop(176, 250 + ty, 1);
  c.restore();
}

export class Melancholy extends Actor {
  id = 'melancholy' as const;
  palette = [0xfbfbfb, 0x141414, 0xa9d4ff, 0xc9c9c9];
  override flatArt = true;
  private sheet: Sheet; private frame = 0; private clock = 1;
  constructor(fx: Fx) {
    super(fx); this.height = 2.0;
    this.sheet = new Sheet(524, 740, 2.1, this.look); this.body.add(this.sheet.mesh); this.redraw();
  }
  private redraw() {
    const p = this.p, mood: Mood = p.hurt > 0.2 ? 'hurt' : p.wind > 0.3 || p.strike > 0.1 ? 'cry' : 'idle', sigh = Math.max(0, wave(this.t, 0.9)) ** 3;
    this.sheet.draw(c => sketch(c, ++this.frame % 5, mood, 0.4 + sigh + p.wind * -0.5, this.t * 0.45));
  }
  protected pose(t: number, dt: number) {
    if ((this.clock += dt) > 1 / 7) { this.clock = 0; this.redraw(); }
    this.body.rotation.z += wave(t, 0.9) * 0.025;
    this.body.scale.y *= 1 + wave(t, 0.9) * 0.015;
  }
  attack(tl: gsap.core.Timeline, c: AttackCtx) {
    const p = this.p, dir = Math.sign(this.local(c.target).x) || 1;
    tl.to(p, { wind: 1, squash: 0.2, duration: 0.18 }, 0).add(() => this.fx.sfx('sob'), 0.04)
      .to(p, { strike: 1, squash: -0.1, tilt: -dir * 0.16, duration: 0.08 }, 0.22)
      .add(() => { const a = this.at(0.72), v = c.target.clone().sub(a); for (let i = 0; i < 16; i++) { const at = a.clone(); this.fx.burst('tear', at.addScaledVector(v, i * 0.012), { n: 1, speed: 0.1, size: 0.3 + (i % 3) * 0.09, color: [0x8fc8ff], life: 0.42, gravity: 5 }); } this.throwTears(a, v); }, 0.24)
      .add(() => { this.fx.burst('tear', c.target, { n: 22, speed: 4, color: [0x8fc8ff, 0xffffff], size: 0.3, up: 2 }); this.fx.sfx('splash'); c.onHit(); }, 0.5)
      .to(p, { strike: 0, wind: 0, squash: 0, tilt: 0, duration: 0.3 }, 0.62);
  }
  private throwTears(a: import('three').Vector3, v: import('three').Vector3) {
    const tl = this.gs();
    for (let i = 0; i < 9; i++) tl.add(() => { const at = a.clone().addScaledVector(v, i / 8); at.y += Math.sin((i / 8) * Math.PI) * 0.7; this.fx.burst('tear', at, { n: 4, speed: 0.5, size: 0.42, color: [0x8fc8ff, 0xd5ecff], life: 0.3, gravity: 2 }); }, i * 0.028);
  }
  /** Dissolves into a puddle of himself. */
  override defeat() {
    const p = this.p;
    return this.gs().add(() => this.fx.sfx('sob')).to(p, { wind: 1, duration: 0.15 }).to(p, { squash: 1.85, duration: 0.6, ease: 'power2.in' })
      .add(() => { this.fx.burst('tear', this.at(0.1), { n: 34, speed: 3.2, color: [0x8fc8ff, 0xffffff], size: 0.34, up: 3 }); this.fx.sfx('splash'); }).to(p, { emerge: 0.001, duration: 0.15 });
  }
}
