/// <reference lib="webworker" />
import { detectSyllables } from '../lib/syllableDetect';
/**
 * Local audio analysis worker.
 * Input: mono PCM (Float32Array) + sample rate. No network, no AI service.
 * Output: waveform envelope, tempo estimate, beat grid and energy-based activity regions.
 */

interface AnalyzeRequest {
  id: number;
  mono: Float32Array;
  sampleRate: number;
  duration: number;
}

type AnalyzeResponse =
  | { id: number; type: 'progress'; progress: number }
  | { id: number; type: 'result'; result: { waveform: number[]; waveformRate: number; bpm: number | null; beats: number[]; vad: { start: number; end: number }[]; syllables: { time: number; strength: number }[]; analyzedAt: number } }
  | { id: number; type: 'error'; message: string };

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

function computeWaveform(mono: Float32Array, buckets = 3200): { waveform: number[]; rate: number } {
  const n = mono.length;
  const count = Math.max(1, Math.min(buckets, Math.floor(n / 8)));
  const out = new Array<number>(count);
  const bucketSize = n / count;
  for (let b = 0; b < count; b++) {
    const from = Math.floor(b * bucketSize);
    const to = Math.min(n, Math.max(from + 1, Math.floor((b + 1) * bucketSize)));
    let peak = 0;
    let sumSq = 0;
    for (let i = from; i < to; i++) {
      const v = mono[i];
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
      sumSq += v * v;
    }
    // Blend peak and RMS so quiet verses still show shape without clipping spikes dominating.
    const rms = Math.sqrt(sumSq / (to - from));
    out[b] = peak * 0.65 + rms * 0.9;
  }
  const sorted = [...out].sort((a, b) => a - b);
  const ref = Math.max(1e-4, percentile(sorted, 0.97));
  return {
    waveform: out.map((v) => Math.min(1, Math.round((v / ref) * 1000) / 1000)),
    rate: count
  };
}

/** In-place radix-2 FFT. */
function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]; re[i] = re[j]; re[j] = tr;
      const ti = im[i]; im[i] = im[j]; im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let curRe = 1;
      let curIm = 0;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * curRe - im[i + j + half] * curIm;
        const vIm = re[i + j + half] * curIm + im[i + j + half] * curRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe;
        curRe = nextRe;
      }
    }
  }
}

function downsample(mono: Float32Array, factor: number): Float32Array {
  if (factor <= 1) return mono;
  const outLen = Math.floor(mono.length / factor);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    let sum = 0;
    const base = i * factor;
    for (let j = 0; j < factor; j++) sum += mono[base + j];
    out[i] = sum / factor;
  }
  return out;
}

