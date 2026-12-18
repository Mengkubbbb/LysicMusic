import { create } from 'zustand';
import { getAudioBlob, getMedia, putAudio, putBackground } from '../lib/db';
import { loadAudioUrl, unloadAudio } from '../audio/player';
import { analyzeAudioBlob } from '../lib/audioAnalysis';
import { useEditor } from './editorStore';
import type { Project } from '../types';

interface MediaState {
  audioUrl: string | null;
  bgUrl: string | null;
  bgKind: 'image' | 'video' | null;
  hasBg: boolean;
  status: 'idle' | 'loading' | 'ready' | 'error';
  error: string | null;
  analysisStatus: 'idle' | 'running' | 'done' | 'error';
  analysisProgress: number;
  analysisError: string | null;
}

export const useMedia = create<MediaState>(() => ({
  audioUrl: null,
  bgUrl: null,
  bgKind: null,
  hasBg: false,
  status: 'idle',
  error: null,
  analysisStatus: 'idle',
  analysisProgress: 0,
  analysisError: null
}));

let bgObjectUrl: string | null = null;
let analysisSeq = 0;

function revokeBg() {
  if (bgObjectUrl) {
    URL.revokeObjectURL(bgObjectUrl);
    bgObjectUrl = null;
  }
}

/** Loads the audio and background blobs of a project from IndexedDB and prepares playback. */
export async function activateProjectMedia(project: Project): Promise<{ duration: number }> {
  revokeBg();
  unloadAudio();
  analysisSeq += 1;
  useMedia.setState({
    audioUrl: null,
    bgUrl: null,
    bgKind: null,
    hasBg: false,
    status: 'loading',
    error: null,
    analysisStatus: project.analysis ? 'done' : 'idle',
    analysisProgress: project.analysis ? 1 : 0,
    analysisError: null
  });
  let duration = 0;
  let error: string | null = null;
  try {
    const media = await getMedia(project.id);
    if (media?.background) {
      bgObjectUrl = URL.createObjectURL(media.background);
      const kind = media.background.type.startsWith('video') ? 'video' : 'image';
      useMedia.setState({ bgUrl: bgObjectUrl, bgKind: kind, hasBg: true });
    }
    if (media?.audio) {
      const url = URL.createObjectURL(media.audio);
      useMedia.setState({ audioUrl: url });
      try {
        duration = await loadAudioUrl(url);
      } catch (err) {
        error = err instanceof Error ? err.message : 'Could not load the audio.';
      }
    } else if (project.audio) {
      error = 'The audio file for this project is missing from local storage. Import the song again.';
    }
    useMedia.setState({ status: error ? 'error' : 'ready', error });
  } catch (err) {
    error = err instanceof Error ? err.message : 'Could not open local project media.';
    useMedia.setState({ status: 'error', error });
  }
  return { duration };
}

/** Unloads playback and frees object URLs when leaving the editor. */
export function deactivateProjectMedia(): void {
  analysisSeq += 1;
  unloadAudio();
  revokeBg();
  useMedia.setState({
    audioUrl: null,
    bgUrl: null,
    bgKind: null,
    hasBg: false,
    status: 'idle',
    error: null,
    analysisStatus: 'idle',
    analysisProgress: 0,
    analysisError: null
  });
}

/** Stores a new audio blob for a project (does not load it into the player). */
export async function storeAudio(projectId: string, blob: Blob): Promise<void> {
  await putAudio(projectId, blob);
}

export async function storeBackground(projectId: string, blob: Blob | null): Promise<void> {
  await putBackground(projectId, blob);
  revokeBg();
  if (blob) {
    bgObjectUrl = URL.createObjectURL(blob);
    useMedia.setState({
      bgUrl: bgObjectUrl,
      bgKind: blob.type.startsWith('video') ? 'video' : 'image',
      hasBg: true
    });
  } else {
    useMedia.setState({ bgUrl: null, bgKind: null, hasBg: false });
  }
}

/**
 * Runs waveform, beat and activity analysis on a project's stored song in a Web Worker
 * and saves the result into the project. Safe to leave while editing; stale runs are ignored.
 */
export async function runProjectAnalysis(projectId: string): Promise<boolean> {
  const seq = ++analysisSeq;
  useMedia.setState({ analysisStatus: 'running', analysisProgress: 0, analysisError: null });
  try {
    const blob = await getAudioBlob(projectId);
    if (!blob) throw new Error('No audio file is stored for this project.');
    const result = await analyzeAudioBlob(blob, (progress) => {
      if (seq !== analysisSeq) return;
      // Reserve the final 2% for saving the result.
      useMedia.setState({ analysisProgress: Math.min(0.98, progress) });
    });
    if (seq !== analysisSeq) return false;
    const editor = useEditor.getState();
    if (!editor.project || editor.project.id !== projectId) return false;
    editor.update((draft) => {
      draft.analysis = result;
    }, { history: false });
    useMedia.setState({ analysisStatus: 'done', analysisProgress: 1, analysisError: null });
    return true;
  } catch (err) {
    if (seq !== analysisSeq) return false;
    const message = err instanceof Error ? err.message : 'Audio analysis failed.';
    useMedia.setState({ analysisStatus: 'error', analysisError: message, analysisProgress: 0 });
    return false;
  }
}

/** Reloads audio URL after replacing a project's song. */
export async function reloadAudioFromStore(projectId: string): Promise<number> {
  const media = await getMedia(projectId);
  const previous = useMedia.getState().audioUrl;
  if (previous) URL.revokeObjectURL(previous);
  if (!media?.audio) {
    useMedia.setState({ audioUrl: null });
    unloadAudio();
    return 0;
  }
  const url = URL.createObjectURL(media.audio);
  useMedia.setState({ audioUrl: url });
  return loadAudioUrl(url);
}
