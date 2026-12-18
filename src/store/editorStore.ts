import { create } from 'zustand';
import type { EditorTab, Project, SaveState } from '../types';
import { findLine } from '../lib/lyrics';
import { hasValidTiming } from '../lib/lyrics';

interface CoalesceState {
  key: string;
  at: number;
}

export interface UpdateOptions {
  /** Add an undo step. Defaults to true. */
  history?: boolean;
  /** Consecutive updates with the same key within 1.2s share one undo step. */
  coalesce?: string;
}

interface EditorStore {
  project: Project | null;
  screen: 'home' | 'editor';
  tab: EditorTab;
  selectedLineId: string | null;
  selectedWordId: string | null;
  past: Project[];
  future: Project[];
  saveState: SaveState;
  lastCoalesce: CoalesceState | null;

  openEditor: (project: Project, tab?: EditorTab) => void;
  closeEditor: () => void;
  setTab: (tab: EditorTab) => void;
  selectLine: (lineId: string | null) => void;
  selectWord: (lineId: string, wordId: string | null) => void;
  update: (mutator: (draft: Project) => void, options?: UpdateOptions) => void;
  undo: () => void;
  redo: () => void;
  setSaveState: (state: SaveState) => void;
  replaceProject: (project: Project) => void;
}

const MAX_HISTORY = 40;
let coalesceSeq = 0;

function firstLineId(project: Project | null): string | null {
  if (!project) return null;
  for (const section of project.sections) {
    if (section.lines.length > 0) return section.lines[0].id;
  }
  return null;
}

/** Chooses a practical starting tab when a project is reopened. */
export function defaultTabFor(project: Project): EditorTab {
  if (!project.audio) return 'lyrics';
  const lines = project.sections.flatMap((s) => s.lines).filter((l) => l.text.trim());
  if (lines.length === 0) return 'lyrics';
  return lines.some(hasValidTiming) ? 'sync' : 'lyrics';
}

export const useEditor = create<EditorStore>((set, get) => ({
  project: null,
  screen: 'home',
  tab: 'lyrics',
  selectedLineId: null,
  selectedWordId: null,
  past: [],
  future: [],
  saveState: 'saved',
  lastCoalesce: null,

  openEditor: (project, tab) => {
    set({
      project,
      screen: 'editor',
      tab: tab ?? defaultTabFor(project),
      selectedLineId: firstLineId(project),
      selectedWordId: null,
      past: [],
      future: [],
      saveState: 'saved',
      lastCoalesce: null
    });
  },

  closeEditor: () => {
    set({
      screen: 'home',
      project: null,
      selectedLineId: null,
      selectedWordId: null,
      past: [],
      future: [],
      saveState: 'saved',
      lastCoalesce: null
    });
  },

  setTab: (tab) => set({ tab }),

  selectLine: (lineId) => {
    const current = get();
    if (current.selectedLineId === lineId && current.selectedWordId == null) return;
    set({ selectedLineId: lineId, selectedWordId: null });
  },

  selectWord: (lineId, wordId) => set({ selectedLineId: lineId, selectedWordId: wordId }),

  update: (mutator, options) => {
    const state = get();
    if (!state.project) return;
    const prev = state.project;
    const next = structuredClone(prev);
    mutator(next);
    next.updatedAt = Date.now();

    const record = options?.history !== false;
    let past = state.past;
    let future = state.future;
    let lastCoalesce = state.lastCoalesce;

    if (record) {
      const now = Date.now();
      const canCoalesce =
        !!options?.coalesce && lastCoalesce != null && lastCoalesce.key === options.coalesce && now - lastCoalesce.at < 1200;
      if (!canCoalesce) {
        past = [...past.slice(-(MAX_HISTORY - 1)), prev];
      }
      future = [];
      lastCoalesce = { key: options?.coalesce ?? `__${++coalesceSeq}`, at: now };
    }

    let selectedLineId = state.selectedLineId;
    let selectedWordId = state.selectedWordId;
    if (selectedLineId && !findLine(next, selectedLineId)) {
      selectedLineId = firstLineId(next);
      selectedWordId = null;
    }
    if (selectedWordId && selectedLineId) {
      const pos = findLine(next, selectedLineId);
      if (!pos || !next.sections[pos.sectionIndex].lines[pos.lineIndex].words.some((w) => w.id === selectedWordId)) {
        selectedWordId = null;
      }
    }

    set({ project: next, past, future, lastCoalesce, saveState: 'dirty', selectedLineId, selectedWordId });
  },

  undo: () => {
    const state = get();
    if (!state.project || state.past.length === 0) return;
    const prev = state.past[state.past.length - 1];
    let selectedLineId = state.selectedLineId;
    let selectedWordId = state.selectedWordId;
    if (selectedLineId && !findLine(prev, selectedLineId)) {
      selectedLineId = firstLineId(prev);
      selectedWordId = null;
    }
    set({
      project: prev,
      past: state.past.slice(0, -1),
      future: [state.project, ...state.future].slice(0, MAX_HISTORY),
      lastCoalesce: null,
      saveState: 'dirty',
      selectedLineId,
      selectedWordId
    });
  },

  redo: () => {
    const state = get();
    if (!state.project || state.future.length === 0) return;
    const next = state.future[0];
    let selectedLineId = state.selectedLineId;
    let selectedWordId = state.selectedWordId;
    if (selectedLineId && !findLine(next, selectedLineId)) {
      selectedLineId = firstLineId(next);
      selectedWordId = null;
    }
    set({
      project: next,
      past: [...state.past.slice(-(MAX_HISTORY - 1)), state.project],
      future: state.future.slice(1),
      lastCoalesce: null,
      saveState: 'dirty',
      selectedLineId,
      selectedWordId
    });
  },

  setSaveState: (saveState) => set({ saveState }),

  /** Replaces the project without adding history (used after import/restore edge cases). */
  replaceProject: (project) => {
    set({
      project,
      selectedLineId: firstLineId(project),
      selectedWordId: null,
      past: [],
      future: [],
      lastCoalesce: null
    });
  }
}));
