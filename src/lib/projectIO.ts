import type { Project, Section, StyleSettings, SyllablePeak } from '../types';
import { DEFAULT_STYLE } from './templates';
import { getMedia, getProject, putAudio, putBackground, saveProject, type MediaRecord } from './db';
import { makeId } from './id';

export const PROJECT_FILE_EXT = '.lsproj';
const BUNDLE_FORMAT = 'lyricsync-project';
const BUNDLE_VERSION = 1;
const MAX_PORTABLE_MEDIA_BYTES = 160 * 1024 * 1024;

function normalizeStyle(raw: Partial<StyleSettings> | undefined): StyleSettings {
  const style = { ...DEFAULT_STYLE, ...(raw ?? {}) };
  return style;
}

/** Fills in missing fields so older or imported projects always open safely. */
export function normalizeProject(raw: Partial<Project>): Project {
  const now = Date.now();
  const sections: Section[] = Array.isArray(raw.sections)
    ? raw.sections.map((section) => ({
        id: section.id ?? makeId('s'),
        type: section.type ?? 'verse',
        label: section.label ?? 'Section',
        lines: Array.isArray(section.lines)
          ? section.lines.map((line) => ({
              id: line.id ?? makeId('l'),
              text: typeof line.text === 'string' ? line.text : '',
              start: typeof line.start === 'number' && Number.isFinite(line.start) ? line.start : null,
              end: typeof line.end === 'number' && Number.isFinite(line.end) ? line.end : null,
              words: Array.isArray(line.words)
                ? line.words.map((w) => ({
                    id: w.id ?? makeId('w'),
                    text: typeof w.text === 'string' ? w.text : '',
                    start: typeof w.start === 'number' && Number.isFinite(w.start) ? w.start : null,
                    end: typeof w.end === 'number' && Number.isFinite(w.end) ? w.end : null
                  }))
                : []
            }))
          : []
      }))
    : [];
  const duration = typeof raw.duration === 'number' && Number.isFinite(raw.duration) ? Math.max(0, raw.duration) : 0;
  const analysis = raw.analysis && Array.isArray(raw.analysis.waveform) && Array.isArray(raw.analysis.beats)
    ? {
        duration: typeof raw.analysis.duration === 'number' ? raw.analysis.duration : duration,
        waveform: raw.analysis.waveform,
        waveformRate: raw.analysis.waveformRate || raw.analysis.waveform.length / Math.max(1, duration),
        bpm: raw.analysis.bpm ?? null,
        beats: raw.analysis.beats,
        vad: Array.isArray(raw.analysis.vad) ? raw.analysis.vad : [],
        syllables: Array.isArray(raw.analysis.syllables)
          ? raw.analysis.syllables
              .filter((p): p is SyllablePeak => !!p && typeof p.time === 'number' && Number.isFinite(p.time))
              .map((p) => ({
                time: Math.max(0, p.time),
                strength: typeof p.strength === 'number' && Number.isFinite(p.strength) ? Math.min(1, Math.max(0, p.strength)) : 0.5
              }))
          : [],
        analyzedAt: raw.analysis.analyzedAt ?? 0
      }
    : null;
  const audio = raw.audio && typeof raw.audio.fileName === 'string'
    ? {
        fileName: raw.audio.fileName,
        mimeType: raw.audio.mimeType ?? 'audio/mpeg',
        size: raw.audio.size ?? 0,
        duration: raw.audio.duration ?? duration
      }
    : null;
  return {
    schemaVersion: 1,
    id: typeof raw.id === 'string' && raw.id ? raw.id : makeId('p'),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : 'Untitled Lyric Video',
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : now,
    audio,
    duration,
    sections,
    style: normalizeStyle(raw.style),
    analysis,
    syncMode: raw.syncMode === 'word' ? 'word' : 'sentence'
  };
}

export function sanitizeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'lyricsync-video';
}

export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Could not read media for export.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, type: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: type || 'application/octet-stream' });
}

interface PortableMedia {
  name: string;
  type: string;
  data: string;
}

