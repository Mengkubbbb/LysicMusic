import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  AudioWaveform,
  Check,
  Download,
  ListMusic,
  Loader2,
  Palette,
  Redo2,
  Undo2
} from 'lucide-react';
import type { EditorTab } from '../types';
import { saveProject } from '../lib/db';
import { useEditor } from '../store/editorStore';
import { activateProjectMedia, deactivateProjectMedia, runProjectAnalysis, useMedia } from '../store/mediaStore';
import { toast } from '../store/toastStore';
import { useViewport } from '../hooks/useViewport';
import { cx, IconButton } from '../components/ui';
import { LyricsPanel } from './LyricsPanel';
import { SyncPanel } from './SyncPanel';
import { StylePanel } from './StylePanel';
import { ExportPanel } from './ExportPanel';

const TABS: { id: EditorTab; label: string; icon: typeof ListMusic }[] = [
  { id: 'lyrics', label: 'Lyrics', icon: ListMusic },
  { id: 'sync', label: 'Sync', icon: AudioWaveform },
  { id: 'style', label: 'Style', icon: Palette },
  { id: 'export', label: 'Export', icon: Download }
];

/** Saves the newest project snapshot immediately. Returns false when the write failed. */
async function flushSaveNow(): Promise<boolean> {
  const state = useEditor.getState();
  const project = state.project;
  if (!project) return true;
  if (state.saveState === 'saved') return true;
  state.setSaveState('saving');
  try {
    await saveProject(project);
    const after = useEditor.getState();
    if (after.project && after.project.id === project.id) after.setSaveState('saved');
    return true;
  } catch (err) {
    const after = useEditor.getState();
    if (after.project && after.project.id === project.id) after.setSaveState('dirty');
    toast.error(err instanceof Error ? `Could not save the project: ${err.message}` : 'Could not save the project.');
    return false;
  }
}

