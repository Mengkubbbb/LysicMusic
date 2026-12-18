import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Clock,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  HardDrive,
  Loader2,
  Mic2,
  Music2,
  Plus,
  Trash2,
  Upload,
  Video
} from 'lucide-react';
import type { Project, ProjectSummary } from '../types';
import { deleteProject, listProjects, saveProject, storageEstimate, summarizeProject } from '../lib/db';
import { createProject } from '../lib/projectOps';
import { duplicateProject, exportProjectFile, importProjectFile } from '../lib/projectIO';
import { formatBytes, formatTime } from '../lib/time';
import { useEditor } from '../store/editorStore';
import { toast } from '../store/toastStore';
import { Button, cx, EmptyHint, IconButton, Panel } from '../components/ui';

function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min} min ago`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(ts).toLocaleDateString();
}

function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cx('inline-flex items-end gap-[3px]', className)} aria-hidden>
      <span className="h-2.5 w-1.5 rounded-full bg-gradient-to-t from-violet-500 to-fuchsia-400" />
      <span className="h-4 w-1.5 rounded-full bg-gradient-to-t from-violet-500 to-cyan-300" />
      <span className="h-5 w-1.5 rounded-full bg-gradient-to-t from-fuchsia-500 to-cyan-300" />
      <span className="h-3 w-1.5 rounded-full bg-gradient-to-t from-violet-500 to-fuchsia-300" />
    </span>
  );
}

export function Dashboard() {
  const [items, setItems] = useState<ProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const openEditor = useEditor((s) => s.openEditor);

  const refresh = useCallback(async () => {
    try {
      const projects = await listProjects();
      const summaries: ProjectSummary[] = [];
      for (const p of projects) {
        let hasBg = false;
        try {
          const { getMedia } = await import('../lib/db');
          hasBg = !!(await getMedia(p.id))?.background;
        } catch {
          hasBg = false;
        }
        summaries.push(summarizeProject(p, hasBg));
      }
      setItems(summaries.sort((a, b) => b.updatedAt - a.updatedAt));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not read local projects.');
    } finally {
      setLoading(false);
    }
    setStorage(await storageEstimate());
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const handleCreate = async () => {
    setCreating(true);
    try {
      const project = createProject();
      await saveProject(project);
      openEditor(project, 'lyrics');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not create a project.');
    } finally {
      setCreating(false);
    }
  };

  const handleOpen = async (summary: ProjectSummary) => {
    setBusyId(summary.id);
    try {
      const { getProject } = await import('../lib/db');
      const project = await getProject(summary.id);
      if (!project) {
        toast.error('This project is no longer in local storage.');
        await refresh();
        return;
      }
      openEditor(project);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not open this project.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDuplicate = async (summary: ProjectSummary) => {
    setBusyId(summary.id);
    try {
      const { getProject } = await import('../lib/db');
      const project = await getProject(summary.id);
      if (!project) throw new Error('Project not found.');
      const copy = await duplicateProject(project);
      toast.success(`Duplicated as “${copy.name}”.`);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not duplicate this project.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportFile = async (summary: ProjectSummary) => {
    setBusyId(summary.id);
    try {
      const { getProject } = await import('../lib/db');
      const project = await getProject(summary.id);
      if (!project) throw new Error('Project not found.');
      await exportProjectFile(project);
      toast.success('Project file saved with its song and background.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not export this project file.');
    } finally {
      setBusyId(null);
    }
  };

  const handleImportFile = async (file: File | null) => {
    if (!file) return;
    setCreating(true);
    try {
      const project: Project = await importProjectFile(file);
      toast.success(`Imported “${project.name}”.`);
      openEditor(project);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not import this project file.');
    } finally {
      setCreating(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteProject(deleteTarget.id);
      toast.success('Project deleted from this device.');
      setDeleteTarget(null);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not delete this project.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="h-dvh overflow-y-auto overscroll-contain bg-ink-900 text-slate-100">
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
        <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-violet-600/20 blur-3xl" />
        <div className="absolute -right-24 top-40 h-72 w-72 rounded-full bg-cyan-500/10 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-fuchsia-600/10 blur-3xl" />
      </div>

      <div className="relative mx-auto w-full max-w-3xl px-4 pb-[calc(var(--safe-bottom)+32px)] pt-[calc(var(--safe-top)+22px)] sm:px-6">
        <header className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-ink-800 shadow-glow">
              <BrandMark className="scale-110" />
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight tracking-tight">
                LyricSync <span className="bg-gradient-to-r from-accent-soft to-accent-cyan bg-clip-text text-transparent">Studio</span>
              </h1>
              <p className="text-[11px] text-slate-400">Lyric videos, made on your phone.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={creating}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/10 bg-ink-800/80 px-3 text-xs font-semibold text-slate-200 transition active:scale-95 disabled:opacity-50"
          >
            <Upload size={15} />
            Import
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".lsproj,application/json"
            className="hidden"
            onChange={(e) => void handleImportFile(e.target.files?.[0] ?? null)}
          />
        </header>

        <section className="mt-7 overflow-hidden rounded-[26px] border border-white/10 bg-gradient-to-br from-[#1b1438] via-[#131529] to-[#0c1220] p-5 shadow-panel sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-cyan">New project</p>
              <h2 className="mt-1.5 text-2xl font-bold leading-tight tracking-tight text-white sm:text-[28px]">
                Turn a song into a lyric video.
              </h2>
              <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-300">
                Import music, sync lyrics by tapping along, style the video, and export MP4. Beat detection runs on this
                device. No account and no AI API.
              </p>
            </div>
            <div className="hidden shrink-0 sm:block">
              <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-white/10 bg-white/[0.04]">
                <Video size={34} className="text-accent-soft" />
              </div>
            </div>
          </div>
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            <Button variant="primary" size="lg" full onClick={() => void handleCreate()} disabled={creating} className="sm:flex-1">
              {creating ? <Loader2 size={19} className="animate-spin" /> : <Plus size={19} />}
              New lyric video
            </Button>
            <Button size="lg" onClick={() => fileInputRef.current?.click()} disabled={creating} className="sm:w-auto">
              <FolderOpen size={18} />
              Open project file
            </Button>
          </div>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5"><Mic2 size={12} className="text-accent-cyan" /> Tap-to-sync editor</span>
            <span className="inline-flex items-center gap-1.5"><Music2 size={12} className="text-accent-cyan" /> Local beat detection</span>
            <span className="inline-flex items-center gap-1.5"><Download size={12} className="text-accent-cyan" /> On-device MP4 export</span>
          </div>
        </section>

        <section className="mt-7">
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-100">Your projects</h2>
              <p className="text-xs text-slate-500">Saved automatically on this device.</p>
            </div>
            {items.length > 0 && (
              <span className="rounded-full border border-white/[0.08] bg-ink-800 px-2.5 py-1 text-[11px] font-medium text-slate-400">
                {items.length} {items.length === 1 ? 'project' : 'projects'}
              </span>
            )}
          </div>

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1].map((i) => (
                <div key={i} className="h-40 animate-pulse rounded-2xl border border-white/[0.06] bg-ink-850" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyHint>
              <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-ink-800 text-accent-soft">
                <FilePlus2 size={20} />
              </span>
              No projects yet. Tap <span className="font-semibold text-slate-200">New lyric video</span> to start with a song
              and a few lines of lyrics.
            </EmptyHint>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {items.map((item) => {
                const progress = item.lineCount > 0 ? Math.round((item.timedCount / item.lineCount) * 100) : 0;
                const busy = busyId === item.id;
                return (
                  <article
                    key={item.id}
                    className="group flex flex-col rounded-2xl border border-white/[0.07] bg-ink-850/90 p-4 transition hover:border-white/[0.14]"
                  >
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                      onClick={() => void handleOpen(item)}
                      disabled={busy}
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/25 to-cyan-500/15 text-accent-soft">
                        {busy ? <Loader2 size={19} className="animate-spin" /> : <Music2 size={19} />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-semibold text-white">{item.name}</span>
                        <span className="mt-0.5 block truncate text-xs text-slate-400">
                          {item.audioName ? item.audioName : 'No song yet'}
                        </span>
                        <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          <span className="inline-flex items-center gap-1"><Clock size={11} /> {item.duration > 0 ? formatTime(item.duration) : '—'}</span>
                          <span className="inline-flex items-center gap-1"><Mic2 size={11} /> {item.timedCount}/{item.lineCount} lines synced</span>
                          <span>{timeAgo(item.updatedAt)}</span>
                        </span>
                      </span>
                    </button>

                    <div className="mt-3">
                      <div className="h-1.5 overflow-hidden rounded-full bg-ink-700">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>

                    <div className="mt-3 flex items-center gap-1.5 border-t border-white/[0.06] pt-3">
                      <Button size="sm" variant="secondary" className="flex-1" onClick={() => void handleOpen(item)} disabled={busy}>
                        <FolderOpen size={14} />
                        Open
                      </Button>
                      <IconButton label="Duplicate project" onClick={() => void handleDuplicate(item)} disabled={busy} className="h-9 w-9">
                        <Copy size={15} />
                      </IconButton>
                      <IconButton label="Export project file" onClick={() => void handleExportFile(item)} disabled={busy} className="h-9 w-9">
                        <Download size={15} />
                      </IconButton>
                      <IconButton label="Delete project" tone="danger" onClick={() => setDeleteTarget(item)} disabled={busy} className="h-9 w-9">
                        <Trash2 size={15} />
                      </IconButton>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {storage && storage.usage > 0 && (
          <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-[11px] text-slate-500">
            <HardDrive size={12} />
            {formatBytes(storage.usage)} used by this app on this device
            {storage.quota > 0 ? ` of ${formatBytes(storage.quota)} available` : ''}.
          </p>
        )}
        <p className="mt-2 text-center text-[11px] leading-relaxed text-slate-600">
          Everything stays on this device. Auto-sync suggestions use audio energy and beats, not speech recognition, so always
          review your timings.
        </p>
      </div>

      {deleteTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-label="Delete project"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <Panel className="w-full max-w-sm animate-slide-up border-white/10 bg-ink-850 shadow-panel" onClick={(e: React.MouseEvent) => e.stopPropagation()}>
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-red-500/15 text-red-300">
                <Trash2 size={18} />
              </span>
              <div>
                <h2 className="text-base font-semibold text-white">Delete “{deleteTarget.name}”?</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-400">
                  This removes the project, its song, its background and all timings from this device. This cannot be undone.
                </p>
              </div>
            </div>
            <div className="mt-5 flex gap-2">
              <Button full onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancel</Button>
              <Button full variant="danger" onClick={() => void confirmDelete()} disabled={deleting}>
                {deleting ? <Loader2 size={16} className="animate-spin" /> : <Trash2 size={16} />}
                Delete
              </Button>
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
