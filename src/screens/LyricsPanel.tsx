import { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  ClipboardPaste,
  Loader2,
  Mic2,
  Music2,
  Plus,
  RefreshCw,
  Trash2,
  TriangleAlert,
  Upload,
  X
} from 'lucide-react';
import type { SectionType } from '../types';
import { hasValidTiming, parseLyrics, SECTION_TYPES, sectionTypeInfo } from '../lib/lyrics';
import {
  addLine,
  addSection,
  applyLineRange,
  changeSectionType,
  moveSection,
  removeLine,
  removeSection,
  renameSection,
  setLineText
} from '../lib/projectOps';
import { formatBytes, formatTime } from '../lib/time';
import { reloadAudioFromStore, runProjectAnalysis, storeAudio, useMedia } from '../store/mediaStore';
import { useEditor } from '../store/editorStore';
import { toast } from '../store/toastStore';
import { Button, cx, EmptyHint, IconButton, Panel } from '../components/ui';

const MAX_AUDIO_BYTES = 250 * 1024 * 1024;
const AUDIO_EXTENSIONS = ['mp3', 'wav', 'm4a', 'ogg', 'oga', 'aac', 'flac', 'webm', 'mp4'];

function guessMime(name: string, type: string): string {
  if (type) return type;
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'mp3') return 'audio/mpeg';
  if (ext === 'wav') return 'audio/wav';
  if (ext === 'm4a' || ext === 'mp4') return 'audio/mp4';
  if (ext === 'ogg' || ext === 'oga') return 'audio/ogg';
  if (ext === 'flac') return 'audio/flac';
  return 'audio/mpeg';
}

