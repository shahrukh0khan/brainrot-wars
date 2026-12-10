import { AmbientLight, DirectionalLight, PerspectiveCamera, PointLight, Scene, type WebGLRenderer } from 'three';
import { CARDS, FACTION_NAMES, FUSIONS, fusionDef } from '../engine/cards.ts';
import type { CardId, Faction, FusionId, Rarity } from '../engine/types.ts';
import { createActor } from './actors/index.ts';
import type { Fx } from './actors/Actor.ts';

/** One painter makes every card: the DOM hand, the 3D card and the MemeDex all share these canvases. */
export const CW = 500, CH = 700;
type C = CanvasRenderingContext2D;
export const FRAME: Record<Rarity, string[]> = {
  common: ['#e8ecf2', '#8b94a3', '#4d5563'], rare: ['#b8f4ff', '#2aa7e0', '#135a9c'], epic: ['#f0b8ff', '#9a3dff', '#45109c'],
  legendary: ['#fff3b0', '#f2ac1e', '#9c5206'], mythic: ['#ff5cc8', '#c6ff3c', '#2fe0ff'],
};
export const FACTION_COLOR: Record<Faction, string> = { og: '#7bdc5a', brainrot: '#ff4fb4', aura: '#b07bff' };
const KIND_BG: Record<string, [string, string]> = { og: ['#9fe3ff', '#3f8f3a'], brainrot: ['#ff5fb8', '#31106b'], aura: ['#7a2fe0', '#100a24'], ratio: ['#ff7a3c', '#8c0f2e'], cook: ['#ffcf3c', '#b5290c'], skill: ['#4a6bff', '#12123c'], phonk: ['#6a1fd0', '#0b0616'], eurodance: ['#2fe0ff', '#e02f9c'], lofi: ['#ffb36b', '#4a2a5c'] };

const art = new Map<string, HTMLCanvasElement>(), faces = new Map<string, HTMLCanvasElement>(), urls = new Map<string, string>();
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** Silhouette with two clipped corners; also exported as a CSS clip-path. */
const CUT = 46;
export const CLIP = `polygon(0 0,${100 - (CUT / CW) * 100}% 0,100% ${(CUT / CH) * 100}%,100% 100%,${(CUT / CW) * 100}% 100%,0 ${100 - (CUT / CH) * 100}%)`;
const outline = (c: C, i: number) => { const k = CUT - i * 0.4; c.beginPath(); c.moveTo(i, i); c.lineTo(CW - k - i, i); c.lineTo(CW - i, k + i); c.lineTo(CW - i, CH - i); c.lineTo(k + i, CH - i); c.lineTo(i, CH - k - i); c.closePath(); };

