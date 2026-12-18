import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { ExportProgress, ExportResult, Project } from '../types';
import { decodeAudioBlob } from '../lib/audioAnalysis';
import { ensureFont } from '../lib/fonts';
import { nearestWeight } from '../lib/fonts';
import { sanitizeFileName } from '../lib/projectIO';
import { BackgroundController } from './background';
import { drawFrame } from './render';

export class ExportUnsupportedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ExportUnsupportedError';
  }
}

export function makeAbortError(): DOMException {
  return new DOMException('Export cancelled.', 'AbortError');
}

export function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (typeof err === 'object' && err !== null && (err as { name?: string }).name === 'AbortError')
  );
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw makeAbortError();
}

function levelFor(width: number, height: number): string {
  const maxDim = Math.max(width, height);
  if (maxDim > 1920) return '33'; // level 5.1, enough for 4K30
  if (maxDim > 1280) return '28'; // level 4.0, enough for 1080p30
  return '1f'; // level 3.1, enough for 720p30
}

function videoCodecCandidates(width: number, height: number): string[] {
  const level = levelFor(width, height);
  return [
    `avc1.6400${level}`, // High
    `avc1.4d00${level}`, // Main
    `avc1.4200${level}`, // Baseline
    'avc1.640028',
    'avc1.4d0028',
    'avc1.420028'
  ];
}

export function videoBitrateFor(shortSide: number, fps: number): number {
  const base = shortSide <= 720 ? 4_000_000 : shortSide <= 1080 ? 8_000_000 : 28_000_000;
  return Math.round(base * (fps >= 30 ? 1 : 0.85));
}

export function audioBitrateFor(): number {
  return 192_000;
}

async function findVideoConfig(width: number, height: number, fps: number): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') return null;
  const bitrate = videoBitrateFor(Math.min(width, height), fps);
  for (const codec of videoCodecCandidates(width, height)) {
    const config: VideoEncoderConfig = {
      codec,
      width,
      height,
      bitrate,
      framerate: fps,
      latencyMode: 'quality',
      avc: { format: 'avc' }
    };
    try {
      const support = await VideoEncoder.isConfigSupported(config);
      if (support.supported) return support.config ? { ...config, ...support.config, avc: { format: 'avc' } } : config;
    } catch {
      // try next codec string
    }
  }
  return null;
}

/** Quick check used by the UI to enable or disable 4K on this device. */
export async function checkResolutionSupport(width: number, height: number, fps: number): Promise<boolean> {
  const cfg = await findVideoConfig(width, height, fps);
  return cfg != null && typeof AudioEncoder !== 'undefined';
}

/**
 * Some Chromium builds report AAC as supported but throw "Unsupported codec type"
 * when encoding starts (for example headless builds without proprietary codecs).
 * Encode a tiny silent frame to verify the encoder really works before choosing it.
 */
async function probeAudioEncoder(config: AudioEncoderConfig): Promise<boolean> {
  let outputs = 0;
  let failed = false;
  const encoder = new AudioEncoder({
    output: () => {
      outputs += 1;
    },
    error: () => {
      failed = true;
    }
  });
  try {
    encoder.configure(config);
    const frames = Math.max(480, Math.round(config.sampleRate * 0.05));
    const data = new Float32Array(frames * config.numberOfChannels);
    const audioData = new AudioData({
      format: 'f32-planar',
      sampleRate: config.sampleRate,
      numberOfFrames: frames,
      numberOfChannels: config.numberOfChannels,
      timestamp: 0,
      data
    });
    encoder.encode(audioData);
    audioData.close();
    await encoder.flush();
  } catch {
    failed = true;
  }
  try {
    encoder.close();
  } catch {
    // already closed
  }
  return !failed && outputs > 0;
}

async function findAudioConfig(
  sampleRate: number,
  numberOfChannels: number
): Promise<{ config: AudioEncoderConfig; muxerCodec: 'aac' | 'opus'; sampleRate: number } | null> {
  if (typeof AudioEncoder === 'undefined' || typeof AudioEncoder.isConfigSupported !== 'function') return null;
  const bitrate = audioBitrateFor();
  // Prefer AAC: it plays everywhere (Android, iOS, browsers, editors).
  const aac: AudioEncoderConfig = {
    codec: 'mp4a.40.2',
    sampleRate,
    numberOfChannels,
    bitrate
  };
  try {
    const support = await AudioEncoder.isConfigSupported(aac);
    if (support.supported && (await probeAudioEncoder(aac))) return { config: aac, muxerCodec: 'aac', sampleRate };
  } catch {
    // fall through to Opus
  }
  const opus: AudioEncoderConfig = {
    codec: 'opus',
    sampleRate: 48000,
    numberOfChannels,
    bitrate
  };
  try {
    const support = await AudioEncoder.isConfigSupported(opus);
    if (support.supported && (await probeAudioEncoder(opus))) return { config: opus, muxerCodec: 'opus', sampleRate: 48000 };
  } catch {
    // no audio encoder
  }
  return null;
}

