// Loads each site's index from R2 into module memory and keeps it current.
//
// Reads go through <site>/current.json, so a half-uploaded version is never
// seen. At most every POINTER_TTL_MS the pointer is re-read; a new version is
// loaded alongside the old one and swapped in when ready. A failed load keeps
// the previous version (or leaves that site out) instead of failing searches.

import { normalize } from "../shared/normalize";
import {
  DIMS,
  currentKey,
  decodeVectors,
  indexKeys,
  type ChunksFile,
  type CurrentPointer,
  type DocsFile,
  type IndexDoc,
  type Site,
} from "../shared/index-format";
import type { R2Like } from "./env";
import { buildKeywordIndex, decodeKeywordIndex, type KeywordIndex } from "../shared/keyword-index";

export const POINTER_TTL_MS = 5 * 60 * 1000;

export interface SiteIndex {
  site: Site;
  version: string;
  docs: IndexDoc[];
  /** Normalised doc titles (for the title tiers). */
  titles: string[];
  /** Per chunk row: owning doc, chunk number, heading, passage text. */
  chunkDoc: Uint32Array;
  chunkN: Uint16Array;
  headings: (string | null)[];
  texts: string[];
  /** Per doc: row of its chunk 0 (for duplicate detection). */
  firstRow: Uint32Array;
  /** chunks × DIMS, row-major, L2-normalised. */
  vectors: Float32Array;
  keyword: KeywordIndex;
  loadedAt: number;
  bytes: { vectors: number; chunksJson: number; docsJson: number; keyword: number };
}

interface SiteState {
  index: SiteIndex | null;
  checkedAt: number;
  pending: Promise<void> | null;
  lastError: string | null;
}

const state = new Map<Site, SiteState>();

/** For tests: forget everything loaded. */
export function resetIndexes(): void {
  state.clear();
}

async function getText(bucket: R2Like, key: string): Promise<string> {
  const obj = await bucket.get(key);
  if (!obj) throw new Error(`R2 object missing: ${key}`);
  return obj.text();
}

export async function loadSiteIndex(bucket: R2Like, site: Site, version: string): Promise<SiteIndex> {
  const keys = indexKeys(site, version);
  // Sequential, so only one large file is in flight at a time.
  const docsJson = await getText(bucket, keys.docs);
  const docsFile = JSON.parse(docsJson) as DocsFile;
  const vectorsObj = await bucket.get(keys.vectors);
  if (!vectorsObj) throw new Error(`R2 object missing: ${keys.vectors}`);
  const vectors = decodeVectors(await vectorsObj.arrayBuffer(), DIMS);
  const chunksJson = await getText(bucket, keys.chunks);
  const { chunks } = JSON.parse(chunksJson) as ChunksFile;
  const keywordObj = await bucket.get(keys.keyword);
  const keywordBytes = keywordObj ? await keywordObj.arrayBuffer() : null;
  const prebuilt = keywordBytes ? decodeKeywordIndex(keywordBytes) : null;

  if (prebuilt && prebuilt.chunkCount !== chunks.length) {
    throw new Error(`${site}/${version}: keyword.bin does not match chunks.json`);
  }
  if (vectors.length !== chunks.length * DIMS) {
    throw new Error(`${site}/${version}: ${chunks.length} chunks but ${vectors.length / DIMS} vectors`);
  }

  const chunkDoc = new Uint32Array(chunks.length);
  const chunkN = new Uint16Array(chunks.length);
  const headings: (string | null)[] = new Array(chunks.length);
  const texts: string[] = new Array(chunks.length);
  const firstRow = new Uint32Array(docsFile.docs.length);
  chunks.forEach((c, row) => {
    chunkDoc[row] = c.doc;
    chunkN[row] = c.n;
    headings[row] = c.heading;
    texts[row] = c.text;
    if (c.n === 0) firstRow[c.doc] = row;
  });

  return {
    site,
    version,
    docs: docsFile.docs,
    titles: docsFile.docs.map((d) => normalize(d.title)),
    chunkDoc,
    chunkN,
    headings,
    texts,
    firstRow,
    vectors,
    // Prebuilt at publish time. Building here works but costs seconds of CPU
    // on every cold start; it's only a fallback for an index without the file.
    keyword: prebuilt ?? buildKeywordIndex(texts),
    loadedAt: Date.now(),
    bytes: {
      vectors: vectors.byteLength,
      chunksJson: chunksJson.length,
      docsJson: docsJson.length,
      keyword: keywordBytes?.byteLength ?? 0,
    },
  };
}

async function refresh(bucket: R2Like, site: Site, s: SiteState, log: (m: string) => void): Promise<void> {
  try {
    const pointer = JSON.parse(await getText(bucket, currentKey(site))) as CurrentPointer;
    if (s.index?.version !== pointer.version) {
      s.index = await loadSiteIndex(bucket, site, pointer.version);
    }
    s.lastError = null;
  } catch (err) {
    s.lastError = err instanceof Error ? err.message : String(err);
    log(`search index ${site}: ${s.lastError}${s.index ? ` (keeping ${s.index.version})` : ""}`);
  } finally {
    s.checkedAt = Date.now();
  }
}

/**
 * Make sure each site's index is loaded and not older than the pointer TTL.
 * Concurrent callers share one in-flight load. Returns the sites available
 * now (a site whose first load failed is simply absent).
 */
export async function ensureIndexes(
  bucket: R2Like,
  sites: readonly Site[],
  options: { now?: number; log?: (m: string) => void } = {},
): Promise<SiteIndex[]> {
  const now = options.now ?? Date.now();
  const log = options.log ?? ((m: string) => console.warn(m));
  // Load sites one after another: two cold loads at once double peak memory.
  for (const site of sites) {
    let s = state.get(site);
    if (!s) {
      s = { index: null, checkedAt: 0, pending: null, lastError: null };
      state.set(site, s);
    }
    const stale = now - s.checkedAt >= POINTER_TTL_MS;
    if ((stale || !s.index) && !s.pending) {
      const current = s;
      current.pending = refresh(bucket, site, current, log).finally(() => {
        current.pending = null;
      });
    }
    // Wait on a first load; with an index already in memory, refresh in the
    // background and answer from the current version.
    if (s.pending && !s.index) await s.pending;
  }
  return sites.map((site) => state.get(site)?.index).filter((i): i is SiteIndex => Boolean(i));
}

/** Snapshot for /health. */
export function indexStatus(): Array<{
  site: Site;
  version: string | null;
  docs: number;
  chunks: number;
  tokens: number;
  loadedAt: string | null;
  lastError: string | null;
  bytes: SiteIndex["bytes"] | null;
}> {
  return [...state].map(([site, s]) => ({
    site,
    version: s.index?.version ?? null,
    docs: s.index?.docs.length ?? 0,
    chunks: s.index?.texts.length ?? 0,
    tokens: s.index?.keyword.terms.size ?? 0,
    loadedAt: s.index ? new Date(s.index.loadedAt).toISOString() : null,
    lastError: s.lastError,
    bytes: s.index?.bytes ?? null,
  }));
}