export async function renderPortraits(r: WebGLRenderer, onStep: (done: number, of: number) => void) {
  const fx: Fx = { burst() {}, chunks() {}, ring() {}, sfx() {}, ghost() {} };
  const s = new Scene(), cam = new PerspectiveCamera(24, 1, 0.1, 50), key = new DirectionalLight(0xfff0dd, 3.4), rim = new PointLight(0xb07bff, 60, 12);
  key.position.set(3, 4, 5); rim.position.set(-2.4, 2.6, -2); s.add(key, rim, new AmbientLight(0xaaa4ff, 1.1));
  const jobs: [CardId, FusionId | null][] = [...(Object.values(CARDS).filter(c => c.kind === 'character').map(c => [c.id, null] as [CardId, null])), ...FUSIONS.map(f => [f.card, f.id] as [CardId, FusionId])];
  // framing: [height to look at, distance, pose time, turn]
  const POSE: Record<string, [number, number, number, number]> = { doge: [1.38, 4.9, 3.7, 0.2], sigma: [1.72, 3.5, 1.2, 0.12], troll: [1.16, 4.2, 1.2, 0], sonion: [1.12, 4.7, 1, 0.2], sixseven: [1.0, 4.9, 0.26, 0.12], cat: [1.15, 4.9, 2.1, 0.25], chill: [1.2, 4.6, 1, 0], npc: [1.35, 4.5, 0.6, 0.3], 'ultra-sigma': [2.0, 4.6, 1.2, 0.12], 'infinite-groove': [1.35, 5.6, 2.1, 0.2], 'enlightened-chill': [1.5, 5.6, 1, 0] };
  const old = r.getPixelRatio(), size = { w: r.domElement.width / old, h: r.domElement.height / old };
  for (let i = 0; i < jobs.length; i++) {
    const [id, f] = jobs[i], a = createActor(id as 'doge', fx), k = f ?? id, [y, z, t, ry] = POSE[k];
    if (f) a.setFusion(f); a.energy = 0; a.t = t; a.root.rotation.y = ry; s.add(a.root);
    if (id === 'doge') a.p.wind = 1; a.update(0); a.update(0);
    cam.position.set(0, y + 0.15, z); cam.lookAt(0, y, 0); r.setPixelRatio(1); r.setSize(460, 460, false); /* a resize may land between two portraits */ r.setClearColor(0, 0); r.render(s, cam);
    const c = canvas(460, 460); c.getContext('2d')!.drawImage(r.domElement, 0, 0); art.set(k, c); a.dispose();
    onStep(i + 1, jobs.length); await new Promise(ok => setTimeout(ok));
  }
  r.setPixelRatio(old); r.setSize(size.w, size.h, false);
}

