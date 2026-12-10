// WAV loops -> MP3. Usage: node scripts/encode_music.mjs <wavDir>
import { readFileSync, writeFileSync } from 'node:fs';
import { Mp3Encoder } from '@breezystack/lamejs';
const dir = process.argv[2], meta = JSON.parse(readFileSync(`${dir}/meta.json`));
for (const name of Object.keys(meta)) {
  const b = readFileSync(`${dir}/${name}.wav`), pcm = new Int16Array(b.buffer.slice(b.byteOffset + 44, b.byteOffset + b.length));
  const n = pcm.length / 2, L = new Int16Array(n), R = new Int16Array(n);
  for (let i = 0; i < n; i++) { L[i] = pcm[i * 2]; R[i] = pcm[i * 2 + 1]; }
  const enc = new Mp3Encoder(2, 44100, 128), out = [];
  for (let i = 0; i < n; i += 1152) out.push(enc.encodeBuffer(L.subarray(i, i + 1152), R.subarray(i, i + 1152)));
  out.push(enc.flush());
  writeFileSync(`public/audio/${name}.mp3`, Buffer.concat(out.map(o => Buffer.from(o))));
}
