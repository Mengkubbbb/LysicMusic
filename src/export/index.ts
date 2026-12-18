import type { ExportProgress, ExportResult, ExportSettings, Project } from '../types';
import { BackgroundController } from './background';
import { canvasDimensions } from './render';
import { exportWithWebCodecs, ExportUnsupportedError, isAbortError } from './webcodecs';
import { exportWithFallback } from './ffmpegFallback';

export interface ExportArgs {
  project: Project;
  audioBlob: Blob;
  audioUrl: string;
  backgroundUrl: string | null;
  backgroundKind: 'image' | 'video' | null;
  settings: ExportSettings;
  onProgress: (p: ExportProgress) => void;
  signal?: AbortSignal;
}

export function shortSideFor(resolution: ExportSettings['resolution']): number {
  if (resolution === '720p') return 720;
  if (resolution === '4k') return 2160;
  return 1080;
}

export function estimateFileSize(project: Project, settings: ExportSettings): number {
  const short = shortSideFor(settings.resolution);
  const videoRate = short <= 720 ? 4_000_000 : short <= 1080 ? 8_000_000 : 28_000_000;
  const fpsFactor = settings.fps >= 30 ? 1 : 0.85;
  const audioRate = 192_000;
  return ((videoRate * fpsFactor + audioRate) / 8) * Math.max(0, project.duration);
}

/**
 * Picks the best local pipeline:
 * 1. WebCodecs H.264 + AAC/Opus into MP4 (fast, frame-accurate).
 * 2. MediaRecorder + FFmpeg.wasm fallback when WebCodecs is unavailable or fails.
 */
export async function exportProjectVideo(args: ExportArgs): Promise<ExportResult> {
  const { project, settings, onProgress, signal } = args;
  const short = shortSideFor(settings.resolution);
  const size = canvasDimensions(project.style.aspectRatio, short);
  const fps = settings.fps;

  const background = new BackgroundController();
  try {
    await background.load(args.backgroundUrl, args.backgroundKind);
    if (signal?.aborted) throw new DOMException('Export cancelled.', 'AbortError');

    let webCodecsError: unknown = null;
    try {
      return await exportWithWebCodecs({
        project,
        audioBlob: args.audioBlob,
        background,
        width: size.width,
        height: size.height,
        fps,
        onProgress,
        signal
      });
    } catch (err) {
      if (isAbortError(err)) throw err;
      webCodecsError = err;
      console.warn('[export] WebCodecs MP4 pipeline failed, trying FFmpeg fallback:', err);
      if (!(err instanceof ExportUnsupportedError)) {
        // A real encoder failure can leave partial state; fall through to the fallback anyway.
      }
    }

    try {
      return await exportWithFallback({
        project,
        audioUrl: args.audioUrl,
        background,
        width: size.width,
        height: size.height,
        fps,
        onProgress,
        signal
      });
    } catch (err) {
      if (isAbortError(err)) throw err;
      const primary = webCodecsError instanceof Error ? webCodecsError.message : '';
      const fallback = err instanceof Error ? err.message : 'Fallback export failed.';
      throw new Error(primary ? `${fallback} (Fast encoder: ${primary})` : fallback);
    }
  } finally {
    background.dispose();
  }
}