// ---------- vector art for non-character cards ----------
const P = (c: C, d: string, fill: string | null, stroke = '#14102b', w = 9) => { const p = new Path2D(d); if (fill) { c.fillStyle = fill; c.fill(p); } if (w) { c.lineWidth = w; c.strokeStyle = stroke; c.stroke(p); } };
const ART: Record<string, (c: C) => void> = {
  ratio(c) { // a tiny reply absolutely buried by its counter
    const heart = (x: number, y: number, s: number, col: string) => { c.save(); c.translate(x, y); c.scale(s, s); P(c, 'M0 34 C-60 -6 -38 -46 -14 -36 Q0 -30 0 -14 Q0 -30 14 -36 C38 -46 60 -6 0 34Z', col, '#14102b', 9 / s); c.restore(); };
    for (const [x, y, s] of [[70, 290, 0.8], [350, 270, 1], [390, 110, 0.7], [60, 120, 0.9], [300, 60, 0.6]]) heart(x, y, s, '#ff3c5f');
    P(c, 'M70 170 L370 170 Q392 170 392 192 L392 268 Q392 290 370 290 L170 290 L120 332 L128 290 L70 290 Q48 290 48 268 L48 192 Q48 170 70 170Z', '#fff');
    c.fillStyle = '#14102b'; c.font = '86px Anton, Impact, sans-serif'; c.textAlign = 'center'; c.fillText('99.9K', 222, 264);
    P(c, 'M262 356 L390 356 L390 402 L262 402Z', '#b9bfd0', '#14102b', 7); c.fillStyle = '#14102b'; c.font = '34px Anton, Impact, sans-serif'; c.fillText('2', 326, 392);
  },
  cook(c) {
    P(c, 'M218 30 C250 100 340 130 320 240 C306 310 130 310 116 240 C104 180 160 170 160 110 C190 130 214 90 218 30Z', '#ff5a1f'); P(c, 'M222 120 C240 160 290 190 276 244 C262 290 176 290 164 244 C158 206 196 200 222 120Z', '#ffd23c', '#14102b', 0);
    P(c, 'M70 286 L370 286 Q366 378 300 384 L140 384 Q74 378 70 286Z', '#2b2b36'); P(c, 'M368 300 L452 268 L458 290 L370 328Z', '#6b4a2f'); P(c, 'M60 276 L380 276 L380 298 L60 298Z', '#4a4a5a');
    for (const [x, y, col] of [[150, 260, '#7bdc5a'], [220, 246, '#ff3c5f'], [290, 262, '#7bdc5a']] as const) { c.beginPath(); c.arc(x, y, 22, 0, 7); c.fillStyle = col; c.fill(); c.lineWidth = 7; c.strokeStyle = '#14102b'; c.stroke(); }
  },
  skill(c) {
    c.save(); c.translate(230, 220); c.rotate(-0.07);
    for (const [x, y] of [[36, 36], [18, 18], [0, 0]]) { P(c, `M${-180 + x} ${-120 + y} h320 v230 h-320Z`, '#d9d6cd'); P(c, `M${-180 + x} ${-120 + y} h320 v46 h-320Z`, '#3347ff'); }
    c.fillStyle = '#fff'; c.font = '28px Anton, Impact, sans-serif'; c.textAlign = 'left'; c.fillText('skill.exe', -164, -86); P(c, 'M104 -110 h28 v26 h-28Z', '#ff3c5f', '#14102b', 5);
    c.beginPath(); c.arc(-112, 4, 42, 0, 7); c.fillStyle = '#ff3c5f'; c.fill(); c.lineWidth = 8; c.strokeStyle = '#14102b'; c.stroke(); c.lineWidth = 13; c.strokeStyle = '#fff'; c.stroke(new Path2D('M-128 -12 L-96 20 M-96 -12 L-128 20'));
    c.fillStyle = '#14102b'; c.font = '38px Anton, Impact, sans-serif'; c.fillText('NOT FOUND', -54, 18); P(c, 'M-60 56 h110 v36 h-110Z', '#fff', '#14102b', 6); c.font = '24px Anton, Impact, sans-serif'; c.fillText('cope', -28, 84); c.restore();
  },
  phonk(c) { // cassette with a skull's manners
    for (let i = 0; i < 18; i++) { c.fillStyle = `rgba(200,120,255,${0.1 + (i % 4) * 0.09})`; c.fillRect(0, 20 + i * 24, 460, 4 + (i % 3) * 3); }
    c.save(); c.translate(230, 222); c.rotate(-0.1); P(c, 'M-190 -118 h380 v236 h-380Z', '#17111f', '#c88bff', 9); P(c, 'M-160 -92 h320 v124 h-320Z', '#7b2fe0', '#0b0616', 6);
    for (const x of [-82, 82]) { c.beginPath(); c.arc(x, -30, 40, 0, 7); c.fillStyle = '#f4ecff'; c.fill(); c.lineWidth = 8; c.strokeStyle = '#0b0616'; c.stroke(); c.lineWidth = 7; for (let k = 0; k < 6; k++) { const a = k * 1.047; c.beginPath(); c.moveTo(x + Math.cos(a) * 14, -30 + Math.sin(a) * 14); c.lineTo(x + Math.cos(a) * 30, -30 + Math.sin(a) * 30); c.stroke(); } }
    P(c, 'M-120 118 L-96 58 L96 58 L120 118Z', '#2b2038', '#c88bff', 7); for (let i = -3; i < 4; i++) P(c, `M${i * 22 - 8} 72 h16 v30 h-16Z`, '#f4ecff', '#0b0616', 4); c.restore();
  },
  eurodance(c) {
    const g = c.createConicGradient(0.4, 230, 220); ['#ff3cab', '#ffd23c', '#c6ff3c', '#2fe0ff', '#9a4dff', '#ff3cab'].forEach((x, i) => g.addColorStop(i / 5, x));
    for (let i = 0; i < 14; i++) { c.save(); c.translate(230, 220); c.rotate((i / 14) * 6.283); c.fillStyle = i % 2 ? '#ffffff2a' : '#ffffff0c'; c.beginPath(); c.moveTo(0, 0); c.lineTo(-60, -420); c.lineTo(60, -420); c.fill(); c.restore(); }
    c.beginPath(); c.arc(230, 220, 162, 0, 7); c.fillStyle = g; c.fill(); c.lineWidth = 10; c.strokeStyle = '#14102b'; c.stroke(); for (const r of [134, 108, 82]) { c.beginPath(); c.arc(230, 220, r, 0, 7); c.lineWidth = 2; c.strokeStyle = '#ffffff88'; c.stroke(); }
    c.beginPath(); c.arc(230, 220, 52, 0, 7); c.fillStyle = '#f4ecff'; c.fill(); c.lineWidth = 8; c.strokeStyle = '#14102b'; c.stroke(); c.beginPath(); c.arc(230, 220, 18, 0, 7); c.fillStyle = '#14102b'; c.fill();
    c.save(); c.translate(230, 220); c.rotate(-0.5); c.globalAlpha = 0.55; c.fillStyle = '#fff'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 156, -0.25, 0.12); c.fill(); c.restore();
  },
  lofi(c) { // rain on a window, something warm
    P(c, 'M60 40 H400 V316 H60Z', '#2c2f6b'); c.beginPath(); c.arc(320, 108, 34, 0, 7); c.fillStyle = '#ffe9b0'; c.fill(); for (const [x, h] of [[70, 90], [128, 130], [186, 70], [250, 110], [316, 80], [360, 120]]) { c.fillStyle = '#181a45'; c.fillRect(x, 312 - h, 46, h); c.fillStyle = '#ffcf7a'; c.fillRect(x + 10, 324 - h, 9, 11); c.fillRect(x + 26, 342 - h, 9, 11); }
    c.strokeStyle = '#a9c4ffaa'; c.lineWidth = 4; for (let i = 0; i < 22; i++) { const x = 70 + ((i * 67) % 320), y = 54 + ((i * 41) % 220); c.beginPath(); c.moveTo(x, y); c.lineTo(x - 7, y + 26); c.stroke(); } P(c, 'M60 40 H400 V316 H60Z M230 40 V316 M60 178 H400', null, '#7a4a2c', 16); P(c, 'M30 316 H430 V350 H30Z', '#a3673d');
    P(c, 'M150 236 H274 Q274 330 212 330 Q150 330 150 236Z', '#ff8f5c'); P(c, 'M274 252 Q322 252 314 288 Q302 312 266 306', null, '#14102b', 10); c.lineWidth = 8; c.strokeStyle = '#ffffffcc'; c.stroke(new Path2D('M186 218 q-16 -20 0 -40 q16 -20 0 -40 M232 218 q-16 -20 0 -40 q16 -20 0 -40'));
  },
};

