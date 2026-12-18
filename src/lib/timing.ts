import type { AudioAnalysis, LyricLine, Project, Section, Word } from '../types';
import { distributeWords, hasValidTiming } from './lyrics';
import { clamp, roundTo } from './time';
import { applyLineRange, locateLine } from './projectOps';

/**
 * Builds rough timing suggestions from local audio analysis.
 *
 * This is NOT speech recognition. It maps line durations onto active (voiced/energetic)
 * regions of the track, weighted by line length, and optionally snaps boundaries to the
 * detected beat grid. Every suggestion stays fully editable.
 */
/** Removes already-used time ranges (for example lines that are already synced). */
function subtractRanges(
  regions: { start: number; end: number }[],
  exclude: { start: number; end: number }[]
): { start: number; end: number }[] {
  let current = regions.map((r) => ({ ...r }));
  for (const ex of exclude) {
    const next: { start: number; end: number }[] = [];
    for (const r of current) {
      if (ex.end <= r.start + 0.01 || ex.start >= r.end - 0.01) {
        next.push(r);
        continue;
      }
      if (ex.start > r.start + 0.05) next.push({ start: r.start, end: Math.min(ex.start, r.end) });
      if (ex.end < r.end - 0.05) next.push({ start: Math.max(ex.end, r.start), end: r.end });
    }
    current = next;
  }
  return current.filter((r) => r.end - r.start >= 0.2);
}

export function buildTimingSuggestions(
  lines: LyricLine[],
  analysis: AudioAnalysis | null,
  duration: number,
  snapToBeats: boolean,
  exclude: { start: number; end: number }[] = []
): Map<string, { start: number; end: number }> {
  const result = new Map<string, { start: number; end: number }>();
  const usable = lines.filter((l) => l.text.trim().length > 0);
  if (usable.length === 0 || duration <= 0) return result;

  // Prefer active regions only when they cover enough time to place every line.
  let base: { start: number; end: number }[] = [{ start: 0, end: duration }];
  if (analysis && analysis.vad.length > 0) {
    const active = analysis.vad
      .map((v) => ({ start: clamp(v.start, 0, duration), end: clamp(v.end, 0, duration) }))
      .filter((v) => v.end - v.start >= 0.2);
    const activeTotal = active.reduce((sum, v) => sum + (v.end - v.start), 0);
    if (activeTotal >= Math.min(duration * 0.05, usable.length * 0.9) && active[active.length - 1].end > active[0].start) {
      base = active;
    }
  }
  // Lines that are already timed keep their time, so only free regions are suggested for the rest.
  const regions = subtractRanges(base, exclude);
  if (regions.length === 0) return result;

  // Add small padding inside each free region so lines never touch a region edge.
  const inner = regions.map((r) => {
    const pad = Math.min(0.1, (r.end - r.start) * 0.02);
    return { start: r.start + pad, end: r.end - pad };
  });
  const totalInner = inner.reduce((sum, r) => sum + (r.end - r.start), 0);
  const weights = usable.map((l) => Math.max(8, l.text.replace(/\s+/g, '').length));
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const desired = weights.map((w) => (totalInner * w) / weightSum);

  // Group lines per free region. Lines fill a region in order, then move to the next region.
  // A line never spans across an already-timed range, so suggestions do not overlap existing timings.
  const groups: { region: number; lines: number[] }[] = [{ region: 0, lines: [] }];
  let regionIdx = 0;
  let remaining = inner[0].end - inner[0].start;
  usable.forEach((_, i) => {
    while (regionIdx < inner.length - 1 && remaining < desired[i] * 0.6) {
      regionIdx += 1;
      remaining = inner[regionIdx].end - inner[regionIdx].start;
      groups.push({ region: regionIdx, lines: [] });
    }
    groups[groups.length - 1].lines.push(i);
    remaining -= desired[i];
  });

  for (const group of groups) {
    if (group.lines.length === 0) continue;
    const r = inner[group.region];
    const capacity = Math.max(0.05, r.end - r.start);
    const groupWeight = group.lines.reduce((sum, i) => sum + weights[i], 0);
    let cursor = 0;
    for (const i of group.lines) {
      const span = (capacity * weights[i]) / groupWeight;
      const rawStart = r.start + cursor;
      cursor += span;
      const rawEnd = r.start + cursor;
      let start = clamp(rawStart, r.start, r.end);
      let end = clamp(rawEnd, r.start, r.end);
      if (snapToBeats && analysis && analysis.beats.length > 0) {
        start = clamp(nearestWithin(rawStart, analysis.beats, 0.35), r.start, r.end);
        end = clamp(nearestWithin(rawEnd, analysis.beats, 0.35), r.start, r.end);
      }
      if (end - start < 0.3) end = Math.min(r.end, start + 0.5);
      result.set(usable[i].id, { start: roundTo(start, 3), end: roundTo(end, 3) });
    }
  }
  return result;
}

function nearestWithin(time: number, beats: number[], tolerance: number): number {
  let best = time;
  let bestDist = tolerance;
  for (const b of beats) {
    const d = Math.abs(b - time);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

/**
 * Applies automatic timing suggestions to a draft project.
 * Returns how many lines were changed.
 */
export function suggestTimings(
  project: Project,
  options: { overwrite: boolean; snapToBeats: boolean; mode: 'sentence' | 'word' }
): number {
  const allLines: LyricLine[] = [];
  for (const section of project.sections) for (const line of section.lines) allLines.push(line);
  const targets = options.overwrite
    ? allLines.filter((l) => l.text.trim().length > 0)
    : allLines.filter((l) => l.text.trim().length > 0 && !hasValidTiming(l));
  if (targets.length === 0 || project.duration <= 0) return 0;
  const targetIds = new Set(targets.map((l) => l.id));
  const exclude = options.overwrite
    ? []
    : allLines
        .filter((l) => !targetIds.has(l.id) && hasValidTiming(l) && l.text.trim().length > 0)
        .map((l) => ({ start: l.start!, end: l.end! }));
  const suggestions = buildTimingSuggestions(targets, project.analysis, project.duration, options.snapToBeats, exclude);
  let changed = 0;
  for (const line of targets) {
    const s = suggestions.get(line.id);
    if (!s) continue;
    applyLineRange(project, line.id, s.start, s.end);
    if (options.mode === 'word') {
      const found = locateLine(project, line.id);
      if (found) found.line.words = distributeWords(found.line.words, s.start, s.end);
    }
    changed += 1;
  }
  return changed;
}

/** Make sure flattened section indexes stay aligned when sections are re-created (for tests). */
export function linesBySection(sections: Section[]): LyricLine[] {
  return sections.flatMap((s) => s.lines);
}

export function wordsAreTimed(words: Word[]): boolean {
  return words.length > 0 && words.every((w) => w.start != null && w.end != null && w.end > w.start!);
}
