// Hybrid ranking: exact-match tiers first, meaning fills the rest.
//
//   tier 1  exact phrase in the title
//   tier 2  every content term in the title
//   tier 3  exact phrase in the body
//   tier 4  every content term somewhere in the page
//   tier 5  meaning only: semantic score ≥ minScore
//
// Quoted queries allow tiers 1 and 3 only. Within a tier: combined score
// (wBm25 · normalised BM25 + wSem · semantic), then newer first on a tie
// (scores in the same 0.01 band). Duplicates collapse to the canonical copy,
// else the newer one. See docs/search-spec.md §2.

import { DIMS, type IndexDoc } from "../shared/index-format";
import { normalize } from "../shared/normalize";
import type { ParsedQuery } from "../shared/query";
import { bm25, containsPhrase, docsWithTerm, rowsWithAll } from "./keyword";
import type { SiteIndex } from "./indexes";
import { makePassage, type Passage } from "./passage";

export interface RankParams {
  minScore: number;
  maxResults: number;
  wBm25: number;
  wSem: number;
  dupCos: number;
  /**
   * Tier 4 ("every word somewhere on the page") applies only to queries with
   * at most this many content words. Longer, natural-language queries almost
   * always find all their words on loosely related pages, so for them those
   * pages compete with meaning-only matches (tier 5) on score instead.
   */
  tier4MaxTerms?: number;
}

export interface RankedResult {
  doc: IndexDoc;
  tier: number;
  score: number;
  passage: Passage;
}

interface Candidate {
  index: SiteIndex;
  docId: number;
  tier: number;
  bm25: number;
  sem: number;
  combined: number;
  passageRow: number;
}

const TIE_BAND = 0.01;
/**
 * Once the results are full, keep checking this many more candidates for a
 * canonical copy that should replace a kept duplicate, then stop.
 */
const DEDUPE_LOOKAHEAD = 50;

/** Dot product of the query against every chunk row. */
export function semanticScores(index: SiteIndex, query: Float32Array): Float32Array {
  const n = index.texts.length;
  const out = new Float32Array(n);
  const v = index.vectors;
  for (let row = 0; row < n; row++) {
    let s = 0;
    const base = row * DIMS;
    for (let k = 0; k < DIMS; k++) s += v[base + k] * query[k];
    out[row] = s;
  }
  return out;
}

function cosineRows(a: SiteIndex, rowA: number, b: SiteIndex, rowB: number): number {
  let s = 0;
  const ba = rowA * DIMS;
  const bb = rowB * DIMS;
  for (let k = 0; k < DIMS; k++) s += a.vectors[ba + k] * b.vectors[bb + k];
  return s;
}

/** Body text of a chunk row, without the title line chunk 0 starts with. */
export function passageSource(index: SiteIndex, row: number): string {
  const text = index.texts[row];
  if (index.chunkN[row] !== 0) return text;
  const nl = text.indexOf("\n");
  return nl >= 0 ? text.slice(nl + 1) : text;
}

