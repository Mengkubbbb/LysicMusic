import { useEffect, useState } from 'react';
import {
  AlignLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  Loader2,
  Magnet,
  Music2,
  Repeat,
  Sparkles,
  Type,
  WandSparkles,
  X
} from 'lucide-react';
import type { LyricLine, Section, Word } from '../types';
import { getAudioTime, clearLoop, seekAudio, setLoop, usePlayer } from '../audio/player';
import { formatTime, clamp, parseTimeInput } from '../lib/time';
import { hasValidTiming, sectionTypeInfo } from '../lib/lyrics';
import {
  applyLineRange,
  applyWordRange,
  locateLine,
  MIN_LINE_DURATION,
  prepareWords,
  setSyncMode
} from '../lib/projectOps';
import { suggestTimings } from '../lib/timing';
import { autoFitLyrics, type AutoFitResult } from '../lib/autoFit';
import { useEditor } from '../store/editorStore';
import { toast } from '../store/toastStore';
import { PreviewCanvas } from '../components/PreviewCanvas';
import { TransportBar } from '../components/TransportBar';
import { Timeline } from '../components/Timeline';
import { Button, cx, EmptyHint, Panel, Segmented } from '../components/ui';

interface LineEntry {
  line: LyricLine;
  section: Section;
  index: number;
}

function TimeField({
  label,
  value,
  onCommit,
  disabled,
  duration
}: {
  label: string;
  value: number | null;
  onCommit: (time: number) => void;
  disabled?: boolean;
  duration: number;
}) {
  const [text, setText] = useState(value != null ? formatTime(value, true) : '');
  useEffect(() => {
    setText(value != null ? formatTime(value, true) : '');
  }, [value]);

  const commitText = () => {
    if (disabled) return;
    if (!text.trim()) {
      setText(value != null ? formatTime(value, true) : '');
      return;
    }
    const parsed = parseTimeInput(text);
    if (parsed == null) {
      toast.error('Use minutes:seconds.hundredths (0:12.40) or plain seconds.');
      setText(value != null ? formatTime(value, true) : '');
      return;
    }
    const clamped = clamp(parsed, 0, Math.max(0, duration));
    setText(formatTime(clamped, true));
    onCommit(clamped);
  };

  return (
    <div className="min-w-0">
      <span className="mb-1 block text-[11px] font-medium text-slate-400">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`${label} minus 0.1 seconds`}
          disabled={disabled || value == null}
          onClick={() => onCommit(clamp((value ?? 0) - 0.1, 0, duration))}
          className="h-10 w-9 shrink-0 rounded-lg border border-white/[0.08] bg-ink-800 font-mono text-[11px] text-slate-300 active:scale-95 disabled:opacity-30"
        >
          −.1
        </button>
        <input
          aria-label={`${label} timestamp`}
          className="h-10 min-w-0 flex-1 rounded-lg border border-white/10 bg-ink-900/80 px-1.5 text-center font-mono text-xs text-white outline-none transition focus:border-accent/70"
          value={text}
          placeholder="0:00.00"
          inputMode="decimal"
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            if (text !== (value != null ? formatTime(value, true) : '')) commitText();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
            if (e.key === 'Escape') {
              setText(value != null ? formatTime(value, true) : '');
              (e.target as HTMLInputElement).blur();
            }
          }}
        />
        <button
          type="button"
          aria-label={`${label} plus 0.1 seconds`}
          disabled={disabled || value == null}
          onClick={() => onCommit(clamp((value ?? 0) + 0.1, 0, duration))}
          className="h-10 w-9 shrink-0 rounded-lg border border-white/[0.08] bg-ink-800 font-mono text-[11px] text-slate-300 active:scale-95 disabled:opacity-30"
        >
          +.1
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => onCommit(clamp(getAudioTime(), 0, duration))}
          className="h-10 shrink-0 rounded-lg border border-accent/40 bg-accent/15 px-2.5 text-[11px] font-semibold text-accent-soft active:scale-95 disabled:opacity-30"
        >
          Now
        </button>
      </div>
    </div>
  );
}

