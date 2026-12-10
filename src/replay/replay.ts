import gsap from 'gsap';
import { Vector3 } from 'three';
import { audio, type Track } from '../audio/audio.ts';
import { charDef, fusionDef } from '../engine/cards.ts';
import type { CharId } from '../engine/types.ts';
import { wait, type Stage } from '../stage/Stage.ts';
import type { ReplayData } from './data.ts';

export const RW = 540, RH = 960;
type Style = 'cap' | 'huge' | 'hit' | 'end';
interface Cap { text: string; sub?: string; style: Style; at: number }
interface Template { tag: string; track: Track; color: string; intro: (d: ReplayData) => string[]; slam: (d: ReplayData) => string }
const nm = (d: ReplayData) => (d.f ? fusionDef(d.f).name : charDef(d.a).name);
/** Each template is a different genre of edit: its own music, grade, cut rhythm and captions. */
const TEMPLATES: Record<string, Template> = {
  aura: { tag: 'aura farming', track: 'phonk', color: '#c88bff', intro: d => [`${d.o} said he was mid`, 'bro did not blink'], slam: nm },
  groove: { tag: 'dance break', track: 'eurodance', color: '#ff5cc8', intro: () => ['the beat said one more time', 'nobody could stop her'], slam: nm },
  calm: { tag: 'peaceful ending', track: 'lofi', color: '#ffc27a', intro: () => ['he never wanted to fight', 'he still won'], slam: nm },
  sad: { tag: 'sad edit', track: 'defeat', color: '#8fc8ff', intro: () => ['he cried the whole match', 'then he hit back'], slam: () => 'Emotional damage' },
  sports: { tag: 'play of the game', track: 'victory', color: '#c6ff3c', intro: d => [`round ${d.r}. ${d.o} on the ropes`, 'watch this'], slam: d => (d.a === 'npc' ? 'Hello traveller' : d.a === 'troll' ? 'You mad?' : d.a === 'sixseven' ? 'Six seven' : 'Absolutely cooked') },
};
export const templateOf = (d: ReplayData) => TEMPLATES[d.f === 'ultra-sigma' || (d.a === 'sigma' && d.s !== 'lofi') ? 'aura' : d.f === 'infinite-groove' ? 'groove' : d.f === 'enlightened-chill' || d.a === 'chill' ? 'calm' : d.a === 'sonion' ? 'sad' : 'sports'];