function detectTempoAndBeats(mono: Float32Array, sampleRate: number): { bpm: number | null; beats: number[]; onsets: Float32Array; fps: number } {
  const factor = Math.max(1, Math.floor(sampleRate / 11025));
  const ds = downsample(mono, factor);
  const sr = sampleRate / factor;
  const frameSize = 1024;
  const hop = 256;
  const fps = sr / hop;
  const bins = frameSize / 2;
  const useBins = Math.min(bins, Math.floor(1400 / (sr / frameSize)) + 6); // focus on kick/snare/body up to ~1.4 kHz

  const window = new Float32Array(frameSize);
  for (let i = 0; i < frameSize; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frameSize - 1));

  const frames = Math.floor((ds.length - frameSize) / hop) + 1;
  if (frames < 16) return { bpm: null, beats: [], onsets: new Float32Array(0), fps };

  const env = new Float32Array(frames);
  const re = new Float32Array(frameSize);
  const im = new Float32Array(frameSize);
  const prev = new Float32Array(bins);
  const logMag = new Float32Array(bins);

  for (let f = 0; f < frames; f++) {
    const start = f * hop;
    for (let i = 0; i < frameSize; i++) {
      re[i] = ds[start + i] * window[i];
      im[i] = 0;
    }
    fft(re, im);
    let flux = 0;
    for (let k = 1; k < bins; k++) {
      const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      const lm = Math.log1p(mag * 8);
      logMag[k] = lm;
      if (k <= useBins) {
        const diff = lm - prev[k];
        if (diff > 0) {
          // Low frequencies carry the kick and bass; give them a little more weight.
          const weight = k < 6 ? 0.4 : k < Math.max(18, useBins * 0.4) ? 1.2 : 0.6;
          flux += diff * weight;
        }
      }
    }
    for (let k = 1; k < bins; k++) prev[k] = logMag[k];
    env[f] = flux;
  }

  // Remove slowly varying loudness so quiet and loud sections contribute equally.
  const localMean = new Float32Array(frames);
  const halfWin = Math.max(8, Math.round(fps * 0.75));
  let running = 0;
  for (let i = 0; i < frames; i++) {
    running += env[i];
    if (i >= halfWin * 2 + 1) running -= env[i - halfWin * 2 - 1];
    localMean[i] = running / Math.min(i + 1, halfWin * 2 + 1);
  }
  const centered = new Float32Array(frames);
  let variance = 0;
  for (let i = 0; i < frames; i++) {
    centered[i] = Math.max(0, env[i] - localMean[i] * 0.9);
    variance += centered[i] * centered[i];
  }
  const std = Math.sqrt(variance / frames) || 1;
  for (let i = 0; i < frames; i++) centered[i] /= std;

  // Autocorrelation over plausible beat periods (approx 55..190 BPM).
  const lagMin = Math.max(2, Math.floor((60 / 190) * fps));
  const lagMax = Math.min(frames - 2, Math.ceil((60 / 55) * fps));
  const ac = new Float32Array(lagMax + 2);
  let bestLag = -1;
  let bestScore = -Infinity;
  for (let lag = lagMin; lag <= lagMax; lag++) {
    let sum = 0;
    let norm = 0;
    const limit = frames - lag;
    for (let i = 0; i < limit; i++) {
      sum += centered[i] * centered[i + lag];
      norm += centered[i] * centered[i];
    }
    const score = norm > 0 ? sum / norm : 0;
    ac[lag] = score;
    const bpmAtLag = (60 * fps) / lag;
    // Mild prior around 105 BPM reduces half/double tempo mistakes.
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpmAtLag / 105) / 0.95, 2));
    const weighted = score * prior;
    if (weighted > bestScore) {
      bestScore = weighted;
      bestLag = lag;
    }
  }
  if (bestLag < 0) return { bpm: null, beats: [], onsets: env, fps };

  // Parabolic refinement of the lag.
  let fineLag = bestLag;
  const a = ac[bestLag - 1] ?? 0;
  const b = ac[bestLag];
  const c = ac[bestLag + 1] ?? 0;
  const denom = a - 2 * b + c;
  if (Math.abs(denom) > 1e-9) {
    const delta = (0.5 * (a - c)) / denom;
    if (Number.isFinite(delta) && Math.abs(delta) < 1) fineLag = bestLag + delta;
  }

  let periodFrames = fineLag;
  let bpm = (60 * fps) / periodFrames;
  while (bpm < 68) {
    bpm *= 2;
    periodFrames /= 2;
  }
  while (bpm > 190) {
    bpm /= 2;
    periodFrames *= 2;
  }

  // Find the phase that lands on the strongest onset peaks.
  let bestOffset = 0;
  let bestPhaseScore = -Infinity;
  const step = 0.25;
  for (let offset = 0; offset < periodFrames; offset += step) {
    let score = 0;
    let count = 0;
    for (let pos = offset; pos < frames; pos += periodFrames) {
      const idx = Math.round(pos);
      if (idx >= frames) break;
      let peak = 0;
      for (let d = -1; d <= 1; d++) {
        const j = idx + d;
        if (j >= 0 && j < frames && centered[j] > peak) peak = centered[j];
      }
      score += peak;
      count += 1;
    }
    const avg = count > 0 ? score / count : 0;
    if (avg > bestPhaseScore) {
      bestPhaseScore = avg;
      bestOffset = offset;
    }
  }

  const durationSec = mono.length / sampleRate;
  const beatTimes: number[] = [];
  for (let k = 0; ; k++) {
    const t = (bestOffset + k * periodFrames) / fps;
    if (t >= durationSec - 0.02) break;
    if (t >= 0) beatTimes.push(Math.round(t * 1000) / 1000);
    if (beatTimes.length > 20000) break;
  }

  return { bpm: Math.round(bpm * 10) / 10, beats: beatTimes, onsets: env, fps };
}