function wordDone(w: Word): boolean {
  return w.start != null && w.end != null && w.end > w.start;
}

export function SyncPanel({ viewportHeight }: { viewportHeight: number }) {
  const project = useEditor((s) => s.project)!;
  const update = useEditor((s) => s.update);
  const selectedLineId = useEditor((s) => s.selectedLineId);
  const selectedWordId = useEditor((s) => s.selectedWordId);
  const selectLine = useEditor((s) => s.selectLine);
  const selectWord = useEditor((s) => s.selectWord);
  const setTab = useEditor((s) => s.setTab);

  const ready = usePlayer((s) => s.ready);
  const url = usePlayer((s) => s.url);
  const playing = usePlayer((s) => s.playing);
  const snapEnabled = usePlayer((s) => s.snapEnabled);
  const loopEnabled = usePlayer((s) => s.loopEnabled);
  const loopA = usePlayer((s) => s.loopA);
  const loopB = usePlayer((s) => s.loopB);
  const setSnapEnabledFromStore = usePlayer.setState;

  const mode = project.syncMode;
  const duration = project.duration;

  const entries: LineEntry[] = [];
  project.sections.forEach((section) => {
    section.lines.forEach((line) => {
      if (line.text.trim()) entries.push({ line, section, index: entries.length });
    });
  });

  const activeEntry = entries.find((e) => e.line.id === selectedLineId) ?? entries[0] ?? null;
  const activeLine = activeEntry?.line ?? null;
  const activeEntryIndex = activeEntry ? entries.findIndex((e) => e.line.id === activeEntry.line.id) : -1;
  const sectionInfo = activeEntry ? sectionTypeInfo(activeEntry.section.type) : null;

  const wordList: Word[] = activeLine?.words ?? [];
  const currentWord: Word | null =
    mode === 'word' && activeLine
      ? wordList.find((w) => w.id === selectedWordId) ??
        wordList.find((w) => !wordDone(w)) ??
        wordList[0] ??
        null
      : null;

  const lineAction: 'start' | 'end' | 'retap' = !activeLine
    ? 'start'
    : activeLine.start == null
      ? 'start'
      : activeLine.end == null || activeLine.end <= activeLine.start
        ? 'end'
        : 'retap';
  const wordAction: 'start' | 'end' | 'retap' = !currentWord
    ? 'start'
    : currentWord.start == null
      ? 'start'
      : currentWord.end == null || currentWord.end <= currentWord.start
        ? 'end'
        : 'retap';
  const action = mode === 'sentence' ? lineAction : wordAction;

  const audioReady = !!url && ready;

  if (!project.audio) {
    return (
      <div className="space-y-3">
        <EmptyHint>
          <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-ink-800 text-accent-soft">
            <Music2 size={20} />
          </span>
          Import a song and add lyrics first. Then you can sync every line by tapping along.
        </EmptyHint>
        <Button variant="primary" full onClick={() => setTab('lyrics')}>
          Go to song & lyrics
        </Button>
      </div>
    );
  }

  const handleModeChange = (next: 'sentence' | 'word') => {
    if (next === mode) return;
    update(
      (d) => {
        setSyncMode(d, next);
        if (next === 'word') prepareWords(d);
      },
      { history: false }
    );
    if (next === 'word' && activeLine && !selectedWordId) {
      const first = activeLine.words.find((w) => !wordDone(w)) ?? activeLine.words[0];
      if (first) selectWord(activeLine.id, first.id);
    }
  };

  const selectEntry = (entry: LineEntry, seek = true) => {
    selectLine(entry.line.id);
    if (mode === 'word') {
      const first = entry.line.words.find((w) => !wordDone(w)) ?? entry.line.words[0];
      if (first) selectWord(entry.line.id, first.id);
    }
    if (seek) {
      const target = entry.line.start ?? entry.line.words.find((w) => w.start != null)?.start ?? null;
      if (target != null) seekAudio(Math.max(0, target - 0.08));
    }
  };

  const goStep = (delta: number) => {
    if (entries.length === 0) return;
    const base = activeEntryIndex >= 0 ? activeEntryIndex : 0;
    const next = entries[clamp(base + delta, 0, entries.length - 1)];
    if (next) selectEntry(next, true);
  };

  const advanceAfterLine = (lineId: string) => {
    const idx = entries.findIndex((e) => e.line.id === lineId);
    const next = entries[idx + 1];
    if (!next) return;
    selectLine(next.line.id);
    if (mode === 'word') {
      const first = next.line.words.find((w) => !wordDone(w)) ?? next.line.words[0];
      if (first) selectWord(next.line.id, first.id);
    }
  };

  const handleTap = () => {
    if (!activeLine) {
      toast.info('Add a lyric line on the Lyrics tab first.');
      return;
    }
    if (!audioReady) {
      toast.info('Wait for the song to finish loading, then try again.');
      return;
    }
    const lineId = activeLine.id;
    const now = clamp(getAudioTime(), 0, duration);

    if (mode === 'sentence') {
      if (action === 'start') {
        update((d) => applyLineRange(d, lineId, now, null));
      } else if (action === 'end') {
        const start = activeLine.start ?? now;
        const end = clamp(Math.max(now, start + MIN_LINE_DURATION), 0, duration);
        update((d) => applyLineRange(d, lineId, start, end));
        advanceAfterLine(lineId);
      } else {
        update((d) => applyLineRange(d, lineId, null, null));
      }
      return;
    }

    const word = currentWord;
    if (!word) {
      toast.info('This line has no words to sync.');
      return;
    }
    const wordId = word.id;
    const wordIndex = wordList.findIndex((w) => w.id === wordId);
    if (wordAction === 'start') {
      update((d) => applyWordRange(d, lineId, wordId, now, null));
      selectWord(lineId, wordId);
    } else if (wordAction === 'end') {
      const start = word.start ?? now;
      const end = clamp(Math.max(now, start + 0.06), 0, duration);
      update((d) => applyWordRange(d, lineId, wordId, start, end));
      const nextWord = wordList[wordIndex + 1];
      if (nextWord) {
        selectWord(lineId, nextWord.id);
      } else {
        advanceAfterLine(lineId);
      }
    } else {
      update((d) => applyWordRange(d, lineId, wordId, null, null));
      selectWord(lineId, wordId);
    }
  };

  // Manual sentence start/end.
  const commitLineStart = (t: number) => {
    if (!activeLine) return;
    update((d) => {
      const pos = locateLine(d, activeLine.id);
      if (!pos) return;
      applyLineRange(d, activeLine.id, t, pos.line.end);
    });
  };
  const commitLineEnd = (t: number) => {
    if (!activeLine) return;
    update((d) => {
      const pos = locateLine(d, activeLine.id);
      if (!pos) return;
      const end = clamp(t, 0, duration);
      const start = pos.line.start == null ? Math.max(0, end - 0.8) : Math.min(pos.line.start, end - MIN_LINE_DURATION);
      applyLineRange(d, activeLine.id, Math.max(0, start), end);
    });
  };

  // Manual word start/end.
  const commitWordStart = (t: number) => {
    if (!activeLine || !currentWord) return;
    update((d) => {
      const pos = locateLine(d, activeLine.id);
      const w = pos?.line.words.find((x) => x.id === currentWord.id);
      if (!pos || !w) return;
      applyWordRange(d, activeLine.id, currentWord.id, t, w.end != null && w.end > t + 0.03 ? w.end : null);
    });
  };
  const commitWordEnd = (t: number) => {
    if (!activeLine || !currentWord) return;
    update((d) => {
      const pos = locateLine(d, activeLine.id);
      const w = pos?.line.words.find((x) => x.id === currentWord.id);
      if (!pos || !w) return;
      const end = clamp(t, 0, duration);
      const start = w.start == null ? Math.max(0, end - 0.3) : Math.min(w.start, end - 0.04);
      applyWordRange(d, activeLine.id, currentWord.id, Math.max(0, start), end);
    });
  };

  const handleSetA = () => {
    const t = getAudioTime();
    const state = usePlayer.getState();
    const b = state.loopB != null && state.loopB > t + 0.15 ? state.loopB : null;
    setLoop({ loopA: t, loopB: b, loopEnabled: true });
  };
  const handleSetB = () => {
    const t = getAudioTime();
    const state = usePlayer.getState();
    const a = state.loopA ?? 0;
    if (t <= a + 0.1) {
      toast.info('Move the playhead after loop point A first, then set B.');
      return;
    }
    setLoop({ loopA: a, loopB: t, loopEnabled: true });
  };

  const handleAutoFit = (overwrite: boolean) => {
    if (!project.analysis) {
      toast.info('Analyze the song first (Lyrics tab → Song → Analyze audio).');
      return;
    }
    if (!project.analysis.syllables || project.analysis.syllables.length === 0) {
      toast.info('No vocal pulses found. Analyze the song again on the Lyrics tab, then try again.');
      return;
    }
    let result: AutoFitResult = { lines: 0, words: 0, syllables: 0, pulses: 0 };
    update((d) => {
      result = autoFitLyrics(d, { overwrite });
    });
    if (result.lines === 0) {
      toast.info(
        overwrite
          ? 'Add lyrics first.'
          : 'No unsynced lines left. Use “Fit all lines” to replace existing timings.'
      );
      return;
    }
    toast.success(
      `Fitted ${result.lines} ${result.lines === 1 ? 'line' : 'lines'} to ${result.pulses} vocal pulses. Play it back and adjust by ear.`
    );
  };

  const handleSuggest = (overwrite: boolean) => {
    if (!project.analysis) {
      toast.info('Analyze the song first (Lyrics tab → Song → Analyze audio).');
      return;
    }
    let count = 0;
    update((d) => {
      count = suggestTimings(d, { overwrite, snapToBeats: snapEnabled, mode: d.syncMode });
    });
    if (count === 0) {
      toast.info(overwrite ? 'Add lyrics first.' : 'No unsynced lines, or no free audio time left for them. Use “Suggest for all lines” to replace existing timings.');
    } else {
      toast.success(`Suggested timing for ${count} ${count === 1 ? 'line' : 'lines'}. Play through and adjust by ear.`);
    }
  };

  const selectedTimingText = activeLine
    ? hasValidTiming(activeLine)
      ? `${formatTime(activeLine.start, true)} → ${formatTime(activeLine.end, true)}`
      : activeLine.start != null
        ? `Start ${formatTime(activeLine.start, true)} · end not set`
        : 'No timing yet'
    : '';

  const tapTitle =
    mode === 'sentence'
      ? action === 'start'
        ? 'Tap when this line starts'
        : action === 'end'
          ? 'Tap when this line ends'
          : 'Re-tap this line'
      : action === 'start'
        ? `Tap when “${currentWord?.text ?? ''}” starts`
        : action === 'end'
          ? `Tap when “${currentWord?.text ?? ''}” ends`
          : `Re-tap “${currentWord?.text ?? ''}”`;

  const tapSubtitle =
    mode === 'sentence'
      ? activeLine
        ? `${activeEntry?.section.label ?? ''} · ${activeLine.text}`
        : 'No lyric line selected'
      : activeLine && currentWord
        ? `${activeEntry?.section.label ?? ''} · word ${wordList.findIndex((w) => w.id === currentWord.id) + 1} of ${wordList.length}`
        : 'No word selected';

  return (
    <div className="space-y-3">
      <PreviewCanvas project={project} maxHeight={Math.max(130, Math.min(232, Math.round(viewportHeight * 0.24)))} />

      <Panel contentClassName="space-y-2.5">
        <TransportBar />

        <Segmented
          ariaLabel="Synchronization mode"
          value={mode}
          onChange={handleModeChange}
          options={[
            { value: 'sentence', label: 'Sentence mode', icon: <AlignLeft size={14} /> },
            { value: 'word', label: 'Word mode', icon: <Type size={14} /> }
          ]}
        />

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            aria-pressed={snapEnabled}
            onClick={() => setSnapEnabledFromStore({ snapEnabled: !snapEnabled })}
            className={cx(
              'inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition active:scale-95',
              snapEnabled
                ? 'border-accent/50 bg-accent/20 text-white'
                : 'border-white/[0.08] bg-ink-900/60 text-slate-400'
            )}
          >
            <Magnet size={13} />
            Snap to beat
          </button>
          <button
            type="button"
            aria-pressed={loopEnabled}
            onClick={() => setLoop({ loopEnabled: !loopEnabled })}
            className={cx(
              'inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition active:scale-95',
              loopEnabled
                ? 'border-accent-cyan/50 bg-cyan-500/15 text-cyan-100'
                : 'border-white/[0.08] bg-ink-900/60 text-slate-400'
            )}
          >
            <Repeat size={13} />
            Loop
          </button>
          <button
            type="button"
            disabled={!audioReady}
            onClick={handleSetA}
            className="h-9 rounded-lg border border-white/[0.08] bg-ink-900/60 px-2.5 text-[11px] font-semibold text-slate-300 active:scale-95 disabled:opacity-35"
          >
            Set A
          </button>
          <button
            type="button"
            disabled={!audioReady}
            onClick={handleSetB}
            className="h-9 rounded-lg border border-white/[0.08] bg-ink-900/60 px-2.5 text-[11px] font-semibold text-slate-300 active:scale-95 disabled:opacity-35"
          >
            Set B
          </button>
          {(loopA != null || loopB != null) && (
            <button
              type="button"
              aria-label="Clear loop points"
              onClick={clearLoop}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-ink-900/60 text-slate-400 active:scale-90"
            >
              <X size={14} />
            </button>
          )}
          {loopEnabled && (
            <span className="ml-auto font-mono text-[10px] text-cyan-200/80">
              {formatTime(loopA ?? 0, true)} – {formatTime(loopB ?? duration, true)}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={handleTap}
          disabled={!activeLine}
          className={cx(
            'relative flex min-h-[62px] w-full items-center gap-3 overflow-hidden rounded-2xl px-4 py-2.5 text-left text-white transition active:scale-[0.985] disabled:opacity-40',
            action === 'end'
              ? 'bg-gradient-to-r from-fuchsia-500 via-pink-500 to-rose-500 shadow-[0_10px_28px_rgba(244,114,182,0.3)]'
              : action === 'retap'
                ? 'border border-white/10 bg-ink-700'
                : 'bg-gradient-to-r from-violet-500 via-fuchsia-500 to-cyan-500 shadow-[0_10px_28px_rgba(139,92,246,0.3)]'
          )}
        >
          <span
            className={cx(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15',
              playing && action !== 'retap' && 'animate-pulse'
            )}
          >
            {action === 'end' ? <Flag size={19} /> : <span className="font-mono text-[11px] font-bold">{action === 'retap' ? '↺' : 'TAP'}</span>}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-bold leading-tight">{tapTitle}</span>
            <span className="mt-0.5 block truncate text-[11px] text-white/70">{tapSubtitle}</span>
          </span>
        </button>
        <p className="text-center text-[10.5px] leading-snug text-slate-500">
          {audioReady
            ? playing
              ? 'Playback is running. Tap on the exact moment you hear it.'
              : 'Press play, then tap along. Tapping never stops the music.'
            : 'Song is still loading…'}
        </p>
      </Panel>

      <Timeline project={project} selectedLineId={activeLine?.id ?? null} onSelectLine={(id) => selectLine(id)} />

      {/* Selected line + manual timing */}
      <Panel
        title={mode === 'sentence' ? 'Selected line' : 'Selected word'}
        icon={sectionInfo ? <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: sectionInfo.color }} /> : undefined}
        action={
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous line"
              disabled={activeEntryIndex <= 0}
              onClick={() => goStep(-1)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-ink-800 text-slate-200 active:scale-90 disabled:opacity-30"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              type="button"
              aria-label="Next line"
              disabled={activeEntryIndex < 0 || activeEntryIndex >= entries.length - 1}
              onClick={() => goStep(1)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-ink-800 text-slate-200 active:scale-90 disabled:opacity-30"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        }
      >
        {!activeLine ? (
          <EmptyHint>
            No lyric lines yet. Add lyrics on the Lyrics tab, then come back to sync them.
          </EmptyHint>
        ) : (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5">
              <span
                className="mt-0.5 shrink-0 rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                style={{
                  color: sectionInfo?.color ?? '#a78bfa',
                  backgroundColor: `${sectionInfo?.color ?? '#a78bfa'}1f`
                }}
              >
                {activeEntry?.section.label}
              </span>
              <p className="min-w-0 flex-1 text-sm font-semibold leading-snug text-white">{activeLine.text}</p>
            </div>

            {mode === 'sentence' ? (
              <>
                <p className="font-mono text-[11px] text-slate-400">{selectedTimingText}</p>
                <div className="grid grid-cols-2 gap-2">
                  <TimeField label="Start" value={activeLine.start} disabled={!audioReady} duration={duration} onCommit={commitLineStart} />
                  <TimeField label="End" value={activeLine.end} disabled={!audioReady} duration={duration} onCommit={commitLineEnd} />
                </div>
                <p className="text-[11px] leading-snug text-slate-500">
                  Use “Now” to grab the playhead, or type a timestamp. Words inside the line are spaced automatically.
                </p>
              </>
            ) : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {wordList.map((word, idx) => {
                    const current = currentWord?.id === word.id;
                    const complete = wordDone(word);
                    const partial = word.start != null && (word.end == null || word.end <= word.start);
                    return (
                      <button
                        key={word.id}
                        type="button"
                        onClick={() => selectWord(activeLine.id, word.id)}
                        aria-pressed={current}
                        className={cx(
                          'flex min-h-[44px] flex-col items-center justify-center rounded-xl border px-2.5 py-1 text-sm transition active:scale-95',
                          current
                            ? 'border-accent bg-accent/25 font-semibold text-white shadow-glow'
                            : complete
                              ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-100'
                              : partial
                                ? 'border-amber-500/30 bg-amber-500/10 text-amber-100'
                                : 'border-white/[0.08] bg-ink-900/60 text-slate-300'
                        )}
                      >
                        <span className="max-w-[140px] truncate">{word.text}</span>
                        <span className="font-mono text-[9px] leading-tight text-slate-400">
                          {word.start != null ? formatTime(word.start, true) : `#${idx + 1}`}
                          {complete ? ` → ${formatTime(word.end, true)}` : partial ? ' → ?' : ''}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {!currentWord ? (
                  <EmptyHint>This line has no words. Edit the line text on the Lyrics tab.</EmptyHint>
                ) : (
                  <>
                    <p className="font-mono text-[11px] text-slate-400">
                      {currentWord.text}:{' '}
                      {wordDone(currentWord)
                        ? `${formatTime(currentWord.start, true)} → ${formatTime(currentWord.end, true)}`
                        : currentWord.start != null
                          ? `start ${formatTime(currentWord.start, true)} · end not set`
                          : 'no timing yet'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <TimeField label="Word start" value={currentWord.start} disabled={!audioReady} duration={duration} onCommit={commitWordStart} />
                      <TimeField label="Word end" value={currentWord.end} disabled={!audioReady} duration={duration} onCommit={commitWordEnd} />
                    </div>
                    <p className="text-[11px] leading-snug text-slate-500">
                      Tap a word chip to edit it, then use the big tap button or type exact times. Words highlight one by one as
                      the song plays.
                    </p>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </Panel>

      {/* Local automatic fit (signal analysis only) */}
      <Panel
        title="Auto-fit lyrics to the song"
        icon={<WandSparkles size={17} />}
        subtitle="Lines up the syllables of your lyric text with vocal pulses found in the audio. No AI and no speech recognition: the words come from you, the app sets the line and word timings. Always review by ear."
      >
        {!project.analysis ? (
          <p className="text-xs leading-relaxed text-amber-300/90">
            No audio analysis yet. Analyze the song on the Lyrics tab to unlock auto-fit.
          </p>
        ) : (
          <div className="space-y-2.5">
            <div className="grid gap-2 sm:grid-cols-2">
              <Button onClick={() => handleAutoFit(false)} disabled={entries.length === 0}>
                <WandSparkles size={15} />
                Fit unsynced lines
              </Button>
              <Button variant="secondary" onClick={() => handleAutoFit(true)} disabled={entries.length === 0}>
                <WandSparkles size={15} />
                Fit all lines
              </Button>
            </div>
            {!project.analysis.syllables?.length && (
              <p className="text-[11px] leading-snug text-amber-300/90">
                This song was analyzed before vocal pulse detection was added. Analyze it again on the Lyrics tab.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2">
              <span className="mr-auto text-[11px] text-slate-500">Rough spread without syllable match:</span>
              <button
                type="button"
                onClick={() => handleSuggest(false)}
                disabled={entries.length === 0}
                className="h-9 rounded-lg border border-white/10 bg-ink-800 px-2.5 text-[11px] font-semibold text-slate-300 active:scale-95 disabled:opacity-35"
              >
                <Sparkles size={12} className="mr-1 inline" />
                Unsynced
              </button>
              <button
                type="button"
                onClick={() => handleSuggest(true)}
                disabled={entries.length === 0}
                className="h-9 rounded-lg border border-white/10 bg-ink-800 px-2.5 text-[11px] font-semibold text-slate-300 active:scale-95 disabled:opacity-35"
              >
                <Sparkles size={12} className="mr-1 inline" />
                All
              </button>
            </div>
          </div>
        )}
      </Panel>

      {/* Line list */}
      <Panel
        title="Lines"
        subtitle={`${entries.length} ${entries.length === 1 ? 'line' : 'lines'} · tap a line to jump to it`}
        contentClassName="space-y-1.5"
      >
        {entries.length === 0 ? (
          <EmptyHint>No lyric lines yet.</EmptyHint>
        ) : (
          <div className="thin-scroll max-h-[290px] space-y-1.5 overflow-y-auto pr-0.5">
            {entries.map((entry) => {
              const selected = activeLine?.id === entry.line.id;
              const info = sectionTypeInfo(entry.section.type);
              const timed = hasValidTiming(entry.line);
              const partial = entry.line.start != null && !timed;
              const wordsDone = entry.line.words.filter(wordDone).length;
              return (
                <button
                  key={entry.line.id}
                  type="button"
                  onClick={() => selectEntry(entry)}
                  className={cx(
                    'flex min-h-[52px] w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition active:scale-[0.99]',
                    selected ? 'border-accent/50 bg-accent/[0.1]' : 'border-white/[0.06] bg-ink-900/40 hover:bg-ink-900/70'
                  )}
                >
                  <span className="w-5 shrink-0 text-center font-mono text-[10px] text-slate-500">{entry.index + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: info.color }} />
                      <span className="truncate text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        {entry.section.label}
                      </span>
                    </span>
                    <span className={cx('mt-0.5 block truncate text-[13px]', selected ? 'text-white' : 'text-slate-200')}>
                      {entry.line.text}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    {timed ? (
                      <>
                        <span className="flex items-center justify-end gap-1 font-mono text-[10px] text-emerald-300">
                          <Check size={11} />
                          {formatTime(entry.line.start)}
                        </span>
                        {mode === 'word' && (
                          <span className="mt-0.5 block font-mono text-[9px] text-slate-500">
                            {wordsDone}/{entry.line.words.length} words
                          </span>
                        )}
                      </>
                    ) : partial ? (
                      <span className="font-mono text-[10px] text-amber-300">in progress</span>
                    ) : (
                      <span className="font-mono text-[10px] text-slate-500">unsynced</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </Panel>

      {!audioReady && url && (
        <p className="flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 size={14} className="animate-spin" /> Loading song…
        </p>
      )}
    </div>
  );
}
