// Query-time keyword lookups over the prebuilt index (shared/keyword-index.ts):
// BM25 scoring plus the candidate lookups the exact-match tiers need.

import { postingsOf, type KeywordIndex } from "../shared/keyword-index";

export { buildKeywordIndex, type KeywordIndex } from "../shared/keyword-index";

const K1 = 1.2;
const B = 0.75;

/** BM25 score per chunk row for the given terms (sparse: only rows with a hit). */
export function bm25(index: KeywordIndex, terms: readonly string[]): Map<number, number> {
  const scores = new Map<number, number>();
  const n = index.chunkCount;
  for (const term of new Set(terms)) {
    const p = postingsOf(index, term);
    if (!p) continue;
    const idf = Math.log(1 + (n - p.rows.length + 0.5) / (p.rows.length + 0.5));
    for (let i = 0; i < p.rows.length; i++) {
      const row = p.rows[i];
      const f = p.freqs[i];
      const norm = f + K1 * (1 - B + (B * index.lengths[row]) / (index.avgLength || 1));
      scores.set(row, (scores.get(row) ?? 0) + idf * ((f * (K1 + 1)) / norm));
    }
  }
  return scores;
}

/** Rows containing every one of the tokens (intersection of postings). */
export function rowsWithAll(index: KeywordIndex, tokens: readonly string[]): number[] {
  const lists = [...new Set(tokens)].map((t) => postingsOf(index, t)?.rows);
  if (lists.length === 0 || lists.some((l) => !l)) return [];
  const sorted = (lists as Uint32Array[]).sort((a, b) => a.length - b.length);
  let current = Array.from(sorted[0]);
  for (const list of sorted.slice(1)) {
    const set = new Set(list);
    current = current.filter((r) => set.has(r));
    if (current.length === 0) break;
  }
  return current;
}

/** Docs containing a term (via its chunk rows). */
export function docsWithTerm(index: KeywordIndex, term: string, chunkDoc: Uint32Array): Set<number> {
  const out = new Set<number>();
  const p = postingsOf(index, term);
  if (p) for (const row of p.rows) out.add(chunkDoc[row]);
  return out;
}

/** Whole-phrase test on normalised text (token boundaries on both sides). */
export function containsPhrase(normalizedText: string, normalizedPhrase: string): boolean {
  if (!normalizedPhrase) return false;
  return ` ${normalizedText} `.includes(` ${normalizedPhrase} `);
}
