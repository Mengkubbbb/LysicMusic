/**
 * Vocal-band syllable pulse detection. Classic signal processing only (FFT band energy,
 * adaptive peak picking); no AI and no trained model. Used by the analysis worker.
 */

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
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

/**
 * Finds syllable-like onsets in the vocal band (roughly 250-3600 Hz).
 *
 * Classic onset detection: per-frame log-spectrum in the vocal band, positive spectral
 * flux (new spectral content = a new syllable or note), adaptive peak picking with a
 * minimum spacing, and an energy gate so quiet noise is ignored. It works for legato
 * singing where the loudness never drops between syllables. No AI, no trained model.
 */
export function detectSyllables(mono: Float32Array, sampleRate: number, duration: number): { time: number; strength: number }[] {
  const factor = Math.max(1, Math.floor(sampleRate / 8000));
  const ds = downsample(mono, factor);
  const sr = sampleRate / factor;
  const frameSize = 256;
  const hop = 80; // about 10 ms per step
  const fps = sr / hop;
  const bins = frameSize / 2;
  const binHz = sr / frameSize;
  const loBin = Math.max(1, Math.floor(250 / binHz));
  const hiBin = Math.min(bins - 1, Math.ceil(3600 / binHz));
  const frames = Math.floor((ds.length - frameSize) / hop) + 1;
  if (frames < 16 || hiBin <= loBin) return [];

  const win = new Float32Array(frameSize);
  for (let i = 0; i < frameSize; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frameSize - 1));
  const re = new Float32Array(frameSize);
  const im = new Float32Array(frameSize);
  const env = new Float32Array(frames);
  const flux = new Float32Array(frames);
  const prev = new Float32Array(bins);
  const cur = new Float32Array(bins);
  for (let f = 0; f < frames; f++) {
    const start = f * hop;
    for (let i = 0; i < frameSize; i++) {
      re[i] = ds[start + i] * win[i];
      im[i] = 0;
    }
    fft(re, im);
    let energy = 0;
    let change = 0;
    for (let k = loBin; k <= hiBin; k++) {
      const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      energy += mag * mag;
      const lm = Math.log1p(mag * 12);
      cur[k] = lm;
      if (f > 0) {
        const d = lm - prev[k];
        if (d > 0) change += d;
      }
    }
    env[f] = 10 * Math.log10(energy + 1e-9);
    flux[f] = change;
    for (let k = loBin; k <= hiBin; k++) prev[k] = cur[k];
  }

  // Smooth the flux (~30 ms) so one onset gives one hump.
  const smooth = new Float32Array(frames);
  const halfS = Math.max(1, Math.round(0.015 * fps));
  {
    let sum = 0;
    let count = 0;
    for (let i = 0; i <= halfS && i < frames; i++) {
      sum += flux[i];
      count += 1;
    }
    for (let f = 0; f < frames; f++) {
      smooth[f] = sum / Math.max(1, count);
      const out = f - halfS;
      const inn = f + halfS + 1;
      if (out >= 0) {
        sum -= flux[out];
        count -= 1;
      }
      if (inn < frames) {
        sum += flux[inn];
        count += 1;
      }
    }
  }

  // Local mean and spread (~0.7 s window) so quiet and loud parts work the same.
  const halfW = Math.max(4, Math.round(0.35 * fps));
  const mean = new Float32Array(frames);
  const spread = new Float32Array(frames);
  {
    let sum = 0;
    let sumSq = 0;
    let count = 0;
    const add = (i: number) => {
      if (i >= 0 && i < frames) {
        sum += smooth[i];
        sumSq += smooth[i] * smooth[i];
        count += 1;
      }
    };
    const remove = (i: number) => {
      if (i >= 0 && i < frames) {
        sum -= smooth[i];
        sumSq -= smooth[i] * smooth[i];
        count -= 1;
      }
    };
    for (let i = 0; i <= halfW && i < frames; i++) add(i);
    for (let f = 0; f < frames; f++) {
      const m = sum / Math.max(1, count);
      mean[f] = m;
      spread[f] = Math.sqrt(Math.max(0, sumSq / Math.max(1, count) - m * m));
      remove(f - halfW);
      add(f + halfW + 1);
    }
  }

  const z = new Float32Array(frames);
  for (let f = 0; f < frames; f++) z[f] = (smooth[f] - mean[f]) / Math.max(0.6, spread[f]);

  // Energy gate: ignore onsets in parts where the vocal band is close to silent.
  const smoothEnv = new Float32Array(frames);
  const halfE = Math.max(1, Math.round(0.025 * fps));
  {
    let sum = 0;
    let count = 0;
    for (let i = 0; i <= halfE && i < frames; i++) {
      sum += env[i];
      count += 1;
    }
    for (let f = 0; f < frames; f++) {
      smoothEnv[f] = sum / Math.max(1, count);
      const out = f - halfE;
      const inn = f + halfE + 1;
      if (out >= 0) {
        sum -= env[out];
        count -= 1;
      }
      if (inn < frames) {
        sum += env[inn];
        count += 1;
      }
    }
  }
  const sortedEnv = Array.from(smoothEnv).sort((a, b) => a - b);
  const floor = percentile(sortedEnv, 0.2);
  const top = percentile(sortedEnv, 0.95);
  const gate = floor + 0.12 * Math.max(0, top - floor);

  const look = Math.max(1, Math.round(0.045 * fps));
  const candidates: { frame: number; strength: number }[] = [];
  for (let f = look; f < frames - look; f++) {
    if (smoothEnv[f] < gate || z[f] < 1.2) continue;
    let isMax = true;
    for (let d = 1; d <= look; d++) {
      if (z[f - d] > z[f] || z[f + d] >= z[f]) {
        isMax = false;
        break;
      }
    }
    if (isMax) candidates.push({ frame: f, strength: Math.min(1, (z[f] - 1.2) / 2.5) });
  }

  // Keep the strongest onset when two are closer than ~0.11 s.
  candidates.sort((a, b) => b.strength - a.strength || a.frame - b.frame);
  const minSep = Math.max(2, Math.round(0.11 * fps));
  const accepted: { frame: number; strength: number }[] = [];
  for (const c of candidates) {
    let ok = true;
    for (const a of accepted) {
      if (Math.abs(a.frame - c.frame) < minSep) {
        ok = false;
        break;
      }
    }
    if (ok) accepted.push(c);
  }
  accepted.sort((a, b) => a.frame - b.frame);
  let chosen = accepted;
  if (chosen.length > 6000) {
    chosen = [...chosen].sort((a, b) => b.strength - a.strength).slice(0, 6000).sort((a, b) => a.frame - b.frame);
  }

  // The flux peaks when the new syllable is already inside the analysis window,
  // so shift back by half a hop to land on the start of the change.
  const frameTime = (f: number) => (f * hop + frameSize / 2) / sr;
  const peaks: { time: number; strength: number }[] = [];
  for (const c of chosen) {
    const time = Math.min(duration, Math.max(0, frameTime(c.frame) - 0.01));
    peaks.push({ time: Math.round(time * 1000) / 1000, strength: Math.round(c.strength * 1000) / 1000 });
  }
  return peaks;
}