export function Editor() {
  const project = useEditor((s) => s.project);
  const tab = useEditor((s) => s.tab);
  const setTab = useEditor((s) => s.setTab);
  const update = useEditor((s) => s.update);
  const undo = useEditor((s) => s.undo);
  const redo = useEditor((s) => s.redo);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const saveState = useEditor((s) => s.saveState);
  const closeEditor = useEditor((s) => s.closeEditor);
  const mediaStatus = useMedia((s) => s.status);
  const analysisStatus = useMedia((s) => s.analysisStatus);
  const analysisProgress = useMedia((s) => s.analysisProgress);
  const viewport = useViewport();
  const [leaving, setLeaving] = useState(false);

  const projectId = project?.id ?? null;

  // Load audio + background, then refresh duration or kick off missing analysis.
  useEffect(() => {
    if (!projectId) return;
    let cancelled = false;
    (async () => {
      const current = useEditor.getState().project;
      if (!current || current.id !== projectId) return;
      const { duration } = await activateProjectMedia(current);
      if (cancelled) return;
      const after = useEditor.getState();
      const cur = after.project;
      if (!cur || cur.id !== projectId) return;
      if (duration > 0 && Math.abs(duration - cur.duration) > 0.02) {
        after.update(
          (d) => {
            d.duration = duration;
            if (d.audio) d.audio.duration = duration;
            if (d.analysis) d.analysis.duration = duration;
          },
          { history: false }
        );
      }
      const media = useMedia.getState();
      if (!cur.analysis && media.audioUrl && media.status === 'ready') {
        void runProjectAnalysis(projectId);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  // Debounced auto-save whenever the project changes.
  useEffect(() => {
    if (!project || saveState !== 'dirty') return;
    const snapshot = project;
    const timer = window.setTimeout(async () => {
      const cur = useEditor.getState();
      if (!cur.project || cur.project.id !== snapshot.id) return;
      cur.setSaveState('saving');
      try {
        await saveProject(snapshot);
        const after = useEditor.getState();
        if (after.project && after.project.id === snapshot.id) {
          after.setSaveState(after.project.updatedAt === snapshot.updatedAt ? 'saved' : 'dirty');
        }
      } catch (err) {
        const after = useEditor.getState();
        if (after.project && after.project.id === snapshot.id) after.setSaveState('dirty');
        toast.error(err instanceof Error ? `Auto-save failed: ${err.message}` : 'Auto-save failed.');
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [project, saveState]);

  // Flush on app switch / page hide.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') void flushSaveNow();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, []);

  // Leaving the editor unmounts it: save the latest snapshot and release media URLs.
  useEffect(() => {
    return () => {
      void flushSaveNow();
      deactivateProjectMedia();
    };
  }, []);

  const handleBack = useCallback(async () => {
    if (leaving) return;
    setLeaving(true);
    const ok = await flushSaveNow();
    if (!ok) {
      setLeaving(false);
      return;
    }
    deactivateProjectMedia();
    closeEditor();
  }, [closeEditor, leaving]);

  if (!project) return null;

  const panel =
    tab === 'lyrics' ? (
      <LyricsPanel />
    ) : tab === 'sync' ? (
      <SyncPanel viewportHeight={viewport.height} />
    ) : tab === 'style' ? (
      <StylePanel viewportHeight={viewport.height} />
    ) : (
      <ExportPanel viewportHeight={viewport.height} />
    );

  const busyLoading = mediaStatus === 'loading' || mediaStatus === 'idle';

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-ink-900 text-slate-100">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
        <div className="absolute -right-28 top-0 h-64 w-64 rounded-full bg-violet-600/10 blur-3xl" />
        <div className="absolute -left-24 top-1/3 h-64 w-64 rounded-full bg-cyan-500/[0.06] blur-3xl" />
      </div>

      <header className="relative z-20 flex items-center gap-1 border-b border-white/[0.06] bg-ink-900/85 px-2 pb-2 pt-[calc(var(--safe-top)+8px)] backdrop-blur-xl">
        <IconButton label="Save and close project" onClick={() => void handleBack()} disabled={leaving} className="border-transparent bg-transparent">
          {leaving ? <Loader2 size={20} className="animate-spin" /> : <ArrowLeft size={21} />}
        </IconButton>
        <div className="min-w-0 flex-1">
          <input
            aria-label="Project name"
            className="h-9 w-full truncate rounded-lg border border-transparent bg-transparent px-2 text-[15px] font-semibold text-white outline-none transition focus:border-white/10 focus:bg-ink-850"
            value={project.name}
            maxLength={70}
            onChange={(e) => update((d) => { d.name = e.target.value; }, { coalesce: 'project-name' })}
            onBlur={() => {
              if (!project.name.trim()) update((d) => { d.name = 'Untitled Lyric Video'; }, { history: true });
            }}
            spellCheck={false}
          />
        </div>
        <span
          aria-live="polite"
          className={cx(
            'flex w-[58px] shrink-0 items-center justify-center gap-1 text-[10px] font-medium',
            saveState === 'saved' ? 'text-emerald-300/90' : saveState === 'saving' ? 'text-slate-300' : 'text-amber-300/90'
          )}
        >
          {saveState === 'saved' ? (
            <><Check size={12} /> Saved</>
          ) : saveState === 'saving' ? (
            <><Loader2 size={12} className="animate-spin" /> Saving</>
          ) : (
            <><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" /> Edited</>
          )}
        </span>
        <IconButton label="Undo" onClick={undo} disabled={!canUndo} className="h-10 w-10 border-transparent bg-transparent">
          <Undo2 size={18} />
        </IconButton>
        <IconButton label="Redo" onClick={redo} disabled={!canRedo} className="h-10 w-10 border-transparent bg-transparent">
          <Redo2 size={18} />
        </IconButton>
      </header>

      {analysisStatus === 'running' && (
        <div className="relative z-10 h-0.5 w-full overflow-hidden bg-ink-800" aria-label={`Analyzing audio ${Math.round(analysisProgress * 100)} percent`}>
          <div
            className="h-full bg-gradient-to-r from-violet-500 via-fuchsia-400 to-cyan-400 transition-[width] duration-200"
            style={{ width: `${Math.max(4, Math.round(analysisProgress * 100))}%` }}
          />
        </div>
      )}

      <main className="thin-scroll relative z-10 flex-1 overflow-y-auto overscroll-contain px-3 pb-[calc(78px+var(--safe-bottom))] pt-3">
        <div className="mx-auto w-full max-w-3xl">
          {busyLoading ? (
            <div className="flex min-h-[52vh] flex-col items-center justify-center gap-3 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-ink-800">
                <Loader2 size={24} className="animate-spin text-accent-soft" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-200">Opening project…</p>
                <p className="mt-1 text-xs text-slate-500">Loading your song and background from this device.</p>
              </div>
            </div>
          ) : (
            panel
          )}
        </div>
      </main>

      <nav
        aria-label="Editor sections"
        className="absolute inset-x-0 bottom-0 z-30 border-t border-white/[0.07] bg-[#0b0e15]/95 pb-safe backdrop-blur-xl"
      >
        <div className="mx-auto grid h-[62px] max-w-3xl grid-cols-4">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setTab(t.id)}
                className="relative flex flex-col items-center justify-center gap-1 text-[10.5px] font-semibold transition active:scale-95"
              >
                {active && <span className="absolute top-0 h-[2.5px] w-9 rounded-b-full bg-gradient-to-r from-violet-400 to-cyan-400" />}
                <span
                  className={cx(
                    'flex h-7 w-12 items-center justify-center rounded-full transition-colors',
                    active ? 'bg-accent/20 text-accent-soft' : 'text-slate-500'
                  )}
                >
                  <Icon size={19} />
                </span>
                <span className={active ? 'text-white' : 'text-slate-500'}>{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