interface ProjectBundle {
  format: string;
  version: number;
  exportedAt: number;
  app: string;
  project: Project;
  media?: { audio?: PortableMedia; background?: PortableMedia };
}

/** Writes a portable project file that includes the song and background so it opens on another device. */
export async function exportProjectFile(project: Project): Promise<void> {
  const media = await getMedia(project.id);
  const bundle: ProjectBundle = {
    format: BUNDLE_FORMAT,
    version: BUNDLE_VERSION,
    exportedAt: Date.now(),
    app: 'LyricSync Studio',
    project: { ...project, updatedAt: Date.now() }
  };
  if (media?.audio || media?.background) {
    bundle.media = {};
    if (media.audio) {
      if (media.audio.size > MAX_PORTABLE_MEDIA_BYTES) {
        throw new Error('The song is larger than 160 MB, so it cannot be packed into a project file. Use Duplicate on this device instead.');
      }
      bundle.media.audio = {
        name: project.audio?.fileName ?? 'audio',
        type: media.audio.type || project.audio?.mimeType || 'audio/mpeg',
        data: await blobToBase64(media.audio)
      };
    }
    if (media.background) {
      if (media.background.size > MAX_PORTABLE_MEDIA_BYTES) {
        throw new Error('The background file is larger than 160 MB and cannot be packed into a project file.');
      }
      bundle.media.background = {
        name: 'background',
        type: media.background.type || 'application/octet-stream',
        data: await blobToBase64(media.background)
      };
    }
  }
  const blob = new Blob([JSON.stringify(bundle)], { type: 'application/json' });
  downloadBlob(blob, `${sanitizeFileName(project.name)}${PROJECT_FILE_EXT}`);
}

/** Reads a project file, stores its media and project, and returns the opened project. */
export async function importProjectFile(file: File): Promise<Project> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    throw new Error('This is not a valid LyricSync project file.');
  }
  const bundle = parsed as Partial<ProjectBundle> & { project?: Partial<Project> };
  // Also accept a bare project JSON for convenience.
  const rawProject = bundle && bundle.format === BUNDLE_FORMAT ? bundle.project : (parsed as Partial<Project>);
  if (!rawProject || typeof rawProject !== 'object' || !Array.isArray(rawProject.sections)) {
    throw new Error('This is not a valid LyricSync project file.');
  }
  const project = normalizeProject(rawProject);
  const existing = await getProject(project.id);
  if (existing) {
    project.id = makeId('p');
    project.name = `${project.name} (Imported)`;
  }
  project.updatedAt = Date.now();
  if (bundle && bundle.format === BUNDLE_FORMAT && bundle.media) {
    const mediaRec: MediaRecord = { key: `media:${project.id}`, audio: null, background: null };
    if (bundle.media.audio?.data) {
      mediaRec.audio = base64ToBlob(bundle.media.audio.data, bundle.media.audio.type);
    }
    if (bundle.media.background?.data) {
      mediaRec.background = base64ToBlob(bundle.media.background.data, bundle.media.background.type);
    }
    if (mediaRec.audio || mediaRec.background) await replaceMedia(mediaRec);
  }
  await saveProject(project);
  return project;
}

async function replaceMedia(rec: MediaRecord): Promise<void> {
  const projectId = rec.key.replace('media:', '');
  if (rec.audio) await putAudio(projectId, rec.audio);
  if (rec.background) await putBackground(projectId, rec.background);
}

/** Copies a project and its media under a new id. */
export async function duplicateProject(project: Project): Promise<Project> {
  const now = Date.now();
  const copy: Project = structuredClone(project);
  copy.id = makeId('p');
  copy.name = `${project.name} Copy`;
  copy.createdAt = now;
  copy.updatedAt = now;
  const media = await getMedia(project.id);
  if (media) {
    if (media.audio) await putAudio(copy.id, media.audio);
    if (media.background) await putBackground(copy.id, media.background);
  }
  await saveProject(copy);
  return copy;
}
