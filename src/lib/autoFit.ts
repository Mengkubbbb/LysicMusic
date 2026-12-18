import type { Project, SyllablePeak, Word } from '../types';
import { distributeWords, hasValidTiming, makeWords } from './lyrics';
import { clamp, roundTo } from './time';
import { locateLine } from './projectOps';
import { countWordSyllables } from './syllables';

/**
 * Automatic lyric fit (no AI).
 *
 * The audio analysis finds syllable-like energy pulses in the vocal band. This module
 * lines up the syllables of the lyric text with those pulses, in order, using dynamic
 * programming. Pulses with no lyric (intros, breaks, outros) are skipped cheaply, weak
 * pulses are ignored, and a few lyric syllables can be missed when the audio has no clear
 * pulse. Line and word timings come from the matched pulses. Nothing here recognises
 * words; the text always comes from the user. Review by ear.
 */

export interface AutoFitOptions {
  /** Re-time lines that already have valid timings. */
  overwrite: boolean;
  /** Use these pulses instead of `analysis.syllables` (for tests). */
  peaks?: SyllablePeak[];
}

export interface AutoFitResult {
  /** Lines that received new timings. */
  lines: number;
  /** Words that received new timings. */
  words: number;
  /** Lyric syllables that were matched or missed. */
  syllables: number;
  /** Audio pulses that were available. */
  pulses: number;
}

interface Token {
  /** Index into the target line list. */
  line: number;
  /** Index of the word inside that line. */
  word: number;
  /** 0 = inside a word, 1 = first syllable of a word, 2 = first syllable of a line. */
  kind: 0 | 1 | 2;
}

/** Cost of a lyric syllable that has no pulse of its own (elision, detector miss, odd spelling). */
const MISS_COST = 0.3;
const MAX_MISS = 2;
const MAX_PULSES = 2000;
const MAX_TOKENS = 6000;
const MAX_SYLLABLES_PER_WORD = 12;

/**
 * Cost of leaving a pulse unused. Kept low: intros, breaks and outros are full of pulses
 * that have no lyric, so skipping them must stay cheap. Weak pulses are cheapest.
 */
function skipCost(peak: SyllablePeak): number {
  return 0.05 + 0.15 * clamp(peak.strength, 0, 1);
}

/** Cost of using a pulse for a lyric syllable. Weak pulses cost more than skipping them. */
function matchCost(peak: SyllablePeak): number {
  const weak = 1 - clamp(peak.strength, 0, 1);
  return 0.9 * weak * weak;
}

/** Cost of a time gap between two matched syllables. Lower is better. */
function gapCost(dt: number, kind: Token['kind']): number {
  if (kind === 2) {
    // Line break: a pause is natural. Short gaps are still allowed (fast singing).
    let c = 0.6 * Math.exp(-dt / 0.5);
    if (dt < 0.1) c += (0.1 - dt) * 30;
    // Very long pauses are possible (instrumental breaks) but should not be free.
    if (dt > 2.5) c += (dt - 2.5) * 0.3;
    return c;
  }
  const ideal = kind === 1 ? 0.3 : 0.24;
  let c = 0.5 * Math.pow(Math.log(Math.max(dt, 0.02) / ideal), 2);
  if (dt < 0.08) c += (0.08 - dt) * 45;
  if (dt > 1.1) c += (dt - 1.1) * 2.2;
  if (kind === 1 && dt < 0.13) c += 0.3;
  return c;
}

/**
 * Matches lyric syllable tokens to audio pulses in order.
 * Returns the matched pulse index for each token, or -1 when the token is skipped.
 */