/** Plays a 9:16 highlight, compositing the live 3D scene and captions into one recordable canvas. */
export async function playReplay(stage: Stage, canvas: HTMLCanvasElement, d: ReplayData, opt: { record?: boolean; signal?: AbortSignal } = {}): Promise<Blob | null> {
  const ctx = canvas.getContext('2d')!, T = templateOf(d), u = stage.post.u; canvas.width = RW; canvas.height = RH;
  stage.clear(); stage.title = false; stage.setSpeed(1); stage.frozenSize = [RW, RH]; stage.resize(); stage.post.reset(); audio.init();
  const near = stage.near, a = stage.makeBody('ra', d.a, near, d.l), victim: CharId = d.t ?? (d.a === 'npc' ? 'chill' : 'npc'), b = stage.makeBody('rb', victim, (1 - near) as 0 | 1, d.l); a.badge.style.display = b.badge.style.display = 'none';
  const A = a.actor, B = b.actor, pa = A.root.position, pb = B.root.position, mid = pa.clone().lerp(pb, 0.5).setY(1.1); let cap: Cap | null = null, clock = 0, endCard = 0;
  const say = (text: string, style: Style = 'cap', sub?: string) => { cap = { text, style, sub, at: clock }; };
  const fit = (t: string, size: number, font: string, max: number) => { do ctx.font = `${size}px ${font}`; while (ctx.measureText(t).width > max && (size -= 3) > 12); return size; };
  const draw = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(stage.renderer.domElement, 0, 0, RW, RH); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.font = '700 22px "Barlow Condensed", sans-serif'; ctx.fillStyle = '#ffffffcc'; ctx.textAlign = 'left'; ctx.fillText('BRAINROT WARS', 26, 40); ctx.textAlign = 'right'; ctx.fillStyle = T.color; ctx.fillText(T.tag, RW - 26, 40); ctx.textAlign = 'center';
    if (endCard > 0) {
      ctx.globalAlpha = endCard * 0.78; ctx.fillStyle = '#0b0718'; ctx.fillRect(0, 0, RW, RH); ctx.globalAlpha = endCard; ctx.save(); ctx.translate(RW / 2, 300 - (1 - endCard) * 40); ctx.rotate(-0.05);
      for (const [i, w] of ['BRAINROT', 'WARS'].entries()) { fit(w, 150, 'Anton, Impact, sans-serif', 470); ctx.lineWidth = 18; ctx.strokeStyle = '#0b0718'; ctx.strokeText(w, 0, i * 138); ctx.fillStyle = i ? '#c6ff3c' : '#fff'; ctx.fillText(w, 0, i * 138); } ctx.restore();
      fit(`${d.w} ${d.draw ? 'and' : 'beat'} ${d.o}`, 44, 'Anton, Impact, sans-serif', 470); ctx.fillStyle = '#fff'; ctx.fillText(d.draw ? `${d.w} and ${d.o} drew` : `${d.w} beat ${d.o}`, RW / 2, 590);
      ctx.font = '700 32px "Barlow Condensed", sans-serif'; ctx.fillStyle = T.color; ctx.fillText(`${d.au[0]} to ${d.au[1]} Aura, round ${d.r}`, RW / 2, 644); ctx.fillStyle = '#ffffffbb'; ctx.fillText(`Finisher: ${nm(d)}, ${d.d} damage`, RW / 2, 688); ctx.globalAlpha = 1; return;
    }
    if (!cap) return; const t = clock - cap.at, pop = t < 0.14 ? 1.5 - (t / 0.14) * 0.5 : 1;
    ctx.save();
    if (cap.style === 'cap') { ctx.translate(RW / 2, 742); ctx.scale(pop, pop); const s = fit(cap.text, 46, 'Anton, Impact, sans-serif', 470); ctx.lineWidth = 12; ctx.strokeStyle = '#0b0718'; ctx.strokeText(cap.text, 0, 0); ctx.fillStyle = '#fff'; ctx.fillText(cap.text, 0, 0); void s; }
    else { ctx.translate(RW / 2, cap.style === 'hit' ? 250 : 700); ctx.rotate(cap.style === 'hit' ? 0.07 : -0.06); ctx.scale(pop, pop); const words = cap.style === 'huge' && cap.text.includes(' ') ? [cap.text.slice(0, cap.text.indexOf(' ')), cap.text.slice(cap.text.indexOf(' ') + 1)] : [cap.text]; words.forEach((w, i) => { const W = w.toUpperCase(), s = fit(W, 150, 'Anton, Impact, sans-serif', 480), y = i * s * 0.98; ctx.lineWidth = 20; ctx.strokeStyle = '#0b0718'; ctx.strokeText(W, 0, y); ctx.fillStyle = cap!.style === 'hit' ? '#ff4b3c' : T.color; ctx.fillText(W, 5, y + 5); ctx.fillStyle = '#fff'; ctx.fillText(W, 0, y); }); }
    ctx.restore();
  };
  // Capture after the WebGL frame: onFrame runs before render, so composite on a microtask that follows it.
  stage.onFrame = dt => { clock += dt; queueMicrotask(draw); };

  let rec: MediaRecorder | null = null; const chunks: Blob[] = []; let tap: MediaStreamAudioDestinationNode | null = null;
  if (opt.record && 'MediaRecorder' in window) {
    const stream = canvas.captureStream(30); if (audio.ctx) { tap = audio.ctx.createMediaStreamDestination(); audio.out.connect(tap); for (const t of tap.stream.getAudioTracks()) stream.addTrack(t); }
    const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)); rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 }); rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); }; rec.start();
  }
  const stopped = () => opt.signal?.aborted ?? false, cam = (p: Vector3, dx: number, y: number, dz: number, ty: number, roll = 0, fov = 38) => { gsap.killTweensOf(stage.c); Object.assign(stage.c, { x: p.x + dx, y, z: p.z + dz, tx: p.x, ty, tz: p.z, roll, fov }); };
  const calm = T === TEMPLATES.calm || T === TEMPLATES.sad, beat = T === TEMPLATES.aura || T === TEMPLATES.groove || T === TEMPLATES.sports ? 60 / 140 : 0.5; stage.world.watch(mid);
  try {
    // 0-2s: build-up
    if (calm) void audio.music(T.track, { fade: 0.2 }); else { void audio.music(T.track, { delay: beat * 4 }); audio.sfx('riser'); }
    if (T === TEMPLATES.aura) u.mono.value = 1; if (calm) u.warm.value = T === TEMPLATES.calm ? 0.6 : 0; if (T === TEMPLATES.sad) u.mono.value = 0.8; u.dark.value = calm ? 0.1 : 0.25;
    const [l1, l2] = T.intro(d); say(l1); cam(pa, 1.5, 0.7, 5.2, 1.35, 0.05); stage.to({ z: pa.z + 4.3 }, beat * 2, 'none'); if (!calm) audio.sfx('beat'); await wait(beat * 2); if (stopped()) return null;
    say(l2); cam(pa, 0.5, A.height * 0.92, calm ? 3.6 : 2.3, A.height * 0.8, calm ? 0 : -0.1, 32); gsap.to(A.p, { wind: 1, duration: beat * 2 }); if (!calm) audio.sfx('beat'); await wait(beat); if (!calm && !stage.reduced) cam(pb, -0.6, 1.5, 3.0, 1.4, 0.08, 32); await wait(beat); if (stopped()) return null;
    // 2-4s: the drop
    u.mono.value = 0; u.dark.value = 0; if (d.f) A.setFusion(d.f); A.p.wind = 0; stage.flash(calm ? 0.15 : 0.7, 0.4); if (!calm) { stage.shake(0.4); audio.sfx('bigboom'); gsap.fromTo(u.aberr, { value: 2 }, { value: 0.3, duration: 0.7 }); u.lines.value = stage.reduced ? 0 : 0.9; }
    stage.fx.burst(calm ? 'petal' : 'flame', A.at(0.4), { n: 50, speed: calm ? 2 : 5, up: 2, size: 0.7, color: [parseInt(T.color.slice(1), 16), 0xffffff] }); say(T.slam(d), 'huge'); cam(pa, 0, 0.8, 6.2, 1.5); if (T === TEMPLATES.groove && !stage.reduced) { gsap.to(A.p, { spin: Math.PI * 4, duration: 0.9, ease: 'power1.inOut', onComplete: () => { A.p.spin = 0; } }); u.kaleido.value = 0.5; gsap.delayedCall(beat, () => { u.kaleido.value = 0; }); }
    await wait(1.1); if (stopped()) return null; u.lines.value = 0; cam(mid, -0.4, 2.1, 8.6, 1.1); stage.to({ z: mid.z + 7.4 }, 0.8, 'none');
    await new Promise<void>(ok => { const tl = gsap.timeline({ onComplete: ok }); A.attack(tl, { target: B.at(0.55), fused: !!d.f, heavy: true, onHit: () => {
      B.hit(pa, 8); say(`-${d.d}`, 'hit'); stage.flash(0.5); stage.shake(0.5); stage.hitstop(260); gsap.fromTo(u.aberr, { value: 2.4 }, { value: 0, duration: 0.7 }); if (!calm) u.mono.value = 1; gsap.to(u.mono, { value: 0, duration: 0.3, delay: 0.12 }); cam(pb, -0.9, 1.5, 4.0, 1.2, 0.1, 36); stage.fx.burst('star', B.at(), { n: 40, speed: 7, color: [0xffffff, parseInt(T.color.slice(1), 16)] });
    } }); }); if (stopped()) return null;
    // 4-6s: aftermath
    cam(pb, 0.6, 1.3, 4.8, 1.0, -0.05); B.defeat(); await wait(0.85); if (stopped()) return null; say('', 'cap'); cam(pa, 0.8, 0.6, 5.4, 1.4, -0.04); stage.to({ z: pa.z + 4.4, y: 0.9 }, 1.4, 'none'); A.victory(); say(calm ? 'anyway' : 'no notes', 'cap'); await wait(1.0); if (stopped()) return null;
    const fade = { v: 0 }; gsap.to(fade, { v: 1, duration: 0.35, onUpdate: () => { endCard = fade.v; } }); await wait(2);
  } finally {
    const got = rec ? await new Promise<Blob | null>(ok => { rec!.onstop = () => ok(stopped() ? null : new Blob(chunks, { type: rec!.mimeType })); rec!.stop(); }) : null;
    if (tap) audio.out.disconnect(tap); stage.onFrame = null; stage.post.reset(); stage.clear(); stage.frozenSize = null; stage.resize();
    if (got) return got; // eslint-disable-line no-unsafe-finally
  }
  return null;
}
