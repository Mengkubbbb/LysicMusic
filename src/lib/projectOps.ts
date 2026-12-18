import type { LyricLine, Project, Section, SectionType, SyncMode, Word } from '../types';
import { makeId } from './id';
import { clamp, roundTo } from './time';
import {
  distributeWords,
  flattenLines,
  hasValidTiming,
  makeLine,
  makeSection,
  makeWords,
  sectionTypeLabel
} from './lyrics';
import { DEFAULT_STYLE, DEFAULT_PROJECT_NAME } from './templates';

export const MIN_LINE_DURATION = 0.12;

export function createProject(name = DEFAULT_PROJECT_NAME): Project {
  const now = Date.now();
  return {
    schemaVersion: 1,
    id: makeId('p'),
    name: name.trim() || DEFAULT_PROJECT_NAME,
    createdAt: now,
    updatedAt: now,
    audio: null,
    duration: 0,
    sections: [],
    style: { ...DEFAULT_STYLE },
    analysis: null,
    syncMode: 'sentence'
  };
}

export function locateLine(project: Project, lineId: string): { section: Section; line: LyricLine } | null {
  for (const section of project.sections) {
    const line = section.lines.find((l) => l.id === lineId);
    if (line) return { section, line };
  }
  return null;
}

/** Applies a new range to a line. Existing word timings are scaled; new timings are distributed. */
export function applyLineRange(project: Project, lineId: string, start: number | null, end: number | null): void {
  const found = locateLine(project, lineId);
  if (!found) return;
  const line = found.line;
  const dur = project.duration || Number.MAX_SAFE_INTEGER;
  let s = start;
  let e = end;
  const newValid = s != null && e != null && Number.isFinite(s) && Number.isFinite(e) && e > s;
  if (newValid) {
    s = clamp(roundTo(s!), 0, Math.max(0, dur - 0.02));
    e = clamp(roundTo(e!), Math.min(dur, (s ?? 0) + MIN_LINE_DURATION), dur);
    if (e <= s!) e = Math.min(dur, s! + MIN_LINE_DURATION);
  }
  const oldValid = hasValidTiming(line) && line.start != null && line.end != null;
  const oldStart = line.start ?? 0;
  const oldEnd = line.end ?? 0;
  const anyWordTimed = line.words.some((w) => w.start != null || w.end != null);

  line.start = newValid ? s : start;
  line.end = newValid ? e : end;

  if (newValid && s != null && e != null) {
    if (oldValid && anyWordTimed) {
      // Scale every existing word timing with the line so partially synced words keep their place.
      const oldSpan = oldEnd - oldStart;
      const map = (t: number) => s! + clamp((t - oldStart) / oldSpan, 0, 1) * (e! - s!);
      line.words = line.words.map((w) => {
        const ws = w.start != null ? roundTo(map(w.start)) : null;
        let we = w.end != null ? roundTo(map(w.end)) : null;
        if (ws != null && we != null && we <= ws) we = roundTo(Math.min(e!, ws + 0.01));
        return { ...w, start: ws, end: we };
      });
    } else {
      line.words = line.words.length > 0 ? distributeWords(line.words, s, e) : makeWords(line.text);
      if (line.words.length > 0 && line.words.every((w) => w.start == null)) {
        line.words = distributeWords(line.words, s, e);
      }
    }
  } else {
    line.words = line.words.map((w) => ({ ...w, start: null, end: null }));
  }
}

export function clearLineTiming(project: Project, lineId: string): void {
  const found = locateLine(project, lineId);
  if (!found) return;
  found.line.start = null;
  found.line.end = null;
  found.line.words = found.line.words.map((w) => ({ ...w, start: null, end: null }));
}

export function autoDistributeLineWords(project: Project, lineId: string): void {
  const found = locateLine(project, lineId);
  if (!found) return;
  const { line } = found;
  if (!hasValidTiming(line)) return;
  if (line.words.length === 0) line.words = makeWords(line.text);
  line.words = distributeWords(line.words, line.start, line.end);
}

/** Applies a word range and grows the parent line range to contain all timed words. */
export function applyWordRange(project: Project, lineId: string, wordId: string, start: number | null, end: number | null): void {
  const found = locateLine(project, lineId);
  if (!found) return;
  const line = found.line;
  const word = line.words.find((w) => w.id === wordId);
  if (!word) return;
  const dur = project.duration || Number.MAX_SAFE_INTEGER;
  let s = start != null ? clamp(roundTo(start), 0, dur) : null;
  let e = end != null ? clamp(roundTo(end), 0, dur) : null;
  if (s != null && e != null) {
    if (e <= s) e = Math.min(dur, s + 0.08);
    if (e <= s) s = Math.max(0, e - 0.08);
  }
  word.start = s;
  word.end = e;
  syncLineBoundsFromWords(line, dur);
}