function waitForQueue(encoder: VideoEncoder | AudioEncoder, signal?: AbortSignal, max = 3): Promise<void> {
  if (encoder.encodeQueueSize <= max) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const done = () => {
      cleanup();
      resolve();
    };
    const onAbort = () => {
      cleanup();
      reject(makeAbortError());
    };
    const cleanup = () => {
      encoder.removeEventListener('dequeue', onDequeue);
      signal?.removeEventListener('abort', onAbort);
    };
    const onDequeue = () => {
      if (encoder.encodeQueueSize <= max) done();
    };
    encoder.addEventListener('dequeue', onDequeue);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function resampleTo(buffer: AudioBuffer, sampleRate: number, channels: number): Promise<AudioBuffer> {
  const length = Math.max(1, Math.ceil(buffer.duration * sampleRate));
  const OfflineCtor: typeof OfflineAudioContext | undefined =
    window.OfflineAudioContext ??
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!OfflineCtor) return Promise.resolve(buffer);
  const ctx = new OfflineCtor(channels, length, sampleRate);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start(0);
  return ctx.startRendering();
}

export interface WebCodecsArgs {
  project: Project;
  audioBlob: Blob;
  background: BackgroundController | null;
  width: number;
  height: number;
  fps: number;
  onProgress: (p: ExportProgress) => void;
  signal?: AbortSignal;
}

/**
 * Frame-accurate, on-device MP4 export using WebCodecs (H.264 + AAC/Opus) and mp4-muxer.
 * Runs as fast as the device allows, independent of real time.
 */
