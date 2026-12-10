import { CanvasTexture, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { dress, type Look } from '../materials.ts';

/** A lit-from-nowhere cutout plane with its own canvas. Casts a real shadow, so 2D art still stands in the 3D world. */
export class Sheet {
  mesh: Mesh; ctx: CanvasRenderingContext2D; tex: CanvasTexture;
  constructor(public w: number, public h: number, worldH: number, look: Look) {
    const el = document.createElement('canvas'); el.width = w; el.height = h;
    this.ctx = el.getContext('2d')!; this.ctx.lineCap = this.ctx.lineJoin = 'round';
    this.tex = new CanvasTexture(el); this.tex.colorSpace = SRGBColorSpace; this.tex.anisotropy = 4;
    const geo = new PlaneGeometry((worldH * w) / h, worldH); geo.translate(0, worldH / 2, 0);
    this.mesh = new Mesh(geo, dress(new MeshBasicMaterial({ map: this.tex, color: 0xe0e0e0, alphaTest: 0.5, side: DoubleSide }), look, { flat: true }));
    this.mesh.castShadow = true;
  }
  draw(f: (c: CanvasRenderingContext2D) => void) { const c = this.ctx; c.clearRect(0, 0, this.w, this.h); c.save(); f(c); c.restore(); this.tex.needsUpdate = true; return this; }
}
/** White die-cut border: redraws the art's silhouette around itself. */
export function sticker(c: CanvasRenderingContext2D, px: number, color = '#fff') {
  const { width: w, height: h } = c.canvas, copy = document.createElement('canvas'); copy.width = w; copy.height = h;
  const k = copy.getContext('2d')!;
  for (let a = 0; a < 20; a++) k.drawImage(c.canvas, Math.cos((a / 20) * 6.2832) * px, Math.sin((a / 20) * 6.2832) * px);
  k.globalCompositeOperation = 'source-in'; k.fillStyle = color; k.fillRect(0, 0, w, h);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-over'; c.drawImage(copy, 0, 0); c.restore();
}
