export type SectionType = 'intro' | 'verse' | 'prechorus' | 'chorus' | 'bridge' | 'outro' | 'custom';

export interface Word {
  id: string;
  text: string;
  start: number | null;
  end: number | null;
}

export interface LyricLine {
  id: string;
  text: string;
  start: number | null;
  end: number | null;
  words: Word[];
}

export interface Section {
  id: string;
  type: SectionType;
  label: string;
  lines: LyricLine[];
}

export type AspectRatio = '9:16' | '16:9' | '1:1';
export type BackgroundType = 'solid' | 'image' | 'video';
export type TextAnimation = 'none' | 'fade' | 'rise' | 'pop' | 'slide' | 'typewriter';
export type LineTransition = 'none' | 'fade' | 'slide' | 'zoom';
export type TextAlign = 'left' | 'center' | 'right';
export type SyncMode = 'sentence' | 'word';

export interface StyleSettings {
  templateId: string;
  aspectRatio: AspectRatio;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  textColor: string;
  highlightColor: string;
  posX: number;
  posY: number;
  align: TextAlign;
  backgroundType: BackgroundType;
  backgroundColor: string;
  backgroundAccent: string;
  backgroundBlur: number;
  backgroundOpacity: number;
  textAnimation: TextAnimation;
  lineTransition: LineTransition;
  karaoke: boolean;
  fadeIn: number;
  fadeOut: number;
  showNextLine: boolean;
  uppercase: boolean;
  progressBar: boolean;
  textShadow: boolean;
}

export interface ProjectAudio {
  fileName: string;
  mimeType: string;
  size: number;
  duration: number;
}

export interface VadSegment {
  start: number;
  end: number;
}

/** A syllable-like energy pulse found in the vocal frequency band. Signal analysis only, no AI. */
export interface SyllablePeak {
  /** Onset time in seconds. */
  time: number;
  /** Relative strength, 0..1. */
  strength: number;
}

export interface AudioAnalysis {
  duration: number;
  waveform: number[];
  waveformRate: number;
  bpm: number | null;
  beats: number[];
  vad: VadSegment[];
  /** Vocal-band syllable pulses, sorted by time. Missing in projects analyzed by older versions. */
  syllables?: SyllablePeak[];
  analyzedAt: number;
}

export interface Project {
  schemaVersion: 1;
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  audio: ProjectAudio | null;
  duration: number;
  sections: Section[];
  style: StyleSettings;
  analysis: AudioAnalysis | null;
  syncMode: SyncMode;
}

export interface ProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  createdAt: number;
  duration: number;
  audioName: string | null;
  hasBackground: boolean;
  lineCount: number;
  timedCount: number;
}

export type EditorTab = 'lyrics' | 'sync' | 'style' | 'export';

export type SaveState = 'saved' | 'saving' | 'dirty';

export interface ExportSettings {
  resolution: '720p' | '1080p' | '4k';
  fps: 24 | 30;
}

export interface ExportProgress {
  phase: 'preparing' | 'rendering' | 'finishing';
  progress: number; // 0..1
  detail?: string;
}

export interface ExportResult {
  url: string;
  blob: Blob;
  fileName: string;
  size: number;
  pipeline: 'webcodecs' | 'ffmpeg';
  width: number;
  height: number;
  duration: number;
}