function syncLineBoundsFromWords(line: LyricLine, dur: number): void {
  const starts = line.words.map((w) => w.start).filter((v): v is number => v != null);
  const ends = line.words.map((w) => w.end).filter((v): v is number => v != null);
  if (starts.length === 0 && ends.length === 0) {
    line.start = null;
    line.end = null;
    return;
  }
  line.start = clamp(roundTo(Math.min(...starts, ...ends)), 0, dur);
  line.end = clamp(roundTo(Math.max(...starts, ...ends)), 0, dur);
}

/** Updates a line's text and re-splits words. Keeps the line range and distributes words. */
export function setLineText(project: Project, lineId: string, text: string): void {
  const found = locateLine(project, lineId);
  if (!found) return;
  const line = found.line;
  const clean = text.replace(/\s+/g, ' ');
  line.text = clean;
  const words = makeWords(clean.trim());
  line.words = hasValidTiming(line) ? distributeWords(words, line.start, line.end) : words.map((w) => ({ ...w, start: null, end: null }));
}

/** Splits one line into two at a word boundary. The second line gets no timing yet. */
export function splitLine(project: Project, lineId: string): string | null {
  const found = locateLine(project, lineId);
  if (!found) return null;
  const words = found.line.text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return null;
  const mid = Math.ceil(words.length / 2);
  const first = words.slice(0, mid).join(' ');
  const second = words.slice(mid).join(' ');
  const { section, line } = found;
  const idx = section.lines.indexOf(line);
  const newLine = makeLine(second);
  setLineText(project, line.id, first);
  section.lines.splice(idx + 1, 0, newLine);
  return newLine.id;
}

export function addSection(project: Project, type: SectionType = 'verse'): Section {
  const count = project.sections.filter((s) => s.type === type).length + 1;
  const label = type === 'custom' ? 'Section' : `${sectionTypeLabel(type)} ${count}`;
  const section = makeSection(type, label, [makeLine('')]);
  project.sections.push(section);
  return section;
}

export function addLine(project: Project, sectionId: string): LyricLine | null {
  const section = project.sections.find((s) => s.id === sectionId);
  if (!section) return null;
  const line = makeLine('');
  section.lines.push(line);
  return line;
}

export function removeSection(project: Project, sectionId: string): void {
  project.sections = project.sections.filter((s) => s.id !== sectionId);
}

export function removeLine(project: Project, lineId: string): void {
  for (const section of project.sections) {
    const idx = section.lines.findIndex((l) => l.id === lineId);
    if (idx >= 0) {
      section.lines.splice(idx, 1);
      return;
    }
  }
}

export function moveSection(project: Project, sectionId: string, dir: -1 | 1): void {
  const idx = project.sections.findIndex((s) => s.id === sectionId);
  const target = idx + dir;
  if (idx < 0 || target < 0 || target >= project.sections.length) return;
  const [item] = project.sections.splice(idx, 1);
  project.sections.splice(target, 0, item);
}

export function renameSection(project: Project, sectionId: string, label: string): void {
  const section = project.sections.find((s) => s.id === sectionId);
  if (section) section.label = label;
}

/** Changes a section type and refreshes auto-generated labels. */
export function changeSectionType(project: Project, sectionId: string, type: SectionType): void {
  const section = project.sections.find((s) => s.id === sectionId);
  if (!section) return;
  const autoLabel = /^(Verse|Chorus|Pre-Chorus|Bridge|Intro|Outro|Custom|Section)( \d+)?$/i.test(section.label) || section.label === 'Section';
  section.type = type;
  if (autoLabel) {
    const count = project.sections.filter((s) => s.type === type && s.id !== sectionId).length + 1;
    section.label = type === 'custom' ? 'Section' : `${sectionTypeLabel(type)} ${count}`;
  }
}

export function setSyncMode(project: Project, mode: SyncMode): void {
  project.syncMode = mode;
}

/** Rebuilds words for all lines without touching valid timings (used when switching to word mode). */
export function prepareWords(project: Project): void {
  for (const line of flattenLines(project)) {
    if (line.words.length === 0 && line.text.trim()) line.words = makeWords(line.text);
    if (hasValidTiming(line) && line.words.some((w) => w.start == null)) {
      line.words = distributeWords(line.words, line.start, line.end);
    }
  }
}

export function nextWord(word: Word, words: Word[]): Word | null {
  const idx = words.findIndex((w) => w.id === word.id);
  return idx >= 0 && idx + 1 < words.length ? words[idx + 1] : null;
}