export function alignSyllables(tokens: Token[], peaks: SyllablePeak[]): Int32Array {
  const S = tokens.length;
  const P = peaks.length;
  const matched = new Int32Array(S).fill(-1);
  if (S === 0 || P === 0) return matched;

  const prefix = new Float64Array(P + 1);
  for (let j = 0; j < P; j++) prefix[j + 1] = prefix[j] + skipCost(peaks[j]);
  const times = new Float64Array(P);
  for (let j = 0; j < P; j++) times[j] = peaks[j].time;

  const dp = new Float64Array(S * P).fill(Infinity);
  const back = new Int32Array(S * P).fill(-1); // (previous peak << 2) | missed tokens

  // First token can sit on any pulse; earlier pulses are skipped.
  for (let j = 0; j < P; j++) dp[j] = prefix[j] + matchCost(peaks[j]);

  for (let i = 1; i < S; i++) {
    const kind = tokens[i].kind;
    const limit = kind === 2 ? 6.0 : 2.2;
    const row = i * P;
    for (let j = 0; j < P; j++) {
      const tj = times[j];
      let best = Infinity;
      let bestBack = -1;
      for (let k = j - 1; k >= 0; k--) {
        const dt = tj - times[k];
        if (dt > limit) break;
        if (dt < 0.04) continue;
        const skippedBetween = prefix[j] - prefix[k + 1];
        const g = gapCost(dt, kind) + matchCost(peaks[j]);
        for (let m = 0; m <= MAX_MISS; m++) {
          const pi = i - m - 1;
          if (pi < 0) break;
          const prevCost = dp[pi * P + k];
          if (prevCost === Infinity) continue;
          const c = prevCost + m * MISS_COST + skippedBetween + g;
          if (c < best) {
            best = c;
            bestBack = (k << 2) | m;
          }
        }
      }
      dp[row + j] = best;
      back[row + j] = bestBack;
    }
  }

  // End: the last tokens may be missed, and pulses after the last match are skipped.
  let bestTotal = Infinity;
  let endToken = -1;
  let endPeak = -1;
  for (let m = 0; m <= MAX_MISS; m++) {
    const i = S - 1 - m;
    if (i < 0) break;
    for (let j = 0; j < P; j++) {
      const c = dp[i * P + j];
      if (c === Infinity) continue;
      const total = c + m * MISS_COST + (prefix[P] - prefix[j + 1]);
      if (total < bestTotal) {
        bestTotal = total;
        endToken = i;
        endPeak = j;
      }
    }
  }
  if (endPeak < 0) return matched;

  let i = endToken;
  let j = endPeak;
  while (i >= 0 && j >= 0) {
    matched[i] = j;
    if (i === 0) break;
    const b = back[i * P + j];
    if (b < 0) break;
    i = i - (b & 3) - 1;
    j = b >> 2;
  }
  return matched;
}

/** Fills missing word start times between known anchors, weighted by syllable count. */
function interpolateWordStarts(starts: (number | null)[], weights: number[], startFallback: number, endFallback: number): number[] {
  const n = starts.length;
  const out = new Array<number>(n).fill(NaN);
  const anchors: number[] = [];
  for (let i = 0; i < n; i++) if (starts[i] != null) anchors.push(i);
  if (anchors.length === 0) return out;
  for (const a of anchors) out[a] = starts[a]!;

  const first = anchors[0];
  if (first > 0) {
    const total = weights.slice(0, first + 1).reduce((s, w) => s + w, 0) || 1;
    let acc = 0;
    for (let i = 0; i < first; i++) {
      out[i] = out[first] - ((out[first] - Math.min(startFallback, out[first])) * (total - acc)) / total;
      acc += weights[i];
    }
  }
  for (let a = 0; a + 1 < anchors.length; a++) {
    const i0 = anchors[a];
    const i1 = anchors[a + 1];
    if (i1 - i0 <= 1) continue;
    const total = weights.slice(i0, i1).reduce((s, w) => s + w, 0) || 1;
    let acc = 0;
    for (let i = i0; i < i1; i++) {
      out[i] = out[i0] + ((out[i1] - out[i0]) * acc) / total;
      acc += weights[i];
    }
  }
  const last = anchors[anchors.length - 1];
  if (last < n - 1) {
    const total = weights.slice(last, n).reduce((s, w) => s + w, 0) || 1;
    let acc = 0;
    for (let i = last; i < n; i++) {
      out[i] = out[last] + ((Math.max(endFallback, out[last]) - out[last]) * acc) / total;
      acc += weights[i];
    }
  }
  return out;
}

