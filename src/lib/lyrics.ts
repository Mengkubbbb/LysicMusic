import type { AudioAnalysis, LyricLine, Project, Section, SectionType, Word } from '../types';
import { makeId } from './id';

export const SECTION_TYPES: { type: SectionType; label: string; color: string }[] = [
  { type: 'verse', label: 'Verse', color: '#8b5cf6' },
  { type: 'chorus', label: 'Chorus', color: '#f472b6' },
  { type: 'prechorus', label: 'Pre-Chorus', color: '#fb923c' },
  { type: 'bridge', label: 'Bridge', color: '#22d3ee' },
  { type: 'intro', label: 'Intro', color: '#94a3b8' },
  { type: 'outro', label: 'Outro', color: '#94a3b8' },
  { type: 'custom', label: 'Custom', color: '#a3e635' }
];

export function sectionTypeInfo(type: SectionType) {
  return SECTION_TYPES.find((s) => s.type === type) ?? SECTION_TYPES[SECTION_TYPES.length - 1];
}

export function sectionTypeLabel(type: SectionType): string {
  return sectionTypeInfo(type).label;
}

export function inferSectionType(label: string): SectionType {
  const l = label.toLowerCase();
  if (l.includes('pre') && l.includes('chorus')) return 'prechorus';
  if (l.includes('chorus') || l.includes('hook') || l.includes('refrain')) return 'chorus';
  if (l.includes('verse')) return 'verse';
  if (l.includes('bridge')) return 'bridge';
  if (l.includes('intro')) return 'intro';
  if (l.includes('outro') || l.includes('ending')) return 'outro';
  return 'custom';
}

