"""Generates the original music loops with the local Stable Audio 3 small model.

Run from a venv with stable_audio_3 installed. Writes exact-bar WAV loops (with
pre/post-roll so MP3 encoder delay never causes a gap) to the given folder.
"""
import sys, pathlib, json, wave
import numpy as np
sys.path.insert(0, sys.argv[2])
from app.backends import GenRequest, LocalBackend  # noqa
import app.backends as B

SR = B.SR
OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
NEG = ""
JOBS = {
  # name: (bpm, bars, prompt)
  "phonk": (140, 8, "aggressive drift phonk instrumental, distorted cowbell melody, huge distorted 808 bass, hard hitting trap drums, dark, 140 BPM"),
  "eurodance": (140, 8, "90s eurodance instrumental, euphoric supersaw synth riff, offbeat bass, pounding four on the floor kick, open hi-hats, happy, 140 BPM"),
  "lofi": (80, 4, "lo-fi hip hop instrumental, warm rhodes piano chords, dusty vinyl drums, mellow bass, relaxed, 80 BPM"),
  "battle": (100, 4, "minimal dark electronic video game battle loop, pulsing synth bass, sparse ticking percussion, tense mysterious pads, 100 BPM"),
  "menu": (120, 8, "cinematic hybrid electronic video game title theme, bold synth brass, big toms, glitchy arpeggio, epic and playful, 120 BPM"),
  "victory": (140, 4, "triumphant video game victory fanfare, synth brass, big drums, claps, celebratory hype, 140 BPM"),
  "defeat": (70, 2, "sad slow solo violin and soft piano, melodramatic, melancholy, 70 BPM"),
}

def envelope(m, hop=512):
    n = len(m) // hop
    e = np.sqrt((m[:n*hop].reshape(n, hop) ** 2).mean(1) + 1e-9)
    return np.maximum(0, np.diff(e, prepend=e[0]))

def score(m, bpm, loop_n):
    e = envelope(m); e = e - e.mean()
    beat = 60 / bpm * SR / 512
    total = (e ** 2).sum() + 1e-9
    s = 0
    for mult in (1, 2, 4):
        lag = int(round(beat * mult)); s += (e[:-lag] * e[lag:]).sum() / total
    return float(s)

def best_start(m, loop_n, bpm):
    """Pick the first bar-start whose loop end joins its beginning best."""
    e = envelope(m); beat = 60 / bpm * SR / 512
    best, at = -1, 0
    for s in range(0, int(beat * 4)):
        idx = (s + np.arange(0, 16) * beat).astype(int)
        idx = idx[idx < len(e)]
        v = sum(e[np.clip(idx + d, 0, len(e) - 1)].sum() for d in (-1, 0, 1)) + e[min(s, len(e)-1)] * 4
        if v > best: best, at = v, s
    return max(0, at * 512 - 512)

be = LocalBackend("small-music"); meta = {}
for name, (bpm, bars, prompt) in JOBS.items():
    if len(sys.argv) > 3 and name not in sys.argv[3].split(","): continue
    loop_n = int(round(bars * 4 * 60 / bpm * SR)); cands = []
    for seed in range(11, 17):
        a = np.asarray(be.generate(GenRequest(prompt=prompt, duration=loop_n / SR + 6, seed=seed)), dtype=np.float32)
        if a.shape[0] < a.shape[-1]: a = a.T
        a = a[:, :2]; m = a.mean(1)
        cands.append((score(m, bpm, loop_n), seed, a))
    cands.sort(key=lambda c: -c[0]); sc, seed, a = cands[0]
    s = best_start(a.mean(1)[:], loop_n, bpm)
    s = min(s, len(a) - loop_n - 2048)
    seg = a[s:s+loop_n].copy()
    f = 1024; w = np.linspace(0, 1, f)[:, None]
    seg[-f:] = seg[-f:] * (1 - w) + a[max(0, s-f):s][-f:] * w if s >= f else seg[-f:] * (1 - w)
    seg /= max(1e-6, np.abs(seg).max()); rms = np.sqrt((seg**2).mean()); seg *= min(0.16 / rms, 0.95)
    roll = int(0.1 * SR); out = np.concatenate([seg[-roll:], seg, seg[:roll]])
    with wave.open(str(OUT / f"{name}.wav"), "wb") as f_:
        f_.setnchannels(2); f_.setsampwidth(2); f_.setframerate(SR)
        f_.writeframes((np.clip(out, -1, 1) * 32767).astype("<i2").tobytes())
    meta[name] = dict(bpm=bpm, bars=bars, loop=loop_n / SR, seed=seed, score=round(sc, 3), roll=0.1)
    print(name, meta[name], [round(c[0], 2) for c in cands], flush=True)
json.dump(meta, open(OUT / "meta.json", "w"), indent=1)
