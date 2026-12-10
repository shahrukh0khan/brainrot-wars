/** Music loops are pre-rendered files; every sound effect is synthesised, so there is nothing else to load. */
export type Track = 'menu' | 'battle' | 'phonk' | 'eurodance' | 'lofi' | 'victory' | 'defeat';
const INFO: Record<Track, { bpm: number; loop: number; gain: number }> = {
  menu: { bpm: 120, loop: 16, gain: 0.8 }, battle: { bpm: 100, loop: 9.6, gain: 0.55 }, phonk: { bpm: 140, loop: 13.714285714, gain: 1 }, eurodance: { bpm: 140, loop: 13.714285714, gain: 1 },
  lofi: { bpm: 80, loop: 12, gain: 1 }, victory: { bpm: 140, loop: 6.857142857, gain: 0.9 }, defeat: { bpm: 70, loop: 6.857142857, gain: 0.9 },
};
const ROLL = 0.07; // loops were encoded with 100ms of wrapped audio either side, so any offset loops cleanly
const load = (k: string, d: number) => { try { const v = localStorage.getItem(k); return v === null ? d : +v; } catch { return d; } };
const save = (k: string, v: number) => { try { localStorage.setItem(k, String(v)); } catch { /* private mode */ } };

class AudioManager {
  ctx: AudioContext | null = null; private master!: GainNode; private mus!: GainNode; private duckG!: GainNode; private fx!: GainNode; private noise!: AudioBuffer; out!: GainNode;
  private buf = new Map<Track, Promise<AudioBuffer>>(); private cur: { t: Track; src: AudioBufferSourceNode; g: GainNode; at: number } | null = null; private token = 0;
  muted = load('bw.mute', 0) === 1; musicVol = load('bw.music', 0.7); fxVol = load('bw.fx', 0.8);

