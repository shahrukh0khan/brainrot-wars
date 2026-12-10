import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, DynamicDrawUsage, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NormalBlending, Object3D, Points, Quaternion, RingGeometry, Scene, ShaderMaterial, Vector3,
} from 'three';
import type { Fx, Glyph } from './actors/Actor.ts';

const GLYPHS: Glyph[] = ['dot', 'star', 'heart', 'skull', 'L', 'W', 'tear', 'note', 'flame', 'petal', 'square', 'smoke'];
/** Glyphs drawn as solid stickers rather than light. */
const SOLID = new Set<Glyph>(['heart', 'skull', 'L', 'W', 'tear', 'note', 'petal', 'square', 'smoke']);

function atlas() {
  const S = 128, el = document.createElement('canvas'); el.width = S * 4; el.height = S * 4; const c = el.getContext('2d')!;
  c.fillStyle = c.strokeStyle = '#fff'; c.lineJoin = c.lineCap = 'round'; c.textAlign = 'center'; c.textBaseline = 'middle';
  GLYPHS.forEach((g, i) => {
    c.save(); c.translate((i % 4) * S + S / 2, Math.floor(i / 4) * S + S / 2);
    const P = (d: string) => c.fill(new Path2D(d));
    if (g === 'dot' || g === 'smoke') { const r = c.createRadialGradient(0, 0, 0, 0, 0, 58); r.addColorStop(0, '#fff'); r.addColorStop(g === 'dot' ? 0.18 : 0.4, g === 'dot' ? 'rgba(255,255,255,.8)' : 'rgba(255,255,255,.5)'); r.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = r; c.fillRect(-60, -60, 120, 120); }
    if (g === 'star') { c.beginPath(); for (let k = 0; k < 8; k++) { const a = (k / 8) * 6.2832, r = k % 2 ? 11 : 56; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill(); }
    if (g === 'heart') P('M0 46 C-70 0 -46 -50 -18 -42 Q0 -36 0 -18 Q0 -36 18 -42 C46 -50 70 0 0 46Z');
    if (g === 'skull') { P('M0 -48 C-50 -48 -54 10 -30 22 L-28 44 L28 44 L30 22 C54 10 50 -48 0 -48Z'); c.globalCompositeOperation = 'destination-out'; c.beginPath(); c.arc(-18, -6, 12, 0, 7); c.arc(18, -6, 12, 0, 7); c.fill(); P('M0 8 L-7 22 L7 22Z'); c.fillRect(-14, 30, 5, 16); c.fillRect(-2, 30, 5, 16); c.fillRect(10, 30, 5, 16); }
    if (g === 'L' || g === 'W') { c.font = '110px Anton, Impact, sans-serif'; c.fillText(g, 0, 6); }
    if (g === 'tear') P('M0 -50 C12 -20 34 0 34 18 A34 34 0 0 1 -34 18 C-34 0 -12 -20 0 -50Z');
    if (g === 'note') { P('M-12 -46 L40 -54 L40 -36 L-12 -28Z'); c.fillRect(-14, -44, 9, 76); c.fillRect(32, -50, 9, 70); c.beginPath(); c.ellipse(-22, 32, 18, 14, -0.3, 0, 7); c.ellipse(24, 22, 18, 14, -0.3, 0, 7); c.fill(); }
    if (g === 'flame') { const r = c.createLinearGradient(0, 50, 0, -55); r.addColorStop(0, '#fff'); r.addColorStop(1, 'rgba(255,255,255,.15)'); c.fillStyle = r; P('M0 -56 C10 -24 42 -8 36 24 C32 48 -32 48 -36 22 C-38 0 -14 -6 -16 -28 C-4 -22 0 -36 0 -56Z'); }
    if (g === 'petal') P('M0 -44 C34 -24 30 24 0 44 C-30 24 -34 -24 0 -44Z');
    if (g === 'square') c.fillRect(-40, -40, 80, 80);
    c.restore();
  });
  return new CanvasTexture(el);
}

const N = 700;
class Pool {
  pos = new Float32Array(N * 3); vel = new Float32Array(N * 3); col = new Float32Array(N * 4); dat = new Float32Array(N * 3); // size, glyph, rotation
  life = new Float32Array(N); max = new Float32Array(N); grav = new Float32Array(N); size = new Float32Array(N); spin = new Float32Array(N);
  head = 0; points: Points; geo = new BufferGeometry();
  constructor(scene: Scene, tex: CanvasTexture, additive: boolean, scale: { value: number }) {
    for (const [n, a, k] of [['position', this.pos, 3], ['aCol', this.col, 4], ['aDat', this.dat, 3]] as const) this.geo.setAttribute(n, new BufferAttribute(a, k).setUsage(DynamicDrawUsage));
    this.points = new Points(this.geo, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? AdditiveBlending : NormalBlending, uniforms: { uMap: { value: tex }, uS: scale },
      vertexShader: 'attribute vec4 aCol;attribute vec3 aDat;varying vec4 vC;varying vec2 vD;uniform float uS;void main(){vC=aCol;vD=aDat.yz;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=aDat.x*uS/-m.z;}',
      fragmentShader: `uniform sampler2D uMap;varying vec4 vC;varying vec2 vD;void main(){vec2 p=gl_PointCoord-.5;float c=cos(vD.y),s=sin(vD.y);p=mat2(c,-s,s,c)*p;if(max(abs(p.x),abs(p.y))>.49)discard;p+=.5;
        vec2 g=vec2(mod(vD.x,4.),floor(vD.x/4.));vec2 uv=(g+p)/4.;uv.y=1.-uv.y;vec4 t=texture2D(uMap,uv);gl_FragColor=vec4(vC.rgb*${additive ? '1.7' : '1.'},t.a*vC.a);if(gl_FragColor.a<.02)discard;}`,
    }));
    this.points.frustumCulled = false; scene.add(this.points);
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, c: Color, size: number, glyph: number, life: number, grav: number) {
    const i = this.head; this.head = (i + 1) % N;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.col.set([c.r, c.g, c.b, 1], i * 4);
    this.size[i] = size; this.dat.set([size, glyph, (Math.random() - 0.5) * (glyph === 4 || glyph === 5 ? 0.6 : glyph === 6 ? 0.2 : 6)], i * 3);
    this.life[i] = this.max[i] = life; this.grav[i] = grav; this.spin[i] = (Math.random() - 0.5) * 5;
  }
  step(dt: number) {
    const drag = Math.exp(-2.2 * dt);
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) { this.dat[i * 3] = 0; continue; }
      this.life[i] -= dt; const k = Math.max(0, this.life[i] / this.max[i]), j = i * 3;
      this.vel[j] *= drag; this.vel[j + 2] *= drag; this.vel[j + 1] = this.vel[j + 1] * drag - this.grav[i] * dt;
      for (let a = 0; a < 3; a++) this.pos[j + a] += this.vel[j + a] * dt;
      if (this.pos[j + 1] < 0.03 && this.grav[i] > 3) { this.pos[j + 1] = 0.03; this.vel[j + 1] *= -0.35; }
      this.dat[j] = this.size[i] * Math.min(1, k * 2.2); this.dat[j + 2] += this.spin[i] * dt; this.col[i * 4 + 3] = Math.min(1, k * 1.6);
    }
    for (const n of ['position', 'aCol', 'aDat']) this.geo.attributes[n].needsUpdate = true;
  }
}