function detectActivity(mono: Float32Array, sampleRate: number, duration: number): { start: number; end: number }[] {
  const frame = Math.max(1, Math.round(sampleRate * 0.02));
  const hop = Math.max(1, Math.round(sampleRate * 0.01));
  const count = Math.floor((mono.length - frame) / hop) + 1;
  if (count < 4) return [];
  const db = new Float32Array(count);
  for (let f = 0; f < count; f++) {
    let sum = 0;
    const start = f * hop;
    for (let i = 0; i < frame; i++) {
      const v = mono[start + i];
      sum += v * v;
    }
    db[f] = 20 * Math.log10(Math.sqrt(sum / frame) + 1e-7);
  }
  const sorted = Array.from(db).sort((a, b) => a - b);
  const floor = percentile(sorted, 0.12);
  const peak = percentile(sorted, 0.92);
  const dynamic = peak - floor;
  // Adaptive threshold: works for both wide-dynamic and heavily compressed masters.
  const threshold = dynamic > 8 ? floor + Math.max(0.22, Math.min(0.4, (0.22 + 0.25) / 2)) * dynamic : peak - 9;
  const frameSec = hop / sampleRate;
  const active: boolean[] = new Array(count);
  for (let i = 0; i < count; i++) active[i] = db[i] > threshold;

  // Close short gaps and drop tiny blips.
  const closeGapFrames = Math.round(0.35 / frameSec);
  let lastActive = -1;
  for (let i = 0; i < count; i++) {
    if (active[i]) {
      if (lastActive >= 0 && i - lastActive <= closeGapFrames) {
        for (let j = lastActive + 1; j < i; j++) active[j] = true;
      }
      lastActive = i;
    }
  }
  const raw: { start: number; end: number }[] = [];
  let startIdx = -1;
  for (let i = 0; i <= count; i++) {
    const on = i < count && active[i];
    if (on && startIdx < 0) startIdx = i;
    if (!on && startIdx >= 0) {
      raw.push({ start: startIdx * frameSec, end: Math.min(duration, (i - 1) * frameSec + 0.02) });
      startIdx = -1;
    }
  }
  return raw
    .filter((s) => s.end - s.start >= 0.3)
    .map((s) => ({ start: Math.round(s.start * 1000) / 1000, end: Math.round(s.end * 1000) / 1000 }));
}

ctx.onmessage = (event: MessageEvent<AnalyzeRequest>) => {
  const { id, mono, sampleRate, duration } = event.data;
  const post = (msg: AnalyzeResponse, transfer?: Transferable[]) => ctx.postMessage(msg, transfer ?? []);
  try {
    post({ id, type: 'progress', progress: 0.1 });

    const wave = computeWaveform(mono);
    post({ id, type: 'progress', progress: 0.22 });

    const tempo = detectTempoAndBeats(mono, sampleRate);
    post({ id, type: 'progress', progress: 0.86 });

    const vad = detectActivity(mono, sampleRate, duration);
    post({ id, type: 'progress', progress: 0.92 });

    const syllables = detectSyllables(mono, sampleRate, duration);
    post({ id, type: 'progress', progress: 0.98 });

    post({
      id,
      type: 'result',
      result: {
        waveform: wave.waveform,
        waveformRate: wave.rate,
        bpm: tempo.bpm,
        beats: tempo.beats,
        vad,
        syllables,
        analyzedAt: Date.now()
      }
    });
  } catch (err) {
    post({ id, type: 'error', message: err instanceof Error ? err.message : 'Audio analysis failed.' });
  }
};