export async function exportWithWebCodecs(args: WebCodecsArgs): Promise<ExportResult> {
  const { project, audioBlob, background, width, height, fps, onProgress, signal } = args;
  const report = (phase: ExportProgress['phase'], progress: number, detail?: string) =>
    onProgress({ phase, progress: Math.max(0, Math.min(1, progress)), detail });

  throwIfAborted(signal);
  report('preparing', 0.01, 'Checking encoder support…');
  const videoConfig = await findVideoConfig(width, height, fps);
  if (!videoConfig) throw new ExportUnsupportedError('H.264 encoding is not available in this browser.');
  if (typeof AudioEncoder === 'undefined') throw new ExportUnsupportedError('Audio encoding is not available in this browser.');

  report('preparing', 0.03, 'Loading fonts…');
  const family = project.style.fontFamily;
  await Promise.all([
    ensureFont(family, nearestWeight(family, project.style.fontWeight)),
    ensureFont(family, nearestWeight(family, Math.max(400, project.style.fontWeight - 100)))
  ]);
  throwIfAborted(signal);

  report('preparing', 0.05, 'Decoding audio…');
  let audioBuffer = await decodeAudioBlob(audioBlob);
  throwIfAborted(signal);
  const requestedChannels = Math.min(2, Math.max(1, audioBuffer.numberOfChannels));
  const audioChoice = await findAudioConfig(audioBuffer.sampleRate, requestedChannels);
  if (!audioChoice) {
    audioBuffer = null as unknown as AudioBuffer;
    throw new ExportUnsupportedError('No working AAC or Opus audio encoder is available in this browser.');
  }
  if (audioChoice.sampleRate !== audioBuffer.sampleRate || audioBuffer.numberOfChannels !== requestedChannels) {
    audioBuffer = await resampleTo(audioBuffer, audioChoice.sampleRate, requestedChannels);
    throwIfAborted(signal);
  }
  const duration = project.duration > 0 ? project.duration : audioBuffer.duration;
  if (!(duration > 0)) throw new Error('Nothing to export: the audio has no duration.');

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height, frameRate: fps },
    audio: {
      codec: audioChoice.muxerCodec,
      numberOfChannels: requestedChannels,
      sampleRate: audioChoice.sampleRate
    },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset'
  });

  let encoderFailure: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addVideoChunk(chunk, meta);
      } catch (err) {
        encoderFailure = err instanceof Error ? err : new Error('Video muxing failed.');
      }
    },
    error: (err) => {
      encoderFailure = err instanceof Error ? err : new Error(String(err));
    }
  });
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addAudioChunk(chunk, meta);
      } catch (err) {
        encoderFailure = err instanceof Error ? err : new Error('Audio muxing failed.');
      }
    },
    error: (err) => {
      encoderFailure = err instanceof Error ? err : new Error(String(err));
    }
  });

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Could not create the drawing canvas.');

  let videoStarted = false;
  let audioStarted = false;
  try {
    videoEncoder.configure(videoConfig);
    videoStarted = true;
    audioEncoder.configure(audioChoice.config);
    audioStarted = true;

    // 1. Encode the full song audio up front.
    const sampleRate = audioBuffer.sampleRate;
    const channels = Math.min(requestedChannels, audioBuffer.numberOfChannels);
    if (channels !== requestedChannels) throw new Error('Audio channel setup failed.');
    const channelData: Float32Array[] = [];
    for (let c = 0; c < channels; c++) channelData.push(audioBuffer.getChannelData(c));
    const totalFrames = audioBuffer.length;
    const chunkFrames = Math.round(sampleRate * 0.5);
    report('rendering', 0.08, 'Encoding audio…');
    for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
      throwIfAborted(signal);
      if (encoderFailure) throw encoderFailure;
      const frames = Math.min(chunkFrames, totalFrames - offset);
      const planar = new Float32Array(frames * channels);
      for (let c = 0; c < channels; c++) {
        planar.set(channelData[c].subarray(offset, offset + frames), c * frames);
      }
      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: frames,
        numberOfChannels: channels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar
      });
      audioEncoder.encode(audioData);
      audioData.close();
      await waitForQueue(audioEncoder, signal, 6);
      const audioProgress = Math.min(1, (offset + frames) / totalFrames);
      report('rendering', 0.08 + audioProgress * 0.07, 'Encoding audio…');
    }
    await audioEncoder.flush();
    if (encoderFailure) throw encoderFailure;
    // Release PCM before allocating video frames.
    channelData.length = 0;
    audioBuffer = null as unknown as AudioBuffer;

    // 2. Render and encode every video frame.
    const frameCount = Math.max(1, Math.ceil(duration * fps));
    const frameDurationUs = 1_000_000 / fps;
    const keyEvery = Math.max(1, Math.round(fps * 2));
    let lastReport = 0;
    report('rendering', 0.16, 'Rendering frames…');
    for (let i = 0; i < frameCount; i++) {
      throwIfAborted(signal);
      if (encoderFailure) throw encoderFailure;
      const time = i / fps;
      const bgSource = background ? await background.seek(time) : null;
      throwIfAborted(signal);
      drawFrame(ctx, project, time, bgSource, width, height);
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round(i * frameDurationUs),
        duration: Math.round(frameDurationUs),
        alpha: 'discard'
      });
      videoEncoder.encode(frame, { keyFrame: i % keyEvery === 0 });
      frame.close();
      if (videoEncoder.encodeQueueSize > 4) await waitForQueue(videoEncoder, signal, 2);
      const now = performance.now();
      if (i === frameCount - 1 || now - lastReport > 70) {
        lastReport = now;
        report('rendering', 0.16 + ((i + 1) / frameCount) * 0.8, `Rendering frame ${i + 1} of ${frameCount}`);
      }
      // Yield to the UI thread so the progress bar and cancel button stay responsive.
      if (i % 6 === 0) await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    }

    report('finishing', 0.97, 'Finalizing MP4…');
    await videoEncoder.flush();
    if (encoderFailure) throw encoderFailure;
    throwIfAborted(signal);
    muxer.finalize();
    const buffer = target.buffer;
    if (!buffer || buffer.byteLength === 0) throw new Error('The MP4 encoder produced an empty file.');
    const blob = new Blob([buffer], { type: 'video/mp4' });
    report('finishing', 1, 'Export complete');
    const url = URL.createObjectURL(blob);
    return {
      url,
      blob,
      fileName: `${sanitizeFileName(project.name)}_${Math.min(width, height)}p.mp4`,
      size: blob.size,
      pipeline: 'webcodecs',
      width,
      height,
      duration
    };
  } catch (err) {
    if (videoStarted) {
      try { videoEncoder.close(); } catch { /* ignore */ }
    }
    if (audioStarted) {
      try { audioEncoder.close(); } catch { /* ignore */ }
    }
    throw encoderFailure && !isAbortError(err) ? encoderFailure : err;
  }
}