const M = 320;
export class FxSystem implements Fx {
  private glow: Pool; private solid: Pool; private boxes: InstancedMesh;
  private box = Array.from({ length: M }, () => ({ p: new Vector3(), v: new Vector3(), q: new Quaternion(), w: new Vector3(), s: 0, life: 0 })); private bi = 0;
  private rings: { m: Mesh; t: number; d: number; s: number }[] = []; private ghosts: { o: Object3D; m: MeshBasicMaterial; t: number; d: number }[] = [];
  scale = { value: 600 };
  density = 1;
  onSfx: (n: string, v?: number) => void = () => {};
  constructor(private scene: Scene) {
    const t = atlas(); this.glow = new Pool(scene, t, true, this.scale); this.solid = new Pool(scene, t, false, this.scale);
    this.boxes = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.7 }), M);
    this.boxes.instanceMatrix.setUsage(DynamicDrawUsage); this.boxes.castShadow = true; this.boxes.frustumCulled = false;
    const z = new Matrix4().makeScale(0, 0, 0), c = new Color(1, 1, 1); for (let i = 0; i < M; i++) { this.boxes.setMatrixAt(i, z); this.boxes.setColorAt(i, c); }
    scene.add(this.boxes);
  }
  sfx(n: string, v?: number) { this.onSfx(n, v); }
  burst(kind: Glyph, at: Vector3, o: Parameters<Fx['burst']>[2] = {}) {
    const pool = SOLID.has(kind) ? this.solid : this.glow, g = GLYPHS.indexOf(kind), c = new Color(), sp = o.speed ?? 3;
    for (let i = 0, n = Math.ceil((o.n ?? 12) * this.density); i < n; i++) {
      const a = Math.random() * 6.2832, e = Math.acos(2 * Math.random() - 1), v = sp * (0.4 + Math.random() * 0.8), w = o.spread ?? 0.08;
      c.set(o.color ? o.color[(Math.random() * o.color.length) | 0] : 0xffffff);
      pool.add(at.x + (Math.random() - 0.5) * w * 2, at.y + (Math.random() - 0.5) * w * 2, at.z + (Math.random() - 0.5) * w * 2, Math.sin(e) * Math.cos(a) * v, Math.cos(e) * v + (o.up ?? 0), Math.sin(e) * Math.sin(a) * v, c, (o.size ?? 0.35) * (0.6 + Math.random() * 0.7), g, (o.life ?? 0.65) * (0.7 + Math.random() * 0.6), o.gravity ?? (kind === 'smoke' || kind === 'flame' ? -1.5 : kind === 'star' || kind === 'dot' ? 2 : 6));
    }
  }
  chunks(at: Vector3, colors: number[], n = 30, speed = 3) {
    const c = new Color();
    for (let i = 0; i < n * this.density; i++) {
      const k = this.bi, b = this.box[k]; this.bi = (k + 1) % M;
      b.p.copy(at).add(new Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 0.6)); b.v.set((Math.random() - 0.5) * speed * 2, Math.random() * speed * 1.4, (Math.random() - 0.5) * speed * 2);
      b.w.set(Math.random() * 9, Math.random() * 9, Math.random() * 9); b.s = 0.04 + Math.random() * 0.09; b.life = 0.8 + Math.random() * 0.7;
      this.boxes.setColorAt(k, c.set(colors[(Math.random() * colors.length) | 0]));
    }
    this.boxes.instanceColor!.needsUpdate = true;
  }
  ring(at: Vector3, color: number, size = 1, dur = 0.4, vertical = false) {
    const m = new Mesh(new RingGeometry(0.82, 1, 48), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(1.6), transparent: true, blending: AdditiveBlending, side: DoubleSide, depthWrite: false }));
    m.position.copy(at); if (!vertical) m.rotation.x = -Math.PI / 2; m.scale.setScalar(0.01); this.scene.add(m); this.rings.push({ m, t: 0, d: dur, s: size });
  }
  ghost(of: Object3D, color: number, life = 0.35) {
    const m = new MeshBasicMaterial({ color, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false });
    of.updateWorldMatrix(true, true); const o = of.clone(true); o.traverse(x => { const k = x as Mesh; if (k.isMesh) { k.material = m; k.castShadow = k.receiveShadow = false; } });
    of.matrixWorld.decompose(o.position, o.quaternion, o.scale); this.scene.add(o); this.ghosts.push({ o, m, t: 0, d: life });
  }
  update(dt: number) {
    this.glow.step(dt); this.solid.step(dt);
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3(); let dirty = false;
    this.box.forEach((b, i) => {
      if (b.life <= -1) return; dirty = true; b.life -= dt; b.v.y -= 11 * dt; b.p.addScaledVector(b.v, dt);
      if (b.p.y < b.s / 2) { b.p.y = b.s / 2; b.v.y *= -0.4; b.v.x *= 0.7; b.v.z *= 0.7; b.w.multiplyScalar(0.6); }
      b.q.multiply(q.set(b.w.x * dt * 0.5, b.w.y * dt * 0.5, b.w.z * dt * 0.5, 1)).normalize();
      const k = b.life <= 0 ? 0 : b.s * Math.min(1, b.life * 4); if (b.life <= 0) b.life = -1; this.boxes.setMatrixAt(i, m.compose(b.p, b.q, s.setScalar(k)));
    });
    if (dirty) this.boxes.instanceMatrix.needsUpdate = true;
    this.rings = this.rings.filter(r => { r.t += dt; const k = r.t / r.d; if (k >= 1) { r.m.removeFromParent(); r.m.geometry.dispose(); (r.m.material as MeshBasicMaterial).dispose(); return false; } r.m.scale.setScalar(r.s * (1 - (1 - k) ** 3)); (r.m.material as MeshBasicMaterial).opacity = (1 - k) * 0.9; return true; });
    this.ghosts = this.ghosts.filter(g => { g.t += dt; if (g.t >= g.d) { g.o.removeFromParent(); g.m.dispose(); return false; } g.m.opacity = 0.45 * (1 - g.t / g.d); return true; });
  }
}
