/**
 * Rough syllable counting for lyric text. No dictionary and no AI: it counts vowel
 * groups and applies a few common English spelling rules. Other languages fall back
 * to vowel groups, and CJK / Kana / Hangul characters count one syllable each.
 * The result only guides automatic timing; it does not need to be perfect.
 */

const VOWEL = /[aeiouy]/;
const CJK = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
const LETTER = /[a-z\u00c0-\u024f\u0400-\u04ff]/;

export function countWordSyllables(raw: string): number {
  const token = raw.trim();
  if (!token) return 0;

  // Words with no letters (numbers, symbols, "Mm", emoji): one syllable per digit, else one.
  const lower = token.toLowerCase();
  const letters = Array.from(lower).filter((ch) => LETTER.test(ch) || CJK.test(ch));
  if (letters.length === 0) {
    const digits = token.replace(/[^0-9]/g, '');
    return Math.max(1, digits.length);
  }

  // CJK, Kana and Hangul: one syllable per character.
  const cjkCount = letters.filter((ch) => CJK.test(ch)).length;
  if (cjkCount > 0) return cjkCount + (letters.length > cjkCount ? 1 : 0);

  const word = letters.join('');
  let groups = 0;
  let prevVowel = false;
  for (const ch of word) {
    const v = VOWEL.test(ch);
    if (v && !prevVowel) groups += 1;
    prevVowel = v;
  }
  if (groups === 0) return 1;

  // Silent final "e": make -> 1, time -> 1. Keep "-le" endings (table -> 2) and "be", "the".
  if (groups > 1 && word.endsWith('e') && !word.endsWith('le') && !/[aeiouy]e$/.test(word.slice(0, -1))) {
    groups -= 1;
  }
  // Silent "-ed" after a consonant other than t/d: looked -> 1, wanted -> 2.
  if (groups > 1 && word.endsWith('ed')) {
    const before = word[word.length - 3] ?? '';
    if (before && before !== 't' && before !== 'd') groups -= 1;
  }
  // "every" and its compounds say "ev-ry": every -> 2, everything -> 3.
  if (groups > 2 && word.startsWith('every')) groups -= 1;
  return Math.max(1, groups);
}

/** Total syllable count for a lyric line. */
export function countTextSyllables(text: string): number {
  let total = 0;
  for (const word of text.split(/\s+/)) {
    if (word.trim()) total += countWordSyllables(word);
  }
  return total;
}