function wrap(c: C, text: string, x: number, y: number, w: number, lh: number) { const out: string[] = []; let l = ''; for (const word of text.split(' ')) { if (c.measureText(`${l} ${word}`).width > w && l) { out.push(l); l = word; } else l = l ? `${l} ${word}` : word; } out.push(l); const y0 = y - ((out.length - 1) * lh) / 2; out.forEach((t, i) => c.fillText(t, x, y0 + i * lh)); }
function bolt(c: C, x: number, y: number, s: number, col: string) { c.save(); c.translate(x, y); c.scale(s, s); c.fillStyle = col; c.fill(new Path2D('M6 -30 L-18 6 L-3 6 L-8 30 L18 -8 L2 -8Z')); c.restore(); }

function paint(id: CardId, fusion: FusionId | null): HTMLCanvasElement {
  const el = canvas(CW, CH), c = el.getContext('2d')!, d = CARDS[id], f = fusion ? fusionDef(fusion) : null, rarity: Rarity = f ? 'mythic' : d.rarity, [hi, mid, lo] = FRAME[rarity];
  c.lineJoin = 'round'; c.textBaseline = 'alphabetic'; outline(c, 0); c.clip();
  const g = c.createLinearGradient(0, 0, CW, CH); [hi, mid, lo, mid, hi].forEach((x, i) => g.addColorStop(i / 4, x)); c.fillStyle = g; c.fillRect(0, 0, CW, CH);
  for (let i = 0; i < 90; i++) { c.fillStyle = i % 2 ? '#ffffff10' : '#00000012'; c.fillRect(0, i * 8, CW, 3); } // brushed metal
  // art window runs to the frame and behind the name
  c.save(); outline(c, 20); c.clip(); const [a, b] = KIND_BG[d.kind === 'character' ? d.faction : d.id], bg = c.createRadialGradient(250, 210, 30, 250, 230, 420); bg.addColorStop(0, a); bg.addColorStop(1, b); c.fillStyle = bg; c.fillRect(0, 0, CW, 500);
  if (d.kind === 'character') {
    if (d.faction === 'og') { c.fillStyle = '#5db344'; c.beginPath(); c.ellipse(130, 490, 330, 150, 0, 0, 7); c.fill(); c.fillStyle = '#479a35'; c.beginPath(); c.ellipse(430, 500, 280, 130, 0, 0, 7); c.fill(); c.fillStyle = '#ffffffd0'; for (const [x, y] of [[50, 110], [350, 150]]) for (const [i, j, w] of [[0, 0, 5], [1, -1, 3], [-1, 1, 7]]) c.fillRect(x + i * 16, y + j * 16, w * 16, 16); }
    if (d.faction === 'brainrot') { for (let i = 0; i < 9; i++) { c.save(); c.translate(30 + (i % 3) * 180, 60 + Math.floor(i / 3) * 170); c.rotate(i % 2 ? 0.14 : -0.12); c.fillStyle = ['#2fe0ff55', '#c6ff3c50', '#ffffff30'][i % 3]; c.fillRect(0, 0, 88, 148); c.fillStyle = '#ffffff55'; c.fillRect(10, 120, 50, 8); c.restore(); } }
    if (d.faction === 'aura') { for (let i = 0; i < 44; i++) { const t = (i / 44) * 6.283; c.fillStyle = i % 3 ? '#c9a0ff22' : '#ffffff2c'; c.beginPath(); c.moveTo(250 + Math.cos(t) * 130, 230 + Math.sin(t) * 130); c.lineTo(250 + Math.cos(t - 0.025) * 520, 230 + Math.sin(t - 0.025) * 520); c.lineTo(250 + Math.cos(t + 0.025) * 520, 230 + Math.sin(t + 0.025) * 520); c.fill(); } }
    const p = art.get(fusion ?? id); if (p) { c.shadowColor = '#000a'; c.shadowBlur = 24; c.shadowOffsetY = 8; c.drawImage(p, 8, 10, 484, 484); c.shadowColor = 'transparent'; }
  } else { c.save(); c.translate(22, 24); ART[d.id](c); c.restore(); }
  const fade = c.createLinearGradient(0, 380, 0, 500); fade.addColorStop(0, '#0d0a1e00'); fade.addColorStop(1, '#0d0a1e'); c.fillStyle = fade; c.fillRect(0, 380, CW, 122); c.fillStyle = '#0d0a1e'; c.fillRect(0, 500, CW, 200); c.restore();
  c.lineWidth = 5; c.strokeStyle = '#0d0a1e'; outline(c, 20); c.stroke(); c.lineWidth = 3; c.strokeStyle = '#ffffff99'; outline(c, 4); c.stroke();
  // name
  c.textAlign = 'center'; let fs = 62; const name = (f?.name ?? d.name).toUpperCase(); do c.font = `${fs}px Anton, Impact, sans-serif`; while (c.measureText(name).width > 400 && (fs -= 2));
  c.lineWidth = 14; c.strokeStyle = '#0d0a1e'; c.strokeText(name, CW / 2, 486); c.fillStyle = '#fff'; c.fillText(name, CW / 2, 486);
  const kind = d.kind === 'character' ? FACTION_NAMES[d.faction] : d.kind === 'sound' ? 'Soundtrack' : 'Reaction', kc = d.kind === 'character' ? FACTION_COLOR[d.faction] : d.kind === 'sound' ? '#2fe0ff' : '#ff8a3c';
  c.font = '700 27px "Barlow Condensed", sans-serif'; c.fillStyle = kc; c.fillText(`${kind}  ·  ${rarity[0].toUpperCase()}${rarity.slice(1)}`, CW / 2, 522);
  c.font = '500 31px "Barlow Condensed", sans-serif'; c.fillStyle = '#f2eeff'; wrap(c, f ? f.text : d.text, CW / 2, 600, d.kind === 'character' ? 258 : 400, 31);
  // cost gem
  c.save(); c.translate(62, 64); c.beginPath(); for (let i = 0; i < 6; i++) c.lineTo(Math.cos(i * 1.047 + 0.52) * 54, Math.sin(i * 1.047 + 0.52) * 54); c.closePath(); const q = c.createLinearGradient(0, -50, 0, 50); q.addColorStop(0, '#dcff7a'); q.addColorStop(1, '#7ab80e'); c.fillStyle = q; c.fill(); c.lineWidth = 9; c.strokeStyle = '#0d0a1e'; c.stroke(); c.fillStyle = '#14102b'; c.font = '64px Anton, Impact, sans-serif'; c.fillText(String(d.cost), 0, 24); c.restore();
  if (d.kind === 'character') {
    const stat = (x: number, v: number, col: string, bolted: boolean) => { c.save(); c.translate(x, 626); c.fillStyle = col; c.strokeStyle = '#fff'; c.lineWidth = 5; if (bolted) { c.rotate(0.785); c.fillRect(-39, -39, 78, 78); c.strokeRect(-39, -39, 78, 78); c.rotate(-0.785); } else { const h = new Path2D('M0 50 C-84 -2 -56 -62 -20 -48 Q0 -40 0 -22 Q0 -40 20 -48 C56 -62 84 -2 0 50Z'); c.fill(h); c.stroke(h); } c.fillStyle = '#fff'; c.font = '54px Anton, Impact, sans-serif'; c.lineWidth = 9; c.strokeStyle = '#0d0a1e'; c.strokeText(String(v), 0, 18); c.fillText(String(v), 0, 18); c.restore(); };
    stat(82, d.atk + (f?.atk ?? 0), '#ff6a1f', true); stat(418, d.hp, '#e3264f', false);
  } else bolt(c, 440, 640, 1.1, kc);
  return el;
}

