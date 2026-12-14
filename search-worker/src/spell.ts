// Typo correction against the site's own vocabulary.
//
// A query word that no indexed page contains ("integrl", "apredices",
// "dicipulado") is replaced by the closest word the index does contain, so
// the keyword tiers can match again. Closest = fewest edits (insert, delete,
// substitute, or swap two neighbouring letters); a tie goes to the word on
// more pages. Accents never count as a typo: queries and index are both
// accent-free already (shared/normalize.ts).
//
// Deliberately conservative:
//   - a word is corrected only if the index has never seen it, or has seen
//     it in at most RARE_DF chunks while a word one edit away is at least
//     RARE_RATIO times as common ("oracio", a stray typo on one page, next to
//     "oracion" on a thousand);
//   - quoted queries are left alone (the visitor asked for exact text);
//   - stopwords, numbers and words under MIN_LENGTH letters are left alone;
//   - a replacement must appear in at least MIN_DF chunks, so one stray typo
//     somewhere on the site can't become the "correct" spelling.

import type { ParsedQuery } from "../shared/query";
import { isStopword } from "../shared/stopwords-es";
import type { KeywordIndex } from "../shared/keyword-index";
import type { SiteIndex } from "./indexes";

const MIN_LENGTH = 5;
const MIN_DF = 3;
const RARE_DF = 2;
const RARE_RATIO = 100;

/**
 * Hand-picked fixes the automatic rules can't make, usually because the right
 * word is on too few pages to be suggested. Keys and values are normalised
 * (lowercase, no accents). Add entries from the admin's zero-result searches.
 */
export const VARIANTS: ReadonlyMap<string, string> = new Map([
  ["sanzon", "sanson"], // Sansón: only one page mentions him, below MIN_DF
]);

/** Edits allowed for a word of this length. */
export function maxEdits(length: number): number {
  return length >= 10 ? 2 : 1;
}

// Scratch rows for editDistance, reused across calls (words are short).
let rows: [Int32Array, Int32Array, Int32Array] = [new Int32Array(64), new Int32Array(64), new Int32Array(64)];

/**
 * Optimal-string-alignment distance (Levenshtein plus adjacent swaps), or
 * max + 1 as soon as it is certain to exceed max.
 */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  if (a === b) return 0;
  const n = b.length;
  if (rows[0].length <= n) rows = [new Int32Array(n + 1), new Int32Array(n + 1), new Int32Array(n + 1)];
  let [prev2, prev, cur] = rows;
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let rowMin = i;
    const ai = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const bj = b.charCodeAt(j - 1);
      let v = prev[j - 1] + (ai === bj ? 0 : 1);
      if (prev[j] + 1 < v) v = prev[j] + 1;
      if (cur[j - 1] + 1 < v) v = cur[j - 1] + 1;
      if (i > 1 && j > 1 && ai === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === bj && prev2[j - 2] + 1 < v) {
        v = prev2[j - 2] + 1;
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return prev[n];
}

/** Letters a–z as bit flags (anything else shares bit 26). */
function letterMask(word: string): number {
  let m = 0;
  for (let i = 0; i < word.length; i++) {
    const c = word.charCodeAt(i) - 97;
    m |= 1 << (c >= 0 && c < 26 ? c : 26);
  }
  return m;
}

function popcount(x: number): number {
  let n = 0;
  for (; x; x &= x - 1) n++;
  return n;
}

interface Vocab {
  /** Every word without digits, bucketed by length (MIN_DF is checked across sites). */
  byLength: Map<number, Array<{ term: string; df: number; mask: number }>>;
}

const vocabCache = new WeakMap<KeywordIndex, Vocab>();

function vocabOf(index: KeywordIndex): Vocab {
  let v = vocabCache.get(index);
  if (v) return v;
  const byLength = new Map<number, Array<{ term: string; df: number; mask: number }>>();
  for (const [term, id] of index.terms) {
    const df = index.offsets[id + 1] - index.offsets[id];
    if (/\d/.test(term)) continue;
    let bucket = byLength.get(term.length);
    if (!bucket) byLength.set(term.length, (bucket = []));
    bucket.push({ term, df, mask: letterMask(term) });
  }
  v = { byLength };
  vocabCache.set(index, v);
  return v;
}

/** Chunks containing the term, summed across sites. */
function dfOf(indexes: readonly SiteIndex[], term: string): number {
  let df = 0;
  for (const { keyword } of indexes) {
    const id = keyword.terms.get(term);
    if (id !== undefined) df += keyword.offsets[id + 1] - keyword.offsets[id];
  }
  return df;
}

/** The best replacement for a word, or null if nothing is close enough. */
export function suggest(
  indexes: readonly SiteIndex[],
  term: string,
  max: number = maxEdits(term.length),
): { term: string; dist: number; df: number } | null {
  const mask = letterMask(term);
  // Pages per candidate, summed across sites.
  const found = new Map<string, { dist: number; df: number }>();
  for (const index of indexes) {
    const { byLength } = vocabOf(index.keyword);
    for (let len = term.length - max; len <= term.length + max; len++) {
      for (const { term: cand, df, mask: candMask } of byLength.get(len) ?? []) {
        // Each edit adds or removes at most two distinct letters: a cheap
        // test that skips almost every word before the full comparison.
        if (popcount(mask ^ candMask) > 2 * max) continue;
        const dist = editDistance(term, cand, max);
        if (dist > max || cand === term) continue;
        const prev = found.get(cand);
        found.set(cand, { dist, df: (prev?.df ?? 0) + df });
      }
    }
  }
  let best: { term: string; dist: number; df: number } | null = null;
  for (const [cand, { dist, df }] of found) {
    if (df < MIN_DF) continue;
    if (!best || dist < best.dist || (dist === best.dist && df > best.df)) best = { term: cand, dist, df };
  }
  return best;
}

/** What to replace the word with, or null to leave it. */
function correctionFor(indexes: readonly SiteIndex[], term: string): string | null {
  const variant = VARIANTS.get(term);
  if (variant) return variant;
  if (!correctable(term)) return null;
  const df = dfOf(indexes, term);
  if (df === 0) return suggest(indexes, term)?.term ?? null;
  if (df > RARE_DF) return null;
  const s = suggest(indexes, term, 1);
  return s && s.df >= df * RARE_RATIO ? s.term : null;
}

export interface Correction {
  query: ParsedQuery;
  /** The corrected query text to show the visitor, or null if nothing changed. */
  corrected: string | null;
}

function correctable(term: string): boolean {
  return term.length >= MIN_LENGTH && !/\d/.test(term) && !isStopword(term);
}

export function correctQuery(indexes: readonly SiteIndex[], q: ParsedQuery): Correction {
  if (q.quoted.length > 0 || indexes.length === 0) return { query: q, corrected: null };
  const fixes = new Map<string, string>();
  for (const t of q.terms) {
    const s = correctionFor(indexes, t);
    if (s) fixes.set(t, s);
  }
  if (fixes.size === 0) return { query: q, corrected: null };

  const fix = (t: string) => fixes.get(t) ?? t;
  const phrase = q.phrase
    .split(" ")
    .map(fix)
    .join(" ");
  const dedupe = (ts: string[]) => [...new Set(ts.map(fix))];
  return {
    query: { phrase, quoted: [], terms: dedupe(q.terms), contentTerms: dedupe(q.contentTerms) },
    corrected: phrase,
  };
}
