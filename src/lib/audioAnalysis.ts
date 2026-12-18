import type { AudioAnalysis, SyllablePeak } from '../types';

export interface AnalysisResult extends AudioAnalysis {}

interface WorkerResult {
  waveform: number[];
  waveformRate: number;
  bpm: number | null;
  beats: number[];
  vad: { start: number; end: number }[];
  syllables?: SyllablePeak[];
  analyzedAt: number;
}

/** Decodes compressed audio into PCM. Used once for analysis and once for export when needed. */
export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const Ctor: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) throw new Error('Web Audio is not supported in this browser.');
  const ctx = new Ctor();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    // decodeAudioData detaches the input buffer, which lets the GC reclaim it right after decoding.
    return await ctx.decodeAudioData(arrayBuffer);
  } finally {
    try {
      await ctx.close();
    } catch {
      // ignore close errors
    }
  }
}

export function mixToMono(buffer: AudioBuffer): Float32Array {
  const { numberOfChannels, length } = buffer;
  if (numberOfChannels <= 1) return buffer.getChannelData(0).slice();
  const mono = new Float32Array(length);
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) mono[i] += data[i];
  }
  const scale = 1 / numberOfChannels;
  for (let i = 0; i < length; i++) mono[i] *= scale;
  return mono;
}

/**
 * Runs local analysis in a Web Worker. Memory stays bounded: one mono copy is
 * transferred to the worker and released when it finishes.
 */
export function analyzeAudioBlob(blob: Blob, onProgress?: (progress: number) => void): Promise<AnalysisResult> {
  return new Promise((resolve, reject) => {
    let worker: Worker | null = null;
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (worker) worker.terminate();
      fn();
    };

    (async () => {
      try {
        onProgress?.(0.04);
        const buffer = await decodeAudioBlob(blob);
        const duration = buffer.duration;
        const sampleRate = buffer.sampleRate;
        const mono = mixToMono(buffer);
        // Drop the big AudioBuffer reference before heavy worker work.
        if (mono.length === 0) throw new Error('The audio file has no samples.');

        worker = new Worker(new URL('../workers/analysis.worker.ts', import.meta.url), { type: 'module' });
        const id = Date.now();
        worker.onmessage = (event: MessageEvent) => {
          const msg = event.data as
            | { id: number; type: 'progress'; progress: number }
            | { id: number; type: 'result'; result: WorkerResult }
            | { id: number; type: 'error'; message: string };
          if (msg.id !== id) return;
          if (msg.type === 'progress') {
            onProgress?.(0.05 + msg.progress * 0.95);
          } else if (msg.type === 'result') {
            finish(() => {
              onProgress?.(1);
              resolve({ ...msg.result, duration });
            });
          } else if (msg.type === 'error') {
            finish(() => reject(new Error(msg.message)));
          }
        };
        worker.onerror = (e) => {
          finish(() => reject(new Error(e.message || 'Audio analysis worker crashed.')));
        };
        worker.postMessage({ id, mono, sampleRate, duration }, [mono.buffer]);
      } catch (err) {
        finish(() => reject(err instanceof Error ? err : new Error('Could not read this audio file.')));
      }
    })();
  });
}
