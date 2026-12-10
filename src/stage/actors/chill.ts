import type gsap from 'gsap';
import { AdditiveBlending, DoubleSide, Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import type { FusionId } from '../../engine/types.ts';
import { Actor, wave, type AttackCtx, type Fx } from './Actor.ts';
import { Sheet, sticker } from './flat.ts';

/** An original flat-vector capybara. Hands in hoodie pocket, leaf in mouth, zero stakes. */
const INK = '#2b1a14', FUR = '#a86b3c', FUR2 = '#8c5530', MUZ = '#c98f5c', HOOD = '#f2b632', HOOD2 = '#d6952012', SHORT = '#3d5a80';
type C = CanvasRenderingContext2D;
const blob = (c: C, d: string, fill: string, w = 10) => { const p = new Path2D(d); c.fillStyle = fill; c.fill(p); if (w) { c.lineWidth = w; c.strokeStyle = INK; c.stroke(p); } };

function bodyArt(c: C) {
  c.lineJoin = c.lineCap = 'round';
  blob(c, 'M176 560 L168 668 L236 668 L244 570Z', FUR2); blob(c, 'M268 570 L276 668 L344 668 L336 560Z', FUR2);
  blob(c, 'M140 700 Q138 664 190 662 L238 662 Q246 700 238 706 L150 706Z', '#f4efe6'); blob(c, 'M274 706 Q266 662 274 662 L322 662 Q374 664 372 700 L362 706Z', '#f4efe6');
  for (const x of [186, 324]) blob(c, `M${x - 26} 676 L${x + 26} 676 L${x + 26} 690 L${x - 26} 690Z`, '#e4572e', 6);
  blob(c, 'M160 500 L152 600 L250 604 L256 560 L262 604 L360 600 L352 500Z', SHORT);
  blob(c, 'M170 282 Q104 320 110 440 Q110 520 134 540 Q256 566 378 540 Q402 520 402 440 Q408 320 342 282 Q256 250 170 282Z', HOOD);
  c.fillStyle = HOOD2; c.fill(new Path2D('M330 300 Q402 320 396 440 Q398 520 378 538 Q340 548 320 548 Q372 430 330 300Z'));
  c.save(); c.globalAlpha = 0.16; c.fillStyle = INK; c.fill(new Path2D('M322 292 Q400 322 396 440 Q398 518 376 536 Q344 546 312 548 Q364 430 322 292Z')); c.restore();
  // arms vanish into the front pocket
  blob(c, 'M184 436 Q256 424 328 436 L352 518 Q256 536 160 518Z', '#e3a21f');
  blob(c, 'M132 330 Q92 420 122 486 Q150 510 196 486 L186 448 Q160 440 168 370', HOOD); blob(c, 'M380 330 Q420 420 390 486 Q362 510 316 486 L326 448 Q352 440 344 370', HOOD);
  c.lineWidth = 7; c.strokeStyle = INK; c.stroke(new Path2D('M228 300 L222 372 M284 300 L290 366'));
  sticker(c, 8);
}
function headArt(c: C, zen: boolean, side: number) {
  c.lineJoin = c.lineCap = 'round';
  blob(c, 'M112 78 Q96 28 138 30 Q168 40 162 88Z', FUR2); blob(c, 'M300 78 Q318 28 276 30 Q246 40 252 88Z', FUR2);
  blob(c, 'M206 54 Q300 52 326 130 Q352 240 300 296 Q206 336 112 296 Q60 240 86 130 Q112 52 206 54Z', FUR);
  c.save(); c.globalAlpha = 0.15; c.fillStyle = INK; c.fill(new Path2D('M262 62 Q318 80 328 140 Q350 240 298 294 Q270 308 240 312 Q312 200 262 62Z')); c.restore();
  // long blunt capybara muzzle, shifted to face the fight
  c.save(); c.translate(side * 16, 0);
  blob(c, 'M206 158 Q276 156 290 214 Q298 286 256 300 Q206 314 156 300 Q114 286 122 214 Q136 156 206 158Z', MUZ);
  blob(c, 'M184 186 Q190 176 198 188 Q196 200 186 198Z', INK, 3); blob(c, 'M228 186 Q222 176 214 188 Q216 200 226 198Z', INK, 3);
  c.lineWidth = 8; c.strokeStyle = INK; c.stroke(new Path2D(zen ? 'M206 204 L206 246 M166 244 Q186 264 206 246 Q226 264 246 244' : 'M206 204 L206 248 M172 254 Q206 252 232 250 Q246 246 252 236'));
  if (!zen) { blob(c, 'M246 246 L300 232 L303 238 L250 254Z', '#4f7a2f', 4); blob(c, 'M296 236 Q318 204 352 212 Q344 246 298 240Z', '#86c232', 6); }
  c.restore();
  c.lineWidth = 9;
  for (const x of [128, 284]) {
    if (zen) c.stroke(new Path2D(`M${x - 24} 140 Q${x} 164 ${x + 24} 140`));
    else { blob(c, `M${x - 26} 140 Q${x} 134 ${x + 26} 140 Q${x + 20} 168 ${x} 168 Q${x - 20} 168 ${x - 26} 140Z`, '#fff', 7); c.fillStyle = INK; c.beginPath(); c.arc(x + side * 8, 152, 9, 0, 7); c.fill(); c.lineWidth = 11; c.stroke(new Path2D(`M${x - 30} 139 L${x + 30} 139`)); c.lineWidth = 6; c.stroke(new Path2D(`M${x - 22} 116 Q${x} 110 ${x + 22} 118`)); }
  }
  if (zen) { blob(c, 'M162 34 Q160 -26 206 -24 Q254 -26 250 34 Q206 62 162 34Z', '#ffb11f'); blob(c, 'M206 -22 Q216 -46 242 -38 Q232 -18 206 -22Z', '#6aa52b', 6); c.fillStyle = '#ffd778'; c.beginPath(); c.ellipse(188, 2, 12, 8, -0.5, 0, 7); c.fill(); }
  sticker(c, 8);
}
function lotusArt(c: C) {
  c.lineJoin = c.lineCap = 'round';
  blob(c, 'M170 150 Q104 190 112 300 Q116 360 140 380 Q256 400 372 380 Q396 360 400 300 Q408 190 342 150 Q256 120 170 150Z', HOOD);
  c.save(); c.globalAlpha = 0.16; c.fillStyle = INK; c.fill(new Path2D('M322 158 Q400 190 396 300 Q392 366 372 378 L300 388 Q372 280 322 158Z')); c.restore();
  blob(c, 'M60 440 Q50 372 140 364 Q256 350 372 364 Q462 372 452 440 Q440 486 256 480 Q72 486 60 440Z', SHORT);
  blob(c, 'M110 450 Q120 410 200 428 Q262 440 250 470 Q180 490 120 476Z', FUR2); blob(c, 'M402 450 Q392 410 312 428 Q250 440 262 470 Q332 490 392 476Z', FUR2);
  blob(c, 'M132 200 Q70 280 74 370 Q80 400 112 398 Q136 392 134 368 Q146 290 168 250', HOOD); blob(c, 'M380 200 Q442 280 438 370 Q432 400 400 398 Q376 392 378 368 Q366 290 344 250', HOOD);
  blob(c, 'M76 384 Q70 414 98 418 Q124 416 122 390Z', FUR); blob(c, 'M436 384 Q442 414 414 418 Q388 416 390 390Z', FUR);
  sticker(c, 8);
}

export class Chill extends Actor {
  id = 'chill' as const;
  palette = [0xf2b632, 0xa86b3c, 0x3d5a80, 0xffffff];
  override flatArt = true;
  private stand: Sheet; private lotus: Sheet; private head: Sheet; private zenHead: Sheet; private halo: Mesh; private halo2: Mesh; private petal = 0;
  constructor(fx: Fx) {
    super(fx); this.height = 2.0;
    this.stand = new Sheet(512, 720, 1.95, this.look).draw(bodyArt);
    this.lotus = new Sheet(512, 500, 1.35, this.look).draw(lotusArt);
    const H = (zen: boolean) => new Sheet(440, 390, 1.02, this.look).draw(c => { c.translate(14, 56); headArt(c, zen, 1); });
    this.head = H(false); this.zenHead = H(true);
    const ring = (a: number, b: number, col: number) => { const m = new Mesh(new RingGeometry(a, b, 48), new MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85, blending: AdditiveBlending, side: DoubleSide, depthWrite: false })); m.position.set(0, 1.55, -0.08); return m; };
    this.halo = ring(0.68, 0.76, 0xffc45c); this.halo2 = ring(0.84, 0.865, 0xff9a5c);
    this.body.add(this.stand.mesh, this.lotus.mesh, this.head.mesh, this.zenHead.mesh, this.halo, this.halo2);
    this.onFusion(null);
  }
  protected override onFusion(f: FusionId | null) { for (const m of [this.lotus.mesh, this.zenHead.mesh, this.halo, this.halo2]) m.visible = !!f; this.stand.mesh.visible = this.head.mesh.visible = !f; this.height = f ? 2.45 : 2.0; }
  protected pose(t: number, dt: number) {
    const p = this.p, shrug = Math.max(p.wind, Math.max(0, wave(t, 0.7)) ** 12), z = this.fusion;
    this.head.mesh.position.set(wave(t, 0.8) * 0.02, 1.08 - shrug * 0.07 + wave(t, 1.6) * 0.012, 0.05);
    this.head.mesh.rotation.z = wave(t, 0.8) * 0.05 - p.strike * 0.16 + p.hurt * 0.3;
    this.stand.mesh.scale.set(1 + wave(t, 1.6) * 0.006, 1 + wave(t, 1.6) * 0.01 + shrug * 0.03, 1);
    this.body.rotation.z += wave(t, 0.8, 0.5) * 0.018;
    if (z) {
      this.body.position.y += 0.42 + wave(t, 1.1) * 0.09;
      this.zenHead.mesh.position.set(0, 0.82 + wave(t, 1.1, 0.4) * 0.02, 0.05); this.halo.position.y = this.halo2.position.y = 1.3;
      this.halo.scale.setScalar(1 + wave(t, 1.1) * 0.04); this.halo2.scale.setScalar(1 + wave(t, 1.1, 1) * 0.06);
      if ((this.petal += dt) > 0.5) { this.petal = 0; this.fx.burst('petal', this.at(0.9), { n: 1, speed: 0.6, color: [0xffb0a0, 0xffd89a], size: 0.22, life: 2.2, gravity: 0.5, spread: 0.9 }); }
    }
  }
  /** One dismissive gesture. The shockwave is also not trying very hard. */
  attack(tl: gsap.core.Timeline, c: AttackCtx) {
    const p = this.p;
    tl.to(p, { wind: 1, duration: 0.22, ease: 'sine.out' }, 0).to(p, { wind: 0, strike: 1, duration: 0.12 }, 0.28)
      .add(() => { this.fx.sfx('meh'); const a = this.at(0.35); for (let i = 1; i <= 3; i++) this.fx.ring(a.clone().lerp(c.target, i / 3), 0xffd07a, 0.35 + i * 0.12, 0.45); }, 0.3)
      .add(() => { this.fx.burst('smoke', c.target, { n: 7, speed: 1.6, color: [0xffe0b0], size: 0.45 }); this.fx.sfx('pat'); c.onHit(); }, 0.5)
      .to(p, { strike: 0, duration: 0.4, ease: 'sine.inOut' }, 0.6);
  }
  /** Was leaving anyway. */
  override defeat() {
    const p = this.p;
    return this.gs().to(p, { wind: 1, duration: 0.2 }).to(p, { wind: 0, duration: 0.15 }).add(() => this.fx.sfx('meh'))
      .to(p, { lift: 3.2, tilt: 0.35, duration: 0.85, ease: 'sine.in' }).to(this.look.uDissolve, { value: 1.1, duration: 0.5 }, '-=.5');
  }
}