export function LyricsPanel() {
  const project = useEditor((s) => s.project)!;
  const update = useEditor((s) => s.update);
  const selectLine = useEditor((s) => s.selectLine);
  const selectedLineId = useEditor((s) => s.selectedLineId);
  const analysisStatus = useMedia((s) => s.analysisStatus);
  const analysisProgress = useMedia((s) => s.analysisProgress);
  const analysisError = useMedia((s) => s.analysisError);
  const mediaError = useMedia((s) => s.error);

  const fileRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');

  const totalLines = project.sections.reduce((n, s) => n + s.lines.length, 0);
  const timedLines = project.sections.reduce((n, s) => n + s.lines.filter(hasValidTiming).length, 0);

  const handleAudioFile = async (file: File | null) => {
    if (!file) return;
    const ext = file.name.toLowerCase().split('.').pop() ?? '';
    const looksAudio = file.type.startsWith('audio/') || AUDIO_EXTENSIONS.includes(ext);
    if (!looksAudio) {
      toast.error('Unsupported file. Import an MP3, WAV, M4A or OGG song.');
      return;
    }
    if (file.size > MAX_AUDIO_BYTES) {
      toast.error(`“${file.name}” is larger than 250 MB. Use a smaller file so this phone can analyze it safely.`);
      return;
    }
    if (file.size > 80 * 1024 * 1024) {
      toast.info('Large song: analysis may take a little longer. Playback still streams normally.');
    }
    setImporting(true);
    try {
      await storeAudio(project.id, file);
      const duration = await reloadAudioFromStore(project.id);
      if (!(duration > 0)) throw new Error('Could not read the song length. The file may use an unsupported codec.');
      update(
        (d) => {
          d.audio = {
            fileName: file.name,
            mimeType: guessMime(file.name, file.type),
            size: file.size,
            duration
          };
          d.duration = duration;
          d.analysis = null;
          // Keep existing timings that still fit the new song; clear the ones that fall outside it.
          const ranges: { id: string; start: number; end: number }[] = [];
          for (const section of d.sections) {
            for (const line of section.lines) {
              if (line.start != null && line.end != null) {
                const s = Math.min(line.start, duration);
                const e = Math.min(line.end, duration);
                if (e - s >= 0.12) ranges.push({ id: line.id, start: s, end: e });
                else {
                  line.start = null;
                  line.end = null;
                  line.words = line.words.map((w) => ({ ...w, start: null, end: null }));
                }
              }
            }
          }
          for (const r of ranges) applyLineRange(d, r.id, r.start, r.end);
        },
        { history: true }
      );
      toast.success(`Song imported: ${file.name}`);
      void runProjectAnalysis(project.id).then((ok) => {
        if (!ok) {
          const msg = useMedia.getState().analysisError;
          if (msg) toast.error(`Audio analysis failed: ${msg}. You can still sync by tapping.`);
        }
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not import this song.');
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleApplyLyrics = () => {
    const parsed = parseLyrics(pasteText);
    if (parsed.length === 0) {
      toast.error('Add at least one lyric line first.');
      return;
    }
    const lineCount = parsed.reduce((n, s) => n + s.lines.length, 0);
    if (importMode === 'replace' && totalLines > 0 && timedLines > 0) {
      // Replacing removes old timings; undo can restore them.
      toast.info('Timings from the old lyrics were cleared. Use Undo to restore them.');
    }
    update(
      (d) => {
        if (importMode === 'replace') d.sections = parsed;
        else d.sections = [...d.sections, ...parsed];
      },
      { history: true }
    );
    const firstLine = parsed[0]?.lines[0]?.id ?? null;
    if (firstLine) selectLine(firstLine);
    toast.success(`Added ${lineCount} ${lineCount === 1 ? 'line' : 'lines'} in ${parsed.length} ${parsed.length === 1 ? 'section' : 'sections'}.`);
    setPasteOpen(false);
    setPasteText('');
  };

  const handleAddSection = (type: SectionType) => {
    let firstLineId: string | null = null;
    update((d) => {
      const section = addSection(d, type);
      firstLineId = section.lines[0]?.id ?? null;
    });
    if (firstLineId) {
      selectLine(firstLineId);
      focusLine(firstLineId);
    }
  };

  const handleAddLine = (sectionId: string) => {
    let newLineId: string | null = null;
    update((d) => {
      const line = addLine(d, sectionId);
      newLineId = line?.id ?? null;
    });
    if (newLineId) {
      selectLine(newLineId);
      focusLine(newLineId);
    }
  };

  const focusLine = (lineId: string) => {
    window.setTimeout(() => {
      const el = document.getElementById(`line-input-${lineId}`) as HTMLInputElement | null;
      el?.focus();
      el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 40);
  };

  const analysis = project.analysis;
  const activeSeconds = analysis ? Math.round(analysis.vad.reduce((n, v) => n + (v.end - v.start), 0)) : 0;

  return (
    <div className="space-y-3.5">
      {/* Song panel */}
      <Panel
        title="Song"
        icon={<Music2 size={17} />}
        action={
          project.audio ? (
            <Button size="sm" onClick={() => fileRef.current?.click()} disabled={importing}>
              {importing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
              Change
            </Button>
          ) : undefined
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.ogg"
          className="hidden"
          onChange={(e) => void handleAudioFile(e.target.files?.[0] ?? null)}
        />
        {!project.audio ? (
          <div>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={importing}
              className="flex w-full flex-col items-center gap-2 rounded-2xl border border-dashed border-accent/40 bg-accent/[0.06] px-4 py-6 text-center transition active:scale-[0.99] disabled:opacity-50"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-cyan-500 text-white shadow-glow">
                {importing ? <Loader2 size={22} className="animate-spin" /> : <Upload size={22} />}
              </span>
              <span className="text-sm font-semibold text-white">{importing ? 'Reading song…' : 'Import a song'}</span>
              <span className="text-xs leading-relaxed text-slate-400">MP3, WAV, M4A or OGG · up to 250 MB</span>
            </button>
            {mediaError && (
              <p className="mt-2 flex items-start gap-1.5 text-xs leading-snug text-amber-300">
                <TriangleAlert size={14} className="mt-0.5 shrink-0" /> {mediaError}
              </p>
            )}
          </div>
        ) : (
          <div>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500/25 to-cyan-500/15 text-accent-soft">
                <Music2 size={19} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{project.audio.fileName}</p>
                <p className="mt-0.5 text-xs text-slate-400">
                  {formatTime(project.duration)} · {formatBytes(project.audio.size)}
                  {analysis?.bpm ? ` · ${analysis.bpm} BPM` : ''}
                </p>
              </div>
            </div>

            {analysisStatus === 'running' && (
              <div className="mt-3 rounded-xl border border-accent/20 bg-accent/[0.06] p-3">
                <div className="flex items-center justify-between text-xs text-slate-200">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 size={13} className="animate-spin text-accent-cyan" />
                    Analyzing waveform, beats, activity and vocal pulses…
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">{Math.round(analysisProgress * 100)}%</span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-700">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-[width] duration-200"
                    style={{ width: `${Math.max(3, analysisProgress * 100)}%` }}
                  />
                </div>
              </div>
            )}

            {analysisStatus === 'error' && (
              <div className="mt-3 flex items-start justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-3">
                <p className="flex min-w-0 items-start gap-1.5 text-xs leading-snug text-amber-200">
                  <TriangleAlert size={14} className="mt-0.5 shrink-0" />
                  <span className="min-w-0 break-words">
                    {analysisError ?? 'Audio analysis failed.'} You can still sync manually, or retry.
                  </span>
                </p>
                <Button size="sm" onClick={() => void runProjectAnalysis(project.id)}>Retry</Button>
              </div>
            )}

            {analysis && analysisStatus !== 'running' && (
              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-emerald-200">
                  <CheckCircle2 size={11} /> Waveform ready
                </span>
                <span className="rounded-full border border-white/[0.08] bg-ink-900/70 px-2.5 py-1 text-slate-300">
                  {analysis.bpm ? `${analysis.bpm} BPM` : 'No steady beat found'}
                </span>
                <span className="rounded-full border border-white/[0.08] bg-ink-900/70 px-2.5 py-1 text-slate-300">
                  {analysis.beats.length} beat markers
                </span>
                <span className="rounded-full border border-white/[0.08] bg-ink-900/70 px-2.5 py-1 text-slate-300">
                  ~{formatTime(activeSeconds)} active audio
                </span>
                <button
                  type="button"
                  onClick={() => void runProjectAnalysis(project.id)}
                  className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-ink-800 px-2.5 py-1 text-slate-300 transition active:scale-95"
                >
                  <RefreshCw size={11} /> Re-analyze
                </button>
              </div>
            )}
            {!analysis && analysisStatus === 'idle' && (
              <div className="mt-3 flex items-center justify-between gap-2 text-xs text-slate-400">
                <span>No waveform yet.</span>
                <Button size="sm" onClick={() => void runProjectAnalysis(project.id)}>Analyze audio</Button>
              </div>
            )}
          </div>
        )}
      </Panel>

      {/* Lyrics import */}
      {pasteOpen && (
        <Panel
          title="Add lyrics"
          subtitle="Paste a plain text block. Headers like [Verse 1] and blank lines become sections."
          icon={<ClipboardPaste size={17} />}
          action={
            <IconButton label="Close lyric import" onClick={() => setPasteOpen(false)} className="h-9 w-9">
              <X size={16} />
            </IconButton>
          }
        >
          <textarea
            className="field min-h-[168px] resize-y py-3 leading-relaxed"
            placeholder={'[Verse 1]\nCity lights are calling out my name\nI hear the echo, nothing sounds the same\n\n[Chorus]\nWe are running through the neon night\nHold on tight, we are burning bright'}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            spellCheck={false}
          />
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            {totalLines > 0 && (
              <div className="flex rounded-xl border border-white/[0.08] bg-ink-900/70 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  className={cx('flex-1 rounded-lg px-3 py-2', importMode === 'replace' ? 'bg-accent text-white' : 'text-slate-400')}
                >
                  Replace
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('append')}
                  className={cx('flex-1 rounded-lg px-3 py-2', importMode === 'append' ? 'bg-accent text-white' : 'text-slate-400')}
                >
                  Append
                </button>
              </div>
            )}
            <Button variant="primary" full onClick={handleApplyLyrics}>
              <ClipboardPaste size={16} />
              Split into sections
            </Button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Auto split: blank lines separate sections, repeated blocks become choruses, and very long blocks are split into
            4-line verses. You can change any section type below.
          </p>
        </Panel>
      )}

      {/* Sections list */}
      {project.sections.length === 0 ? (
        <div className="panel">
          <EmptyHint>
            <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-ink-800 text-accent-soft">
              <Mic2 size={20} />
            </span>
            Add your lyrics to start syncing. Paste a full song at once, or build it line by line.
          </EmptyHint>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <Button variant="primary" full onClick={() => { setImportMode('replace'); setPasteOpen(true); }}>
              <ClipboardPaste size={17} />
              Paste or type lyrics
            </Button>
            <Button full onClick={() => handleAddSection('verse')}>
              <Plus size={17} />
              Add section manually
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-slate-100">Lyrics & sections</h2>
              <p className="text-[11px] text-slate-500">
                {totalLines} {totalLines === 1 ? 'line' : 'lines'} · {project.sections.length} sections · {timedLines} synced
              </p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              <Button size="sm" variant={pasteOpen ? 'primary' : 'secondary'} onClick={() => { setImportMode('replace'); setPasteOpen((v) => !v); }}>
                <ClipboardPaste size={14} />
                Paste
              </Button>
            </div>
          </div>

          {project.sections.map((section, sIdx) => {
            const info = sectionTypeInfo(section.type);
            return (
              <section key={section.id} className="rounded-2xl border border-white/[0.07] bg-ink-850/90 p-3">
                <header className="flex items-center gap-2">
                  <span className="h-6 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: info.color }} />
                  <div className="min-w-0 flex-1">
                    <input
                      aria-label="Section name"
                      className="h-9 w-full rounded-lg border border-transparent bg-transparent px-1.5 text-sm font-semibold text-white outline-none transition focus:border-white/10 focus:bg-ink-900/70"
                      value={section.label}
                      onChange={(e) => update((d) => renameSection(d, section.id, e.target.value), { coalesce: `section-label:${section.id}` })}
                      onBlur={() => {
                        if (!section.label.trim()) update((d) => renameSection(d, section.id, 'Section'));
                      }}
                    />
                  </div>
                  <select
                    aria-label="Section type"
                    value={section.type}
                    onChange={(e) => update((d) => changeSectionType(d, section.id, e.target.value as SectionType))}
                    className="h-9 shrink-0 rounded-lg border border-white/10 bg-ink-900/80 px-2 text-xs font-medium text-slate-200 outline-none"
                    style={{ color: info.color }}
                  >
                    {SECTION_TYPES.map((t) => (
                      <option key={t.type} value={t.type} style={{ color: '#e2e8f0' }}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <IconButton
                    label="Move section up"
                    className="h-9 w-9"
                    disabled={sIdx === 0}
                    onClick={() => update((d) => moveSection(d, section.id, -1))}
                  >
                    <ArrowUp size={15} />
                  </IconButton>
                  <IconButton
                    label="Move section down"
                    className="h-9 w-9"
                    disabled={sIdx === project.sections.length - 1}
                    onClick={() => update((d) => moveSection(d, section.id, 1))}
                  >
                    <ArrowDown size={15} />
                  </IconButton>
                  <IconButton
                    label="Delete section"
                    tone="danger"
                    className="h-9 w-9"
                    onClick={() => update((d) => removeSection(d, section.id))}
                  >
                    <Trash2 size={15} />
                  </IconButton>
                </header>

                <div className="mt-2 space-y-1.5">
                  {section.lines.length === 0 && (
                    <p className="px-2 py-2 text-xs text-slate-500">This section has no lines yet.</p>
                  )}
                  {section.lines.map((line, lIdx) => {
                    const timed = hasValidTiming(line);
                    const selected = selectedLineId === line.id;
                    return (
                      <div
                        key={line.id}
                        className={cx(
                          'rounded-xl border p-1.5 transition-colors',
                          selected ? 'border-accent/40 bg-accent/[0.06]' : 'border-transparent bg-ink-900/40'
                        )}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="w-5 shrink-0 text-center font-mono text-[10px] text-slate-500">{lIdx + 1}</span>
                          <input
                            id={`line-input-${line.id}`}
                            aria-label={`Lyric line ${lIdx + 1} in ${section.label}`}
                            className="h-10 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-sm text-slate-100 outline-none transition placeholder:text-slate-600 focus:border-white/10 focus:bg-ink-900/80"
                            value={line.text}
                            placeholder="Type a lyric line…"
                            onChange={(e) => update((d) => setLineText(d, line.id, e.target.value), { coalesce: `line-text:${line.id}` })}
                            onFocus={() => selectLine(line.id)}
                            spellCheck={false}
                            autoComplete="off"
                          />
                          <button
                            type="button"
                            aria-label="Delete line"
                            onClick={() => update((d) => removeLine(d, line.id))}
                            className="flex h-10 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-red-500/10 hover:text-red-300 active:scale-90"
                          >
                            <X size={16} />
                          </button>
                        </div>
                        <div className="flex items-center gap-2 pb-0.5 pl-7 text-[10.5px]">
                          {timed ? (
                            <span className="font-mono text-emerald-300/90">
                              {formatTime(line.start, true)} → {formatTime(line.end, true)}
                            </span>
                          ) : (
                            <span className="text-slate-500">Not synced yet</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => handleAddLine(section.id)}
                  className="mt-2 flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-white/10 text-xs font-medium text-slate-400 transition active:scale-[0.99] hover:border-white/20 hover:text-slate-200"
                >
                  <Plus size={14} />
                  Add line
                </button>
              </section>
            );
          })}

          <Panel title="Add a section" subtitle="Split the song into verses, choruses, bridges or custom parts.">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(['verse', 'chorus', 'bridge', 'custom'] as SectionType[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => handleAddSection(type)}
                  className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-ink-900/60 text-xs font-semibold text-slate-200 transition active:scale-95 hover:bg-ink-700"
                >
                  <Plus size={14} style={{ color: sectionTypeInfo(type).color }} />
                  {sectionTypeInfo(type).label}
                </button>
              ))}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
