import { create } from 'zustand';
import { clamp } from '../lib/time';

export type LoopPreset = 'off' | 'all' | 'selection';

interface PlayerState {
  url: string | null;
  duration: number;
  currentTime: number;
  playing: boolean;
  ready: boolean;
  rate: number;
  loopEnabled: boolean;
  loopA: number | null;
  loopB: number | null;
  snapEnabled: boolean;
  error: string | null;
}

export const usePlayer = create<PlayerState>(() => ({
  url: null,
  duration: 0,
  currentTime: 0,
  playing: false,
  ready: false,
  rate: 1,
  loopEnabled: false,
  loopA: null,
  loopB: null,
  snapEnabled: true,
  error: null
}));

const audio = new Audio();
audio.preload = 'auto';
audio.setAttribute('playsinline', '');
(audio as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;

let loadSeq = 0;
let rafId = 0;
let waitingForLoad = false;

function setState(patch: Partial<PlayerState>) {
  usePlayer.setState(patch);
}

function tick() {
  rafId = 0;
  if (audio.paused) return;
  const state = usePlayer.getState();
  let t = audio.currentTime;
  if (state.loopEnabled && state.loopB != null) {
    const a = clamp(state.loopA ?? 0, 0, Math.max(0, state.loopB - 0.05));
    if (t >= state.loopB - 0.005 || t < a - 0.25) {
      audio.currentTime = a;
      t = a;
    }
  }
  setState({ currentTime: t });
  rafId = requestAnimationFrame(tick);
}

function startClock() {
  if (!rafId) rafId = requestAnimationFrame(tick);
}

audio.addEventListener('loadedmetadata', () => {
  const d = Number.isFinite(audio.duration) ? audio.duration : 0;
  setState({ duration: d, ready: d > 0 });
  if (waitingForLoad) {
    waitingForLoad = false;
  }
});
audio.addEventListener('durationchange', () => {
  if (Number.isFinite(audio.duration) && audio.duration > 0) {
    const prev = usePlayer.getState();
    setState({ duration: audio.duration, ready: true });
    if (prev.url === audio.src && prev.currentTime > audio.duration) setState({ currentTime: audio.duration });
  }
});
audio.addEventListener('canplay', () => setState({ ready: true }));
audio.addEventListener('play', () => {
  setState({ playing: true, error: null });
  startClock();
});
audio.addEventListener('pause', () => {
  setState({ playing: false, currentTime: audio.currentTime });
});
audio.addEventListener('ended', () => {
  const s = usePlayer.getState();
  if (s.loopEnabled) {
    const a = clamp(s.loopA ?? 0, 0, Math.max(0, audio.duration - 0.05));
    const end = s.loopB ?? audio.duration;
    if (a < end - 0.05) {
      audio.currentTime = a;
      void audio.play().catch(() => setState({ playing: false }));
      return;
    }
  }
  setState({ playing: false, currentTime: audio.duration || s.currentTime });
});
audio.addEventListener('error', () => {
  if (!audio.src) return;
  setState({ playing: false, ready: false, error: 'This audio file could not be played. Try MP3, M4A, WAV or OGG.' });
  waitingForLoad = false;
});
audio.addEventListener('ratechange', () => setState({ rate: audio.playbackRate }));

/** Loads an object URL into the single shared audio element and resolves when metadata is ready. */
export function loadAudioUrl(url: string): Promise<number> {
  const seq = ++loadSeq;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  setState({
    url,
    duration: 0,
    currentTime: 0,
    playing: false,
    ready: false,
    rate: 1,
    loopEnabled: false,
    loopA: null,
    loopB: null,
    error: null
  });
  audio.src = url;
  audio.playbackRate = 1;
  audio.load();
  waitingForLoad = true;

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      if (seq === loadSeq) {
        setState({ error: 'Audio is taking too long to load.' });
        reject(new Error('Audio is taking too long to load.'));
      }
    }, 15000);
    const onMeta = () => {
      if (seq !== loadSeq) return;
      cleanup();
      const d = Number.isFinite(audio.duration) ? audio.duration : 0;
      setState({ duration: d, ready: true });
      resolve(d);
    };
    const onError = () => {
      if (seq !== loadSeq) return;
      cleanup();
      setState({ error: 'This audio file could not be played. Try MP3, M4A, WAV or OGG.' });
      reject(new Error('This audio file could not be played.'));
    };
    const cleanup = () => {
      window.clearTimeout(timeout);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('error', onError);
    };
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('error', onError);
    if (audio.readyState >= 1) onMeta();
  });
}

