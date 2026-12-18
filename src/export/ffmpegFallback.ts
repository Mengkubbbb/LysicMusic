import ffmpegWorkerUrl from '@ffmpeg/ffmpeg/worker?worker&url';
import type { ExportProgress, ExportResult, Project } from '../types';
import { sanitizeFileName } from '../lib/projectIO';
import { BackgroundController } from './background';
import { drawFrame } from './render';
import { videoBitrateFor, audioBitrateFor, makeAbortError, isAbortError } from './webcodecs';

export interface FallbackArgs {
  project: Project;
  audioUrl: string;
  background: BackgroundController | null;
  width: number;
  height: number;
  fps: number;
  onProgress: (p: ExportProgress) => void;
  signal?: AbortSignal;
}

const MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm'
];

function pickMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const mime of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // continue
    }
  }
  return '';
}

async function toBlobURL(url: string, mimeType: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status}).`);
  const buf = await res.arrayBuffer();
  return URL.createObjectURL(new Blob([buf], { type: mimeType }));
}

/** Real-time canvas/audio recording used only when WebCodecs MP4 export is not available. */
async function recordRealtime(args: FallbackArgs, mime: string): Promise<Blob> {
  const { project, audioUrl, background, width, height, fps, onProgress, signal } = args;
  const duration = project.duration;
  if (!(duration > 0)) throw new Error('Nothing to export: the audio has no duration.');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Could not create the drawing canvas.');

  const audio = new Audio(audioUrl);
  audio.preload = 'auto';
  audio.setAttribute('playsinline', '');
  (audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;

  const AudioCtor: typeof AudioContext | undefined =
    window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) throw new Error('Web Audio is not available for audio capture.');
  const audioCtx = new AudioCtor();
  let source: MediaElementAudioSourceNode | null = null;
  let dest: MediaStreamAudioDestinationNode | null = null;
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let rafId = 0;
  let onAbort: (() => void) | null = null;

  const cleanup = () => {
    if (rafId) cancelAnimationFrame(rafId);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
    try {
      if (recorder && recorder.state !== 'inactive') recorder.stop();
    } catch {
      // ignore
    }
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    stream?.getTracks().forEach((track) => track.stop());
    try { source?.disconnect(); } catch { /* ignore */ }
    try { dest?.disconnect(); } catch { /* ignore */ }
    void audioCtx.close().catch(() => undefined);
  };

  try {
    if (audioCtx.state === 'suspended') await audioCtx.resume();
    source = audioCtx.createMediaElementSource(audio);
    dest = audioCtx.createMediaStreamDestination();
    source.connect(dest);
    // Keep local monitoring so the user hears the song while it records.
    source.connect(audioCtx.destination);

    stream = canvas.captureStream(fps);
    for (const track of dest.stream.getAudioTracks()) stream.addTrack(track);

    recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: videoBitrateFor(Math.min(width, height), fps),
      audioBitsPerSecond: audioBitrateFor()
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };
    const recording = new Promise<Blob>((resolve, reject) => {
      recorder!.onstop = () => resolve(new Blob(chunks, { type: mime }));
      recorder!.onerror = () => reject(new Error('The browser could not record the video.'));
    });

    if (signal?.aborted) throw makeAbortError();

    // Start playback first so the recorder's clock matches the song clock.
    await new Promise<void>((resolve, reject) => {
      const onPlaying = () => {
        cleanupListeners();
        resolve();
      };
      const onError = () => {
        cleanupListeners();
        reject(new Error('Could not play the song for recording.'));
      };
      const cleanupListeners = () => {
        audio.removeEventListener('playing', onPlaying);
        audio.removeEventListener('error', onError);
      };
      audio.addEventListener('playing', onPlaying);
      audio.addEventListener('error', onError);
      audio.currentTime = 0;
      audio.play().catch((err) => {
        cleanupListeners();
        reject(err instanceof Error ? err : new Error('Audio playback failed.'));
      });
    });
    if (signal?.aborted) throw makeAbortError();
    onProgress({ phase: 'rendering', progress: 0.02, detail: 'Recording in real time…' });

    recorder.start(500);
    const draw = () => {
      const t = Math.min(audio.currentTime, duration);
      background?.sync(t, true, 1);
      drawFrame(ctx, project, t, background?.getSource() ?? null, width, height);
      onProgress({
        phase: 'rendering',
        progress: Math.min(0.55, 0.02 + (t / duration) * 0.53),
        detail: 'Recording in real time…'
      });
      if (!audio.ended && !signal?.aborted) rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);

    await new Promise<void>((resolve) => {
      let settled = false;
      let safety = 0;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearInterval(safety);
        signal?.removeEventListener('abort', abortFn);
        resolve();
      };
      const stopRecorder = () => {
        try {
          if (recorder && recorder.state !== 'inactive') recorder.stop();
          else finish();
        } catch {
          finish();
        }
      };
      const abortFn = () => stopRecorder();
      onAbort = abortFn;
      signal?.addEventListener('abort', abortFn, { once: true });
      audio.addEventListener('ended', () => window.setTimeout(stopRecorder, 160), { once: true });
      recorder!.addEventListener('stop', finish, { once: true });
      recorder!.addEventListener('error', finish, { once: true });
      // Safety net if the ended event is missed on a slow device.
      safety = window.setInterval(() => {
        if (audio.ended) stopRecorder();
      }, 300);
    });

    const blob = await recording;
    if (signal?.aborted) throw makeAbortError();
    if (blob.size === 0) throw new Error('The browser recorded an empty video.');
    return blob;
  } finally {
    cleanup();
  }
}

/**
 * Fallback export: record canvas + song with MediaRecorder, then transcode to MP4
 * with the bundled single-thread FFmpeg.wasm core. No CDN or cloud service is used.
 */
export async function exportWithFallback(args: FallbackArgs): Promise<ExportResult> {
  const { project, width, height, onProgress, signal } = args;
  const mime = pickMime();
  if (!mime) {
    throw new Error('This browser supports neither WebCodecs MP4 encoding nor local video recording. Try the latest Chrome or Edge.');
  }
  onProgress({ phase: 'preparing', progress: 0.01, detail: 'Preparing fallback recorder…' });

  const recorded = await recordRealtime(args, mime);
  if (signal?.aborted) throw makeAbortError();
  onProgress({ phase: 'finishing', progress: 0.56, detail: 'Loading FFmpeg engine…' });

  const { FFmpeg } = await import('@ffmpeg/ffmpeg');
  const ffmpeg = new FFmpeg();
  let coreUrl = '';
  let wasmUrl = '';
  let finished = false;
  try {
    const base = import.meta.env.BASE_URL;
    coreUrl = await toBlobURL(`${base}ffmpeg/ffmpeg-core.js`, 'text/javascript');
    wasmUrl = await toBlobURL(`${base}ffmpeg/ffmpeg-core.wasm`, 'application/wasm');
    if (signal?.aborted) throw makeAbortError();

    ffmpeg.on('progress', ({ progress }) => {
      if (Number.isFinite(progress) && progress > 0) {
        onProgress({
          phase: 'finishing',
          progress: 0.6 + Math.min(1, progress) * 0.39,
          detail: 'Encoding MP4 with FFmpeg…'
        });
      }
    });

    await ffmpeg.load({
      coreURL: coreUrl,
      wasmURL: wasmUrl,
      classWorkerURL: ffmpegWorkerUrl
    });
    if (signal?.aborted) throw makeAbortError();
    onProgress({ phase: 'finishing', progress: 0.6, detail: 'Encoding MP4 with FFmpeg…' });

    await ffmpeg.writeFile('input.webm', new Uint8Array(await recorded.arrayBuffer()));
    const exitCode = await ffmpeg.exec(
      [
        '-i', 'input.webm',
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '22',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac',
        '-b:a', '192k',
        '-movflags', '+faststart',
        'output.mp4'
      ],
      undefined,
      { signal }
    );
    if (signal?.aborted) throw makeAbortError();
    if (exitCode !== 0) throw new Error('FFmpeg could not convert the recording to MP4.');
    const data = await ffmpeg.readFile('output.mp4');
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const blob = new Blob([copy.buffer], { type: 'video/mp4' });
    if (blob.size === 0) throw new Error('FFmpeg produced an empty MP4 file.');
    onProgress({ phase: 'finishing', progress: 1, detail: 'Export complete' });
    const url = URL.createObjectURL(blob);
    finished = true;
    return {
      url,
      blob,
      fileName: `${sanitizeFileName(project.name)}_${Math.min(width, height)}p.mp4`,
      size: blob.size,
      pipeline: 'ffmpeg',
      width,
      height,
      duration: project.duration
    };
  } catch (err) {
    if (isAbortError(err) || signal?.aborted) throw makeAbortError();
    const message = err instanceof Error ? err.message : 'Fallback export failed.';
    throw new Error(
      `${message} The fallback exporter needs the local FFmpeg engine (public/ffmpeg) and a Chromium-based browser.`
    );
  } finally {
    if (!finished) {
      try { ffmpeg.terminate(); } catch { /* ignore */ }
    }
    if (coreUrl) URL.revokeObjectURL(coreUrl);
    if (wasmUrl) URL.revokeObjectURL(wasmUrl);
  }
}
