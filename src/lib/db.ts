import type { Project, ProjectSummary } from '../types';
import { countLines } from './lyrics';

const DB_NAME = 'lyricsync-studio';
const DB_VERSION = 1;
const PROJECTS = 'projects';
const MEDIA = 'media';

export interface MediaRecord {
  key: string;
  audio: Blob | null;
  background: Blob | null;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(MEDIA)) db.createObjectStore(MEDIA, { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Could not open local database.'));
    req.onblocked = () => reject(new Error('Local database is blocked by another tab.'));
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Local database write failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('Local database write was aborted.'));
  });
}

function reqDone<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Local database request failed.'));
  });
}

export async function listProjects(): Promise<Project[]> {
  const db = await openDB();
  const tx = db.transaction(PROJECTS, 'readonly');
  const all = await reqDone(tx.objectStore(PROJECTS).getAll() as IDBRequest<Project[]>);
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id: string): Promise<Project | null> {
  const db = await openDB();
  const tx = db.transaction(PROJECTS, 'readonly');
  const project = await reqDone(tx.objectStore(PROJECTS).get(id) as IDBRequest<Project | undefined>);
  return project ?? null;
}

export async function saveProject(project: Project): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(PROJECTS, 'readwrite');
  tx.objectStore(PROJECTS).put(project);
  await txDone(tx);
}

export async function deleteProject(id: string): Promise<void> {
  const db = await openDB();
  const tx = db.transaction([PROJECTS, MEDIA], 'readwrite');
  tx.objectStore(PROJECTS).delete(id);
  tx.objectStore(MEDIA).delete(mediaKey(id));
  await txDone(tx);
}

export async function getMedia(projectId: string): Promise<MediaRecord | null> {
  const db = await openDB();
  const tx = db.transaction(MEDIA, 'readonly');
  const rec = await reqDone(tx.objectStore(MEDIA).get(mediaKey(projectId)) as IDBRequest<MediaRecord | undefined>);
  return rec ?? null;
}

export async function putAudio(projectId: string, audio: Blob | null): Promise<void> {
  await updateMedia(projectId, { audio });
}

export async function putBackground(projectId: string, background: Blob | null): Promise<void> {
  await updateMedia(projectId, { background });
}

async function updateMedia(projectId: string, patch: Partial<Pick<MediaRecord, 'audio' | 'background'>>): Promise<void> {
  const db = await openDB();
  const tx = db.transaction(MEDIA, 'readwrite');
  const store = tx.objectStore(MEDIA);
  const key = mediaKey(projectId);
  const existing = (await reqDone(store.get(key) as IDBRequest<MediaRecord | undefined>)) ?? {
    key,
    audio: null,
    background: null
  };
  const next: MediaRecord = {
    key,
    audio: patch.audio !== undefined ? patch.audio : existing.audio,
    background: patch.background !== undefined ? patch.background : existing.background
  };
  store.put(next);
  await txDone(tx);
}

const mediaKey = (projectId: string) => `media:${projectId}`;

export async function getAudioBlob(projectId: string): Promise<Blob | null> {
  return (await getMedia(projectId))?.audio ?? null;
}

export async function getBackgroundBlob(projectId: string): Promise<Blob | null> {
  return (await getMedia(projectId))?.background ?? null;
}

export function summarizeProject(project: Project, hasBackground: boolean): ProjectSummary {
  const counts = countLines(project);
  return {
    id: project.id,
    name: project.name,
    updatedAt: project.updatedAt,
    createdAt: project.createdAt,
    duration: project.duration,
    audioName: project.audio?.fileName ?? null,
    hasBackground,
    lineCount: counts.total,
    timedCount: counts.timed
  };
}

/** Rough storage usage for the dashboard. */
export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      return { usage: est.usage ?? 0, quota: est.quota ?? 0 };
    }
  } catch {
    // ignore
  }
  return null;
}