function candidatesFor(
  index: SiteIndex,
  q: ParsedQuery,
  queryVector: Float32Array | null,
  params: RankParams,
): Candidate[] {
  const quoted = q.quoted.length > 0;
  const phrases = quoted ? q.quoted : q.phrase ? [q.phrase] : [];
  // Plural/singular matching (misiones ↔ mision) was evaluated on
  // 2026-11-29 and made results worse (search-worker/eval), so a word only
  // matches itself.
  const groups = [...new Set(q.contentTerms)].map((t) => [t]);
  const scoringTerms = [...new Set(groups.flat())];

  // Keyword: BM25 per chunk, best per doc.
  const chunkBm25 = bm25(index.keyword, scoringTerms);
  const docBm25 = new Map<number, { score: number; row: number }>();
  // Best body chunk (n > 0) per doc, for the passage: chunk 0 often scores
  // highest because it holds the title, but the passage drops the title line.
  const docBodyRow = new Map<number, { score: number; row: number }>();
  for (const [row, score] of chunkBm25) {
    const d = index.chunkDoc[row];
    const best = docBm25.get(d);
    if (!best || score > best.score) docBm25.set(d, { score, row });
    if (index.chunkN[row] > 0) {
      const body = docBodyRow.get(d);
      if (!body || score > body.score) docBodyRow.set(d, { score, row });
    }
  }

  // Phrase in the body: candidate rows contain every phrase token; confirm on
  // normalised text (only these few rows are normalised, not the corpus).
  const phraseRows = new Map<number, number>(); // doc → first row with every phrase
  if (phrases.length) {
    const tokens = phrases.flatMap((p) => p.split(" "));
    for (const row of rowsWithAll(index.keyword, tokens)) {
      const d = index.chunkDoc[row];
      if (phraseRows.has(d)) continue;
      const text = normalize(passageSource(index, row));
      if (phrases.every((p) => containsPhrase(text, p))) phraseRows.set(d, row);
    }
  }

  // Every content term somewhere in the page (union of the page's chunks).
  const termDocs = new Map<number, number>(); // doc → how many content words it has
  for (const variants of groups) {
    const docs = new Set<number>();
    for (const v of variants) for (const d of docsWithTerm(index.keyword, v, index.chunkDoc)) docs.add(d);
    for (const d of docs) termDocs.set(d, (termDocs.get(d) ?? 0) + 1);
  }
  const termCount = groups.length;
  const strictTier4 = termCount <= (params.tier4MaxTerms ?? Infinity);

  // Semantic: best chunk per doc.
  const docSem = new Map<number, { score: number; row: number }>();
  if (queryVector) {
    const sem = semanticScores(index, queryVector);
    for (let row = 0; row < sem.length; row++) {
      const d = index.chunkDoc[row];
      const best = docSem.get(d);
      if (!best || sem[row] > best.score) docSem.set(d, { score: sem[row], row });
    }
  }

  const docIds = new Set<number>([...docBm25.keys(), ...phraseRows.keys(), ...docSem.keys()]);
  const out: Candidate[] = [];
  for (const d of docIds) {
    const title = index.titles[d];
    const titleTokens = new Set(title.split(" "));
    let tier = 0;
    if (phrases.length && phrases.every((p) => containsPhrase(title, p))) tier = 1;
    else if (!quoted && termCount > 0 && groups.every((vs) => vs.some((t) => titleTokens.has(t)))) tier = 2;
    else if (phraseRows.has(d)) tier = 3;
    else if (!quoted && strictTier4 && termCount > 0 && termDocs.get(d) === termCount) tier = 4;
    // Long queries: having all the words is not enough on its own; the page
    // must also clear the meaning cutoff (its keyword score still counts).
    else if (!quoted && (docSem.get(d)?.score ?? -1) >= params.minScore) tier = 5;
    if (!tier) continue;

    const kw = docBm25.get(d);
    const sem = docSem.get(d);
    const keywordRow = docBodyRow.get(d)?.row ?? kw?.row;
    const passageRow =
      tier === 3
        ? phraseRows.get(d)!
        : tier <= 4 && keywordRow !== undefined
          ? keywordRow
          : (sem?.row ?? keywordRow ?? index.firstRow[d]);
    out.push({
      index,
      docId: d,
      tier,
      bm25: kw?.score ?? 0,
      sem: Math.max(0, sem?.score ?? 0),
      combined: 0,
      passageRow,
    });
  }
  return out;
}

function compare(a: Candidate, b: Candidate): number {
  if (a.tier !== b.tier) return a.tier - b.tier;
  const bandA = Math.floor(a.combined / TIE_BAND);
  const bandB = Math.floor(b.combined / TIE_BAND);
  if (bandA !== bandB) return bandB - bandA;
  const dateA = a.index.docs[a.docId].date;
  const dateB = b.index.docs[b.docId].date;
  if (dateA !== dateB) return dateB.localeCompare(dateA);
  return b.combined - a.combined;
}

/** Which of two duplicates to keep: the canonical copy, else the newer. */
function preferred(a: Candidate, b: Candidate): Candidate {
  const da = a.index.docs[a.docId];
  const db = b.index.docs[b.docId];
  const aCanon = da.url === da.canonical;
  const bCanon = db.url === db.canonical;
  if (aCanon !== bCanon) return aCanon ? a : b;
  return db.date > da.date ? b : a;
}

function isDuplicate(a: Candidate, b: Candidate, params: RankParams): boolean {
  const da = a.index.docs[a.docId];
  const db = b.index.docs[b.docId];
  if (da.canonical === db.canonical) return true;
  if (a.index.titles[a.docId] === b.index.titles[b.docId]) return true;
  const cos = cosineRows(a.index, a.index.firstRow[a.docId], b.index, b.index.firstRow[b.docId]);
  return cos >= params.dupCos;
}

export function rank(
  indexes: readonly SiteIndex[],
  q: ParsedQuery,
  queryVector: Float32Array | null,
  params: RankParams,
): RankedResult[] {
  const all = indexes.flatMap((index) => candidatesFor(index, q, queryVector, params));

  // BM25 is unbounded; normalise to 0..1 across this query's candidates.
  const maxBm25 = all.reduce((m, c) => Math.max(m, c.bm25), 0) || 1;
  for (const c of all) c.combined = params.wBm25 * (c.bm25 / maxBm25) + params.wSem * c.sem;
  all.sort(compare);

  const kept: Candidate[] = [];
  let lookahead = 0;
  for (const c of all) {
    if (kept.length >= params.maxResults && lookahead++ >= DEDUPE_LOOKAHEAD) break;
    const dup = kept.findIndex((k) => isDuplicate(k, c, params));
    if (dup >= 0) {
      kept[dup] = preferred(kept[dup], c);
      continue;
    }
    if (kept.length < params.maxResults) kept.push(c);
  }

  // Highlight the phrase and content words, not every "de" and "la".
  const needles = q.quoted.length ? q.quoted : [q.phrase, ...q.contentTerms];
  return kept.map((c) => ({
    doc: c.index.docs[c.docId],
    tier: c.tier,
    score: Math.round(c.combined * 1000) / 1000,
    passage: makePassage(passageSource(c.index, c.passageRow), needles, c.index.headings[c.passageRow]),
  }));
}