export function tokenizeWords(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

export function makeWords(text: string): Word[] {
  return tokenizeWords(text).map((w) => ({ id: makeId('w'), text: w, start: null, end: null }));
}

export function makeLine(text: string): LyricLine {
  const clean = text.replace(/\s+/g, ' ').trim();
  return { id: makeId('l'), text: clean, start: null, end: null, words: makeWords(clean) };
}

export function makeSection(type: SectionType, label?: string, lines: LyricLine[] = []): Section {
  return { id: makeId('s'), type, label: label ?? sectionTypeLabel(type), lines };
}

export function hasValidTiming(line: { start: number | null; end: number | null }): boolean {
  return line.start != null && line.end != null && Number.isFinite(line.start) && Number.isFinite(line.end) && line.end > line.start;
}

/** Distribute a line's time range over its words, weighted by word length. */
export function distributeWords(words: Word[], start: number | null, end: number | null): Word[] {
  if (start == null || end == null || !(end > start)) {
    return words.map((w) => ({ ...w, start: null, end: null }));
  }
  if (words.length === 0) return [];
  const weights = words.map((w) => Math.max(1, w.text.replace(/[^\p{L}\p{N}]/gu, '').length || w.text.length));
  const total = weights.reduce((a, b) => a + b, 0);
  let cursor = start;
  return words.map((w, i) => {
    const span = ((end - start) * weights[i]) / total;
    const wStart = cursor;
    const wEnd = i === words.length - 1 ? end : cursor + span;
    cursor = wEnd;
    return { ...w, start: Math.round(wStart * 1000) / 1000, end: Math.round(wEnd * 1000) / 1000 };
  });
}

/** Rebuild words after a line's text changes, keeping line-level timing. */
export function rebuildWordsForLine(line: LyricLine): LyricLine {
  const words = makeWords(line.text);
  return { ...line, words: distributeWords(words, line.start, line.end) };
}

export interface ParsedBlock {
  explicitLabel: string | null;
  lines: string[];
}

export function splitLyricBlocks(input: string): ParsedBlock[] {
  const rows = input.replace(/\r\n?/g, '\n').split('\n');
  const blocks: ParsedBlock[] = [];
  let current: ParsedBlock | null = null;
  const flush = () => {
    if (current && current.lines.length > 0) blocks.push(current);
    current = null;
  };
  for (const row of rows) {
    const line = row.trim();
    const header = line.match(/^\[(.+?)\]$/);
    if (header) {
      flush();
      current = { explicitLabel: header[1].trim(), lines: [] };
      continue;
    }
    if (!line) {
      flush();
      continue;
    }
    if (!current) current = { explicitLabel: null, lines: [] };
    current.lines.push(line);
  }
  flush();
  return blocks;
}

/**
 * Turns typed or pasted text into sections.
 * - `[Verse 1]` style headers become explicit sections.
 * - Blank lines separate blocks.
 * - Repeated blocks without headers are detected as choruses.
 * - A long single block is split into 4-line verses.
 */
export function parseLyrics(input: string): Section[] {
  const blocks = splitLyricBlocks(input);
  if (blocks.length === 0) return [];

  const hasHeaders = blocks.some((b) => b.explicitLabel);
  if (hasHeaders) {
    const counters = new Map<SectionType, number>();
    return blocks.map((block) => {
      const label = block.explicitLabel ?? 'Section';
      const type = block.explicitLabel ? inferSectionType(block.explicitLabel) : 'verse';
      let finalLabel = label;
      if (!block.explicitLabel) {
        const n = (counters.get(type) ?? 0) + 1;
        counters.set(type, n);
        finalLabel = `${sectionTypeLabel(type)} ${n}`;
      }
      return makeSection(type, finalLabel, block.lines.map(makeLine));
    });
  }

  // No headers: expand a single long block into smaller blocks first.
  const expanded: string[][] = [];
  for (const block of blocks) {
    if (blocks.length === 1 && block.lines.length > 8) {
      for (let i = 0; i < block.lines.length; i += 4) expanded.push(block.lines.slice(i, i + 4));
    } else if (block.lines.length > 12) {
      for (let i = 0; i < block.lines.length; i += 6) expanded.push(block.lines.slice(i, i + 6));
    } else {
      expanded.push(block.lines);
    }
  }

  const keyOf = (lines: string[]) => lines.join('\n').toLowerCase().replace(/[^\p{L}\p{N}\n]/gu, '').trim();
  const counts = new Map<string, number>();
  expanded.forEach((lines) => counts.set(keyOf(lines), (counts.get(keyOf(lines)) ?? 0) + 1));

  let verse = 0;
  let chorus = 0;
  return expanded.map((lines) => {
    const repeated = expanded.length > 1 && (counts.get(keyOf(lines)) ?? 0) > 1;
    if (repeated) {
      chorus += 1;
      return makeSection('chorus', 'Chorus', lines.map(makeLine));
    }
    verse += 1;
    return makeSection('verse', `Verse ${verse}`, lines.map(makeLine));
  });
}

export function flattenLines(project: Pick<Project, 'sections'>): LyricLine[] {
  const out: LyricLine[] = [];
  for (const section of project.sections) for (const line of section.lines) out.push(line);
  return out;
}

export function countLines(project: Pick<Project, 'sections'>): { total: number; timed: number } {
  const lines = flattenLines(project);
  return { total: lines.length, timed: lines.filter(hasValidTiming).length };
}

export interface LyricState {
  activeIndex: number;
  active: LyricLine | null;
  next: LyricLine | null;
  /** Progress through the active line, 0..1. */
  lineProgress: number;
}

export function getActiveLyricState(lines: LyricLine[], time: number): LyricState {
  const timed = lines.map((line, index) => ({ line, index })).filter(({ line }) => hasValidTiming(line));
  // Choose the latest line that has started and still covers the time.
  let activeEntry: { line: LyricLine; index: number } | null = null;
  for (const entry of timed) {
    if (entry.line.start! <= time && time < entry.line.end!) {
      if (!activeEntry || entry.line.start! >= activeEntry.line.start!) activeEntry = entry;
    }
  }
  if (!activeEntry) return { activeIndex: -1, active: null, next: null, lineProgress: 0 };
  const nextEntry = timed.find((e) => e.line.start! > activeEntry!.line.start! && e.index !== activeEntry!.index) ?? null;
  const start = activeEntry.line.start!;
  const end = activeEntry.line.end!;
  return {
    activeIndex: activeEntry.index,
    active: activeEntry.line,
    next: nextEntry && nextEntry.line.start! >= end - 0.02 ? nextEntry.line : null,
    lineProgress: Math.min(1, Math.max(0, (time - start) / (end - start)))
  };
}

/** Finds a line and its containing section. Returns indices or null. */
export function findLine(project: Project, lineId: string): { sectionIndex: number; lineIndex: number } | null {
  for (let s = 0; s < project.sections.length; s++) {
    const lineIndex = project.sections[s].lines.findIndex((l) => l.id === lineId);
    if (lineIndex >= 0) return { sectionIndex: s, lineIndex };
  }
  return null;
}

/** Nearest beat within tolerance, or the original time. */
export function snapToBeat(time: number, analysis: AudioAnalysis | null, tolerance = 0.25): number {
  if (!analysis || analysis.beats.length === 0) return time;
  const beats = analysis.beats;
  let lo = 0;
  let hi = beats.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (beats[mid] < time) lo = mid + 1;
    else hi = mid;
  }
  const candidates = [beats[lo], beats[Math.max(0, lo - 1)]];
  let best = time;
  let bestDist = tolerance;
  for (const c of candidates) {
    const d = Math.abs(c - time);
    if (d < bestDist) {
      bestDist = d;
      best = c;
    }
  }
  return best;
}

export function nearestBeat(time: number, analysis: AudioAnalysis | null): number | null {
  if (!analysis || analysis.beats.length === 0) return null;
  const beats = analysis.beats;
  let lo = 0;
  let hi = beats.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (beats[mid] < time) lo = mid + 1;
    else hi = mid;
  }
  let best = beats[lo];
  let dist = Math.abs(beats[lo] - time);
  if (lo > 0 && Math.abs(beats[lo - 1] - time) < dist) best = beats[lo - 1];
  return best;
}
