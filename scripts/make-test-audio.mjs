// Generates a small WAV fixture for QA: 24 seconds, 100 BPM, kick + bass + chord pad.
// Usage: node scripts/make-test-audio.mjs .qa/test-song.wav
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const out = resolve(process.argv[2] || '.qa/test-song.wav');
const sr = 44100;
const duration = 24;
const bpm = 100;
const beat = 60 / bpm;
const n = sr * duration;
const data = new Float32Array(n);

// Simple chord pad + bass + kick + hat pattern.
const chords = [
  [220, 277.18, 329.63], // A minor-ish
  [174.61, 220, 261.63], // F
  [261.63, 329.63, 392], // C
  [196, 246.94, 293.66]  // G
];

for (let i = 0; i < n; i++) {
  const t = i / sr;
  const bar = Math.floor(t / (beat * 4)) % 4;
  const chord = chords[bar];
  let s = 0;
  for (const f of chord) s += Math.sin(2 * Math.PI * f * t) * 0.05 + Math.sin(2 * Math.PI * f * 2 * t) * 0.012;
  // melody-ish lead on 8th notes
  const step = Math.floor(t / (beat / 2));
  const leadFreq = [440, 523.25, 659.25, 587.33, 523.25, 493.88, 440, 392][step % 8];
  const envLead = Math.max(0, 1 - ((t % (beat / 2)) / (beat / 2)) * 1.8);
  s += Math.sin(2 * Math.PI * leadFreq * t) * 0.11 * envLead;
  // bass
  const bassFreq = chord[0] / 2;
  s += Math.sin(2 * Math.PI * bassFreq * t) * 0.18;
  data[i] = s;
}

// Kick and hat transients
for (let b = 0; b * beat < duration; b++) {
  const start = Math.floor(b * beat * sr);
  const len = Math.floor(0.18 * sr);
  for (let j = 0; j < len && start + j < n; j++) {
    const tt = j / sr;
    const env = Math.exp(-tt * 26);
    const freq = 55 + 90 * Math.exp(-tt * 40);
    data[start + j] += Math.sin(2 * Math.PI * freq * tt) * 0.85 * env;
  }
  // hat on offbeats
  const hs = Math.floor((b + 0.5) * beat * sr);
  for (let j = 0; j < 0.04 * sr && hs + j < n; j++) {
    data[hs + j] += (Math.random() * 2 - 1) * 0.12 * Math.exp(-(j / sr) * 90);
  }
}

// Soft silence gaps at 3.7-4.6s and 15.6-16.5s would be odd with pads; keep continuous but fade edges.
for (let i = 0; i < n; i++) {
  const t = i / sr;
  const fade = Math.min(1, t / 0.05, (duration - t) / 0.25);
  data[i] = Math.tanh(data[i] * 0.9) * fade;
}

const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + n * 2, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20);
header.writeUInt16LE(1, 22);
header.writeUInt32LE(sr, 24);
header.writeUInt32LE(sr * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(n * 2, 40);
const pcm = Buffer.alloc(n * 2);
for (let i = 0; i < n; i++) pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(data[i] * 32767))), i * 2);

await mkdir(dirname(out), { recursive: true });
await writeFile(out, Buffer.concat([header, pcm]));
console.log(`wrote ${out} (${duration}s, ${bpm} BPM)`);