export function cardFace(id: CardId, fusion: FusionId | null = null) { const k = fusion ?? id; if (!faces.has(k)) faces.set(k, paint(id, fusion)); return faces.get(k)!; }
export function cardUrl(id: CardId, fusion: FusionId | null = null) { const k = fusion ?? id; if (!urls.has(k)) urls.set(k, cardFace(id, fusion).toDataURL('image/webp', 0.92)); return urls.get(k)!; }
let back: HTMLCanvasElement;
export function cardBack() {
  if (back) return back; back = canvas(CW, CH); const c = back.getContext('2d')!; outline(c, 0); c.clip(); c.fillStyle = '#1a1038'; c.fillRect(0, 0, CW, CH);
  for (let i = 0; i < 40; i++) { c.save(); c.translate(250, 350); c.rotate((i / 40) * 6.283); c.fillStyle = i % 2 ? '#6a2fd0' : '#3a1c86'; c.beginPath(); c.moveTo(0, 0); c.lineTo(-34, -500); c.lineTo(34, -500); c.fill(); c.restore(); }
  c.lineWidth = 30; c.strokeStyle = '#c6ff3c'; outline(c, 14); c.stroke(); c.lineWidth = 6; c.strokeStyle = '#14102b'; outline(c, 32); c.stroke();
  P(c, 'M60 350 Q250 170 440 350 Q250 530 60 350Z', '#0d0a1e', '#c6ff3c', 14); c.beginPath(); c.arc(250, 350, 78, 0, 7); c.fillStyle = '#c6ff3c'; c.fill(); c.beginPath(); c.ellipse(250, 350, 24, 58, 0, 0, 7); c.fillStyle = '#0d0a1e'; c.fill(); c.beginPath(); c.arc(226, 318, 15, 0, 7); c.fillStyle = '#fff'; c.fill(); return back;
}
