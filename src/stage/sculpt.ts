import { BufferAttribute, BufferGeometry, Color, Euler, Matrix3, Matrix4 } from 'three';

/**
 * A tiny digital-clay tool: blend primitives in a distance field, then extract one
 * smooth, vertex-coloured mesh with surface nets. Every 3D character is made here at load time.
 */
export type V3 = [number, number, number];
export interface Prim {
  s: 'ball' | 'box' | 'cap';
  p: V3;
  /** ball/box: half sizes. cap: [start radius, end radius]. */
  r: number | V3 | [number, number];
  /** Capsule end point. */
  q?: V3;
  rot?: V3;
  c?: number;
  /** Blend radius. */
  k?: number;
  round?: number;
  op?: 'add' | 'cut' | 'paint';
  /** Also add the mirror image across x. */
  m?: boolean;
  soft?: number;
}
interface Baked { prim: Prim; mat: Float32Array | null; col: Color; p: V3; q: V3; r: V3; k: number; reach: number }

function bake(list: Prim[]): Baked[] {
  const out: Baked[] = [];
  for (const prim of list) for (const sx of prim.m ? [1, -1] : [1]) {
    const r = typeof prim.r === 'number' ? [prim.r, prim.r, prim.r] : [prim.r[0], prim.r[1], prim.r[2] ?? 0];
    const rot = prim.rot ? new Matrix3().setFromMatrix4(new Matrix4().makeRotationFromEuler(new Euler(prim.rot[0], prim.rot[1] * sx, prim.rot[2] * sx))) : null;
    const q = prim.q ?? prim.p;
    out.push({
      prim, r: r as V3, k: prim.k ?? 0.06, col: new Color(prim.c ?? 0xffffff),
      p: [prim.p[0] * sx, prim.p[1], prim.p[2]], q: [q[0] * sx, q[1], q[2]],
      mat: rot ? new Float32Array(rot.elements) : null, reach: Math.max(...r) * (prim.s === 'box' ? 1.75 : 1),
    });
  }
  return out;
}

function dist(b: Baked, x: number, y: number, z: number): number {
  let dx = x - b.p[0], dy = y - b.p[1], dz = z - b.p[2];
  const { s } = b.prim;
  if (s === 'cap') {
    const ax = b.q[0] - b.p[0], ay = b.q[1] - b.p[1], az = b.q[2] - b.p[2];
    const t = Math.min(1, Math.max(0, (dx * ax + dy * ay + dz * az) / (ax * ax + ay * ay + az * az)));
    dx -= ax * t; dy -= ay * t; dz -= az * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (b.r[0] + (b.r[1] - b.r[0]) * t);
  }
  if (b.mat) { // multiply by the transpose, i.e. the inverse rotation
    const m = b.mat, a = dx, c = dy, e = dz;
    dx = m[0] * a + m[1] * c + m[2] * e; dy = m[3] * a + m[4] * c + m[5] * e; dz = m[6] * a + m[7] * c + m[8] * e;
  }
  if (s === 'ball') {
    const [rx, ry, rz] = b.r;
    const k0 = Math.hypot(dx / rx, dy / ry, dz / rz);
    if (k0 < 1e-6) return -Math.min(rx, ry, rz);
    return (k0 * (k0 - 1)) / Math.hypot(dx / (rx * rx), dy / (ry * ry), dz / (rz * rz));
  }
  const rd = b.prim.round ?? 0.03;
  const qx = Math.abs(dx) - b.r[0] + rd, qy = Math.abs(dy) - b.r[1] + rd, qz = Math.abs(dz) - b.r[2] + rd;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - rd;
}

export function sculpt(prims: Prim[], cell = 0.03, lumps = 0): BufferGeometry {
  const all = bake(prims), solid = all.filter(b => b.prim.op !== 'paint'), adds = solid.filter(b => b.prim.op !== 'cut'), paints = all.filter(b => b.prim.op === 'paint');
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const b of adds) for (let i = 0; i < 3; i++) {
    lo[i] = Math.min(lo[i], b.p[i] - b.reach, b.q[i] - b.reach); hi[i] = Math.max(hi[i], b.p[i] + b.reach, b.q[i] + b.reach);
  }
  for (let i = 0; i < 3; i++) { lo[i] -= cell * 2; hi[i] += cell * 2; }
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / cell) + 1), [nx, ny, nz] = n;
  const field = (x: number, y: number, z: number) => {
    let d = 1e9;
    for (const b of solid) {
      const e = dist(b, x, y, z), k = b.k;
      if (b.prim.op === 'cut') { const h = Math.max(k - Math.abs(-e - d), 0) / k; d = Math.max(d, -e) + h * h * k * 0.25; }
      else { const h = Math.max(k - Math.abs(e - d), 0) / k; d = Math.min(d, e) - h * h * k * 0.25; }
    }
    if (lumps) d += (Math.sin(x * 23 + y * 7) * Math.sin(y * 19 + z * 11) * Math.sin(z * 21 + x * 5)) * lumps;
    return d;
  };
  const f = new Float32Array(nx * ny * nz), at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[at(i, j, k)] = field(lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);

  const idx = new Int32Array(f.length).fill(-1), pos: number[] = [], tri: number[] = [];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) { v[c] = f[at(i + C[c][0], j + C[c][1], k + C[c][2])]; if (v[c] < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) {
      const t = v[a] / (v[a] - v[b]);
      x += C[a][0] + (C[b][0] - C[a][0]) * t; y += C[a][1] + (C[b][1] - C[a][1]) * t; z += C[a][2] + (C[b][2] - C[a][2]) * t; m++;
    }
    idx[at(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + x / m) * cell, lo[1] + (j + y / m) * cell, lo[2] + (k + z / m) * cell);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) tri.push(a, c, b, a, d, c); else tri.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = f[at(i, j, k)] < 0;
    if (s !== f[at(i + 1, j, k)] < 0) quad(idx[at(i, j - 1, k - 1)], idx[at(i, j, k - 1)], idx[at(i, j, k)], idx[at(i, j - 1, k)], !s);
    if (s !== f[at(i, j + 1, k)] < 0) quad(idx[at(i - 1, j, k - 1)], idx[at(i - 1, j, k)], idx[at(i, j, k)], idx[at(i, j, k - 1)], !s);
    if (s !== f[at(i, j, k + 1)] < 0) quad(idx[at(i - 1, j - 1, k)], idx[at(i, j - 1, k)], idx[at(i, j, k)], idx[at(i - 1, j, k)], !s);
  }

  const count = pos.length / 3, nor = new Float32Array(count * 3), col = new Float32Array(count * 3), e = cell * 0.6, c = new Color();
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const gx = field(x + e, y, z) - field(x - e, y, z), gy = field(x, y + e, z) - field(x, y - e, z), gz = field(x, y, z + e) - field(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    nor.set([gx / l, gy / l, gz / l], i * 3);
    let w = 0; c.setRGB(0, 0, 0);
    for (const b of adds) { const q = Math.exp(-Math.max(dist(b, x, y, z), -0.02) * 110); w += q; c.r += b.col.r * q; c.g += b.col.g * q; c.b += b.col.b * q; }
    c.multiplyScalar(1 / Math.max(w, 1e-9));
    for (const b of paints) { const s = b.prim.soft ?? 0.02; const t = Math.min(1, Math.max(0, 0.5 - dist(b, x, y, z) / s)); if (t > 0) c.lerp(b.col, t); }
    col.set([c.r, c.g, c.b], i * 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.setIndex(tri);
  g.computeBoundingSphere();
  return g;
}