export function unloadAudio(): void {
  loadSeq += 1;
  waitingForLoad = false;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
  setState({
    url: null,
    duration: 0,
    currentTime: 0,
    playing: false,
    ready: false,
    rate: 1,
    loopEnabled: false,
    loopA: null,
    loopB: null,
    error: null
  });
}

export async function playAudio(): Promise<void> {
  const s = usePlayer.getState();
  if (!s.url) return;
  const dur = Number.isFinite(audio.duration) ? audio.duration : s.duration;
  if (s.loopEnabled) {
    const a = s.loopA ?? 0;
    const b = s.loopB ?? dur;
    if (audio.currentTime >= b - 0.03 || audio.currentTime < a - 0.2) {
      audio.currentTime = clamp(a, 0, Math.max(0, dur - 0.02));
    }
  } else if (audio.currentTime >= dur - 0.03 && dur > 0) {
    audio.currentTime = 0;
  }
  try {
    await audio.play();
  } catch (err) {
    const message = err instanceof Error && err.name === 'NotAllowedError' ? 'Tap play again to allow audio playback.' : 'Audio playback failed.';
    setState({ playing: false, error: message });
  }
}

export function pauseAudio(): void {
  audio.pause();
}

export function toggleAudio(): void {
  if (usePlayer.getState().playing) pauseAudio();
  else void playAudio();
}

export function seekAudio(time: number): void {
  const s = usePlayer.getState();
  const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : s.duration;
  const t = clamp(time, 0, dur || 0);
  try {
    audio.currentTime = t;
  } catch {
    // Some browsers reject seeks before metadata; the state still reflects the target.
  }
  setState({ currentTime: t });
}

export function seekBy(delta: number): void {
  seekAudio(usePlayer.getState().currentTime + delta);
}

export function setPlaybackRate(rate: number): void {
  const r = clamp(rate, 0.25, 2);
  audio.playbackRate = r;
  audio.defaultPlaybackRate = r;
  setState({ rate: r });
}

export function setLoop(patch: Partial<Pick<PlayerState, 'loopEnabled' | 'loopA' | 'loopB'>>): void {
  const s = usePlayer.getState();
  let loopA = patch.loopA !== undefined ? patch.loopA : s.loopA;
  let loopB = patch.loopB !== undefined ? patch.loopB : s.loopB;
  if (loopA != null && loopB != null && loopB <= loopA + 0.05) {
    if (patch.loopA !== undefined) loopB = null;
    else loopA = null;
  }
  setState({ ...patch, loopA, loopB });
}

export function clearLoop(): void {
  setState({ loopEnabled: false, loopA: null, loopB: null });
}

export function setSnapEnabled(enabled: boolean): void {
  setState({ snapEnabled: enabled });
}

/** Current audio clock in seconds. Reads the media element directly for accurate tap timing. */
export function getAudioTime(): number {
  if (!audio.src) return usePlayer.getState().currentTime;
  return Number.isFinite(audio.currentTime) ? audio.currentTime : usePlayer.getState().currentTime;
}

export function getAudioDuration(): number {
  return Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : usePlayer.getState().duration;
}

/** Used by the real-time fallback exporter to route audio into a MediaStream. */
export function getAudioElement(): HTMLAudioElement {
  return audio;
}