/**
 * Fits every lyric line (or only the unsynced ones) to the syllable pulses in the
 * analysis, then writes line and word timings into the project draft.
 */
export function autoFitLyrics(project: Project, options: AutoFitOptions): AutoFitResult {
  const empty: AutoFitResult = { lines: 0, words: 0, syllables: 0, pulses: 0 };
  const analysis = project.analysis;
  const duration = project.duration;
  if (!analysis || !(duration > 0)) return empty;

  const allLines = project.sections.flatMap((s) => s.lines);
  const targets = allLines.filter((l) => l.text.trim().length > 0 && (options.overwrite || !hasValidTiming(l)));
  if (targets.length === 0) return empty;
  const targetIds = new Set(targets.map((l) => l.id));

  // Lines that keep their timing must not be crossed by new matches.
  const excluded = options.overwrite
    ? []
    : allLines
        .filter((l) => !targetIds.has(l.id) && hasValidTiming(l) && l.text.trim().length > 0)
        .map((l) => ({ start: l.start!, end: l.end! }));

  const raw = (options.peaks ?? analysis.syllables ?? [])
    .filter((p) => Number.isFinite(p.time) && p.time >= 0 && p.time <= duration)
    .filter((p) => !excluded.some((e) => p.time >= e.start - 0.08 && p.time <= e.end + 0.08))
    .slice()
    .sort((a, b) => a.time - b.time);
  let peaks = raw;
  if (peaks.length > MAX_PULSES) {
    peaks = [...peaks].sort((a, b) => b.strength - a.strength).slice(0, MAX_PULSES).sort((a, b) => a.time - b.time);
  }
  if (peaks.length === 0) return empty;

  // Turn the lyric lines into an ordered list of syllable tokens.
  const lineWords: Word[][] = [];
  const tokens: Token[] = [];
  targets.forEach((line, li) => {
    const words: Word[] = line.words.length > 0 ? line.words : makeWords(line.text);
    lineWords.push(words);
    words.forEach((w, wi) => {
      const n = clamp(countWordSyllables(w.text), 1, MAX_SYLLABLES_PER_WORD);
      for (let s = 0; s < n; s++) tokens.push({ line: li, word: wi, kind: s === 0 ? (wi === 0 ? 2 : 1) : 0 });
    });
  });
  if (tokens.length === 0 || tokens.length > MAX_TOKENS) return empty;

  const matched = alignSyllables(tokens, peaks);

  // Typical length of one syllable, taken from the matched gaps inside lines.
  const gaps: number[] = [];
  for (let i = 1; i < tokens.length; i++) {
    if (tokens[i].kind === 2) continue;
    if (matched[i] < 0 || matched[i - 1] < 0) continue;
    const g = peaks[matched[i]].time - peaks[matched[i - 1]].time;
    if (g > 0.08 && g < 1.2) gaps.push(g);
  }
  gaps.sort((a, b) => a - b);
  const medianGap = gaps.length > 0 ? gaps[Math.floor(gaps.length / 2)] : 0.3;
  const tail = clamp(medianGap * 0.95, 0.22, 0.7);

  const firstHit: (number | null)[] = new Array(targets.length).fill(null);
  const lastHit: (number | null)[] = new Array(targets.length).fill(null);
  const wordStarts: (number | null)[][] = targets.map((_, li) => new Array<number | null>(lineWords[li].length).fill(null));
  for (let i = 0; i < tokens.length; i++) {
    const j = matched[i];
    if (j < 0) continue;
    const t = peaks[j].time;
    const tk = tokens[i];
    if (firstHit[tk.line] == null) firstHit[tk.line] = t;
    lastHit[tk.line] = t;
    if (wordStarts[tk.line][tk.word] == null) wordStarts[tk.line][tk.word] = t;
  }

  // Raw line spans from the first and last matched syllable.
  const spans: ({ start: number; end: number } | null)[] = targets.map((_, li) => {
    if (firstHit[li] == null || lastHit[li] == null) return null;
    const start = clamp(firstHit[li]!, 0, duration - 0.05);
    const end = clamp(lastHit[li]! + tail, start + 0.12, duration);
    return { start, end };
  });
  // Keep spans from overlapping the next matched line.
  for (let li = 0; li < spans.length; li++) {
    const cur = spans[li];
    if (!cur) continue;
    for (let k = li + 1; k < spans.length; k++) {
      if (firstHit[k] != null) {
        const nextStart = firstHit[k]!;
        if (cur.end > nextStart - 0.02) cur.end = Math.max(cur.start + 0.12, nextStart - 0.02);
        break;
      }
    }
    cur.end = clamp(cur.end, cur.start + 0.12, duration);
  }

  // Lines with no matched syllable at all share the free time between their neighbours.
  {
    let li = 0;
    while (li < spans.length) {
      if (spans[li]) {
        li += 1;
        continue;
      }
      let runEnd = li;
      while (runEnd < spans.length && !spans[runEnd]) runEnd += 1;
      let prevEnd = 0;
      for (let k = li - 1; k >= 0; k--) {
        if (spans[k]) {
          prevEnd = spans[k]!.end;
          break;
        }
      }
      let nextStart = duration;
      for (let k = runEnd; k < spans.length; k++) {
        if (spans[k]) {
          nextStart = spans[k]!.start;
          break;
        }
      }
      const run = runEnd - li;
      const room = nextStart - prevEnd - 0.04 * (run - 1);
      if (room >= 0.2 * run) {
        const weights: number[] = [];
        for (let k = li; k < runEnd; k++) {
          let w = 0;
          for (const word of lineWords[k]) w += countWordSyllables(word.text);
          weights.push(Math.max(1, w));
        }
        const total = weights.reduce((a, b) => a + b, 0);
        let cursor = prevEnd;
        for (let k = li; k < runEnd; k++) {
          const span = (room * weights[k - li]) / total;
          spans[k] = { start: cursor, end: cursor + span };
          cursor += span + 0.04;
        }
      }
      li = runEnd;
    }
  }

  let linesChanged = 0;
  let wordsChanged = 0;
  targets.forEach((line, li) => {
    const span = spans[li];
    if (!span) return;
    const found = locateLine(project, line.id);
    if (!found) return;
    const words = lineWords[li];
    const start = roundTo(clamp(span.start, 0, Math.max(0, duration - 0.02)));
    const end = roundTo(clamp(span.end, start + 0.05, duration));
    if (words.length === 0) {
      found.line.start = start;
      found.line.end = end;
      found.line.words = [];
      linesChanged += 1;
      return;
    }
    const weights = words.map((w) => Math.max(1, countWordSyllables(w.text)));
    const filled = interpolateWordStarts(wordStarts[li], weights, start, end);
    let timedWords: Word[];
    if (filled.some((v) => Number.isNaN(v))) {
      timedWords = distributeWords(words, start, end);
    } else {
      timedWords = words.map((w, wi) => {
        const ws = clamp(filled[wi], start, end);
        const we = wi + 1 < words.length ? Math.max(ws + 0.02, clamp(filled[wi + 1], start, end)) : end;
        return { ...w, start: roundTo(ws), end: roundTo(Math.min(end, we)) };
      });
    }
    found.line.start = start;
    found.line.end = end;
    found.line.words = timedWords;
    linesChanged += 1;
    wordsChanged += timedWords.length;
  });

  return { lines: linesChanged, words: wordsChanged, syllables: tokens.length, pulses: peaks.length };
}