  /** Call from a user gesture. */
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') void this.ctx.resume(); return; }
    const c = (this.ctx = new AudioContext()); this.out = c.createGain(); const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5;
    this.master = c.createGain(); this.mus = c.createGain(); this.duckG = c.createGain(); this.fx = c.createGain(); this.duckG.connect(this.mus); this.mus.connect(this.master); this.fx.connect(this.master); this.master.connect(comp); comp.connect(this.out); this.out.connect(c.destination);
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.apply(); for (const t of ['battle', 'phonk', 'eurodance', 'lofi', 'victory', 'defeat'] as Track[]) void this.get(t).catch(() => {});
  }
  private apply() { if (!this.ctx) return; const n = this.ctx.currentTime; this.master.gain.setTargetAtTime(this.muted ? 0 : 1, n, 0.03); this.mus.gain.setTargetAtTime(this.musicVol, n, 0.03); this.fx.gain.setTargetAtTime(this.fxVol * 0.8, n, 0.03); }
  setMuted(v: boolean) { this.muted = v; save('bw.mute', +v); this.apply(); }
  setMusic(v: number) { this.musicVol = v; save('bw.music', v); this.apply(); }
  setFx(v: number) { this.fxVol = v; save('bw.fx', v); this.apply(); }
  private get(t: Track) { if (!this.buf.has(t)) this.buf.set(t, fetch(`./audio/${t}.mp3`).then(r => r.arrayBuffer()).then(b => this.ctx!.decodeAudioData(b))); return this.buf.get(t)!; }

  /** Crossfades to a loop, optionally starting at an exact future time so a drop lands on a visual. */
  async music(t: Track | null, o: { fade?: number; delay?: number } = {}) {
    if (!this.ctx || (t && this.cur?.t === t)) return; const me = ++this.token, c = this.ctx, start = c.currentTime + (o.delay ?? 0), b = t ? await this.get(t).catch(() => null) : null; if (me !== this.token) return;
    const at = Math.max(c.currentTime + 0.01, start), fade = o.fade ?? 0.5, old = this.cur; this.cur = null;
    if (old) { old.g.gain.cancelScheduledValues(at); old.g.gain.setTargetAtTime(0, o.delay ? c.currentTime : at, fade / 3); old.src.stop(at + fade * 2); }
    if (!t || !b) return; const src = c.createBufferSource(), g = c.createGain(); src.buffer = b; src.loop = true; src.loopStart = ROLL; src.loopEnd = ROLL + INFO[t].loop; g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(INFO[t].gain, at + Math.max(0.01, o.delay ? 0.01 : fade)); src.connect(g); g.connect(this.duckG);
    src.start(at, 0.1 + Math.max(0, at - start) % INFO[t].loop); this.cur = { t, src, g, at };
  }
  duck(to: number, dur = 0.3) { if (this.ctx) this.duckG.gain.setTargetAtTime(to, this.ctx.currentTime, dur / 3); }
  /** 0..1 position within the current beat, or null when no music plays. */
  beat(): { phase: number; index: number } | null { if (!this.ctx || !this.cur || this.ctx.currentTime < this.cur.at) return null; const x = ((this.ctx.currentTime - this.cur.at) * INFO[this.cur.t].bpm) / 60; return { phase: x % 1, index: Math.floor(x) }; }
  get track() { return this.cur?.t ?? null; }

  // ---------- synthesis ----------
  private tone(f0: number, f1: number, dur: number, v = 0.3, type: OscillatorType = 'sine', at = 0, curve = 0.004) {
    const c = this.ctx!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + curve); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(this.fx); o.start(t); o.stop(t + dur + 0.05);
  }
  private hiss(f0: number, f1: number, dur: number, v = 0.3, q = 1, type: BiquadFilterType = 'bandpass', at = 0, rise = 0.005) {
    const c = this.ctx!, t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + rise); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(this.fx); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  sfx(n: string, v = 1) {
    if (!this.ctx || this.ctx.state !== 'running') return; const T = this.tone.bind(this), H = this.hiss.bind(this);
    const bank: Record<string, () => void> = {
      hover: () => T(900, 1100, 0.04, 0.05 * v, 'triangle'), select: () => { T(520, 780, 0.08, 0.14, 'triangle'); H(5000, 2500, 0.04, 0.08); }, cancel: () => T(500, 260, 0.12, 0.14, 'triangle'), error: () => { T(190, 150, 0.12, 0.2, 'square'); T(150, 120, 0.16, 0.2, 'square', 0.1); },
      draw: () => H(1800, 5200, 0.13, 0.2, 1.4), place: () => { T(170, 70, 0.14, 0.4); H(2400, 600, 0.09, 0.25); }, ready: () => { T(330, 330, 0.12, 0.16, 'sawtooth'); T(495, 495, 0.22, 0.16, 'sawtooth', 0.09); }, tick: () => T(1300, 1200, 0.04, 0.12, 'square'),
      portal: () => { H(300, 4200, 0.5, 0.3, 2, 'bandpass', 0, 0.25); T(110, 520, 0.42, 0.16, 'sawtooth', 0, 0.2); }, land: () => { T(130, 42, 0.3, 0.7); H(900, 120, 0.18, 0.4, 0.7, 'lowpass'); }, whoosh: () => H(500, 2600, 0.22, 0.32, 1.3, 'bandpass', 0, 0.1),
      punch: () => { T(190, 45, 0.24, 0.85); H(3200, 300, 0.12, 0.6, 0.6, 'lowpass'); T(700, 120, 0.06, 0.3, 'square'); }, bigboom: () => { T(120, 26, 1.0, 1); H(2600, 90, 0.75, 0.75, 0.5, 'lowpass'); T(420, 60, 0.12, 0.4, 'sawtooth'); }, thud: () => { T(95, 36, 0.34, 0.9); H(500, 90, 0.2, 0.4, 0.6, 'lowpass'); },
      charge: () => { T(70, 290, 0.36, 0.28, 'sawtooth', 0, 0.2); T(141, 585, 0.36, 0.14, 'sawtooth', 0, 0.2); }, aura: () => { T(900, 90, 0.5, 0.3, 'sawtooth'); H(6000, 400, 0.45, 0.35, 0.8); }, spin: () => { for (let i = 0; i < 5; i++) H(700, 2200, 0.1, 0.22, 2, 'bandpass', i * 0.075, 0.04); }, slap: () => { H(2600, 1200, 0.07, 0.8, 0.7); T(320, 130, 0.09, 0.4, 'triangle'); },
      glitch: () => { for (let i = 0; i < 7; i++) T(200 + Math.random() * 2400, 100 + Math.random() * 900, 0.035, 0.16, 'square', i * 0.036); }, zap: () => { T(2200, 90, 0.16, 0.35, 'square'); H(7000, 1500, 0.1, 0.3); }, sob: () => { T(620, 410, 0.2, 0.16, 'triangle', 0, 0.05); T(560, 330, 0.28, 0.16, 'triangle', 0.2, 0.05); }, splash: () => { H(3500, 700, 0.28, 0.5, 0.6); T(500, 900, 0.08, 0.14, 'sine', 0.04); },
      meh: () => { T(230, 170, 0.3, 0.26, 'triangle', 0, 0.05); }, pat: () => { T(150, 80, 0.12, 0.4); H(900, 300, 0.08, 0.2); }, dissolve: () => { for (let i = 0; i < 9; i++) T(1600 - i * 140, 900 - i * 80, 0.05, 0.1, 'square', i * 0.04); }, freeze: () => { T(2600, 2600, 0.4, 0.12, 'triangle'); T(3900, 3900, 0.3, 0.06); H(8000, 8000, 0.05, 0.2); },
      ratio: () => { for (let i = 0; i < 12; i++) T(700 + i * 70, 760 + i * 70, 0.035, 0.12, 'square', i * 0.036); }, cook: () => { H(1400, 4200, 0.8, 0.4, 0.5, 'bandpass', 0, 0.25); T(90, 160, 0.5, 0.2, 'sawtooth', 0, 0.3); }, fail: () => [392, 370, 349, 262].forEach((f, i) => T(f, f * (i === 3 ? 0.8 : 0.99), i === 3 ? 0.5 : 0.17, 0.2, 'sawtooth', i * 0.17)), immune: () => { T(1500, 1500, 0.25, 0.2, 'triangle'); T(2250, 2250, 0.35, 0.12, 'triangle', 0.02); },
      heal: () => [523, 659, 784, 1046].forEach((f, i) => T(f, f, 0.28, 0.13, 'sine', i * 0.07)), hurtAura: () => { T(240, 50, 0.45, 0.5, 'sawtooth'); H(1200, 100, 0.3, 0.45, 0.5, 'lowpass'); }, fizzle: () => { T(420, 70, 0.45, 0.2, 'sawtooth'); H(2500, 200, 0.4, 0.15); },
      scratch: () => { H(600, 3000, 0.09, 0.5, 3); H(3000, 500, 0.12, 0.5, 3, 'bandpass', 0.09); }, riser: () => { H(250, 7000, 1.7, 0.42, 1.2, 'bandpass', 0, 1.6); T(55, 440, 1.7, 0.2, 'sawtooth', 0, 1.6); }, beat: () => { T(140, 40, 0.2, 0.9); H(4000, 500, 0.05, 0.4); }, chime: () => [659, 988, 1318].forEach((f, i) => T(f, f, 1.4, 0.09, 'sine', i * 0.16, 0.03)),
    };
    bank[n]?.();
  }
}
export const audio = new AudioManager();
