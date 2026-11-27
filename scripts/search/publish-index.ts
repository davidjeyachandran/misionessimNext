// Chunk → embed (only what changed) → write → upload one site's index.
//
// Site-agnostic: the misionessim and Historias builders differ only in how
// they collect SourceDoc[]. Copied into the Historias repo (P3); edit here
// first.
//
// Upload order is what makes a publish atomic: the three files go under a new
// <site>/<version>/ prefix, and only then is <site>/current.json overwritten.
// The Worker always reads through current.json, so it never sees a mix.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DEFAULT_CHUNK_OPTIONS, chunkDoc, embedText } from "../../search-worker/shared/chunk";
import { chunkHash, sha256Hex } from "../../search-worker/shared/hash";
import {
  DIMS,
  MODEL,
  currentKey,
  decodeVectors,
  encodeVectors,
  indexKeys,
  vectorRow,
  type ChunksFile,
  type CurrentPointer,
  type DocsFile,
  type IndexChunk,
  type IndexDoc,
  type Site,
} from "../../search-worker/shared/index-format";
import { buildKeywordIndex, encodeKeywordIndex } from "../../search-worker/shared/keyword-index";
import type { Section } from "../../search-worker/shared/sections";
import type { ObjectStore } from "./r2";

export interface SourceDoc {
  /** Unique within the site, stable across runs; becomes part of chunk ids. */
  key: string;
  doc: Omit<IndexDoc, "id">;
  sections: Section[];
}

export interface Manifest {
  site: Site;
  version: string;
  contentHash: string;
  docs: number;
  chunks: number;
  generatedAt: string;
}

export interface PublishOptions {
  site: Site;
  store: ObjectStore;
  embed: (texts: string[]) => Promise<Float32Array[]>;
  /** Local copy of the three files, for inspection (gitignored). */
  outDir: string;
  /** Where to write the committed manifest; omitted in dry runs. */
  manifestPath?: string;
  dryRun?: boolean;
  /** Ignore the previous version's vectors and embed everything. */
  force?: boolean;
  /** Versions kept in R2, current included. */
  keep?: number;
  /** Most texts per embedding request. */
  batchSize?: number;
  /**
   * Estimated-token budget per request. Workers AI rejects a bge-m3 request
   * over 60,000 tokens in total (error 8007), so batches are packed by size,
   * not just count.
   */
  maxBatchTokens?: number;
  log?: (message: string) => void;
  now?: () => Date;
}

export interface PublishResult {
  version: string;
  contentHash: string;
  upToDate: boolean;
  docs: number;
  chunks: number;
  embedded: number;
  reused: number;
  embeddedWords: number;
  bytes: { docs: number; chunks: number; vectors: number; keyword: number };
  deletedVersions: string[];
}

/** Hash of everything that affects the index, computed without embedding. */
export async function contentHashOf(sources: SourceDoc[]): Promise<string> {
  const sorted = [...sources].sort((a, b) => a.key.localeCompare(b.key));
  return sha256Hex(JSON.stringify(sorted));
}

/**
 * Longest text sent to the model. Chunks are word-bounded (≤ ~410 words, ~2.7k
 * characters in practice), but a page with no spaces in it (a pasted URL, a
 * row of "====") can still produce a huge one; bge-m3 accepts 8,192 tokens per
 * input. Only the embedded text is capped; the stored passage is not.
 */
export const MAX_EMBED_CHARS = 8000;

/** Rough token count, deliberately pessimistic (Spanish runs ~4 chars/token). */
export const estimateTokens = (text: string) => Math.ceil(text.length / 3);

export const DEFAULT_MAX_BATCH_TOKENS = 40_000;

/** Bump when keyword.bin's layout or tokenisation changes (forces a new version). */
const KEYWORD_FORMAT = 1;

/** Same content + model + chunking and embedding rules → same version. */
async function versionOf(contentHash: string): Promise<string> {
  const recipe = `${MODEL}\n${JSON.stringify(DEFAULT_CHUNK_OPTIONS)}\nmaxEmbedChars=${MAX_EMBED_CHARS}\nkeyword=${KEYWORD_FORMAT}`;
  return (await sha256Hex(`${recipe}\n${contentHash}`)).slice(0, 12);
}

/** Group texts into requests within both limits (a single oversize text goes alone). */
export function packBatches<T>(items: T[], tokensOf: (item: T) => number, maxCount: number, maxTokens: number): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  let tokens = 0;
  for (const item of items) {
    const t = tokensOf(item);
    if (current.length && (current.length >= maxCount || tokens + t > maxTokens)) {
      batches.push(current);
      current = [];
      tokens = 0;
    }
    current.push(item);
    tokens += t;
  }
  if (current.length) batches.push(current);
  return batches;
}

const decoder = new TextDecoder();
const readJson = <T>(bytes: Uint8Array): T => JSON.parse(decoder.decode(bytes)) as T;

export async function publishIndex(sources: SourceDoc[], opts: PublishOptions): Promise<PublishResult> {
  const log = opts.log ?? (() => {});
  const keep = opts.keep ?? 3;
  const batchSize = opts.batchSize ?? 50;
  const maxBatchTokens = opts.maxBatchTokens ?? DEFAULT_MAX_BATCH_TOKENS;
  const generatedAt = (opts.now?.() ?? new Date()).toISOString();

  const keys = new Set<string>();
  for (const s of sources) {
    if (keys.has(s.key)) throw new Error(`duplicate source key ${s.key}`);
    keys.add(s.key);
  }

  const contentHash = await contentHashOf(sources);
  const version = await versionOf(contentHash);

  // 1. Docs and chunks.
  const docs: IndexDoc[] = [];
  const chunks: IndexChunk[] = [];
  const texts: string[] = [];
  for (const source of sources) {
    const id = docs.length;
    docs.push({ id, ...source.doc });
    for (const chunk of chunkDoc(source.doc.title, source.doc.description, source.sections)) {
      const text = embedText(source.doc.title, chunk).slice(0, MAX_EMBED_CHARS);
      chunks.push({
        id: `${opts.site}:${source.key}:${chunk.n}`,
        doc: id,
        n: chunk.n,
        heading: chunk.heading,
        text: chunk.text,
        hash: await chunkHash(MODEL, text),
      });
      texts.push(text);
    }
  }

  // 2. What's live now, and whether anything changed.
  const currentBytes = await opts.store.get(currentKey(opts.site));
  const current = currentBytes ? readJson<CurrentPointer>(currentBytes) : null;
  const upToDate = !opts.force && current?.version === version;

  // 3. Vector cache from the live version, keyed by chunk hash.
  const cache = new Map<string, Float32Array>();
  if (current && !opts.force) {
    const k = indexKeys(opts.site, current.version);
    const [oldChunks, oldVectors] = await Promise.all([opts.store.get(k.chunks), opts.store.get(k.vectors)]);
    if (oldChunks && oldVectors) {
      const flat = decodeVectors(oldVectors, DIMS);
      readJson<ChunksFile>(oldChunks).chunks.forEach((c, i) => {
        cache.set(c.hash, vectorRow(flat, i, DIMS).slice());
      });
    } else {
      log(`warning: live version ${current.version} is missing files; embedding everything`);
    }
  }

  // 4. Embed what the cache doesn't have (each distinct text once).
  const pending = new Map<string, string>();
  chunks.forEach((c, i) => {
    if (!cache.has(c.hash) && !pending.has(c.hash)) pending.set(c.hash, texts[i]);
  });
  const todo = [...pending];
  let embeddedWords = 0;
  let done = 0;
  for (const batch of packBatches(todo, ([, t]) => estimateTokens(t), batchSize, maxBatchTokens)) {
    const vectors = await opts.embed(batch.map(([, t]) => t));
    batch.forEach(([hash, t], j) => {
      cache.set(hash, vectors[j]);
      embeddedWords += t.split(/\s+/).length;
    });
    done += batch.length;
    log(`  embedded ${done}/${todo.length}`);
  }

  // 5. Files.
  const docsFile: DocsFile = { version, model: MODEL, site: opts.site, generatedAt, docs };
  const chunksFile: ChunksFile = { chunks };
  const docsJson = JSON.stringify(docsFile);
  const chunksJson = JSON.stringify(chunksFile);
  const vectors = encodeVectors(chunks.map((c) => cache.get(c.hash)!), DIMS);
  // Prebuilt so a cold Worker doesn't tokenise the corpus (see keyword-index.ts).
  const keyword = encodeKeywordIndex(buildKeywordIndex(chunks.map((c) => c.text)));

  mkdirSync(opts.outDir, { recursive: true });
  writeFileSync(path.join(opts.outDir, "docs.json"), docsJson);
  writeFileSync(path.join(opts.outDir, "chunks.json"), chunksJson);
  writeFileSync(path.join(opts.outDir, "vectors.bin"), vectors);
  writeFileSync(path.join(opts.outDir, "keyword.bin"), keyword);

  // 6. Upload, then flip the pointer, then prune.
  const deletedVersions: string[] = [];
  if (!opts.dryRun && !upToDate) {
    const k = indexKeys(opts.site, version);
    await opts.store.put(k.docs, docsJson, "application/json");
    await opts.store.put(k.chunks, chunksJson, "application/json");
    await opts.store.put(k.vectors, vectors, "application/octet-stream");
    await opts.store.put(k.keyword, keyword, "application/octet-stream");

    const previous = current
      ? [current.version, ...(current.previous ?? [])].filter((v) => v !== version).slice(0, keep - 1)
      : [];
    const pointer: CurrentPointer = { version, generatedAt, contentHash, previous };
    await opts.store.put(currentKey(opts.site), JSON.stringify(pointer), "application/json");

    const kept = new Set([version, ...previous]);
    const stored = await opts.store.list(`${opts.site}/`);
    for (const key of stored) {
      const v = key.split("/")[1];
      if (key === currentKey(opts.site) || kept.has(v)) continue;
      await opts.store.delete(key);
      if (!deletedVersions.includes(v)) deletedVersions.push(v);
    }
  }

  if (opts.manifestPath && !opts.dryRun) {
    const manifest: Manifest = {
      site: opts.site,
      version,
      contentHash,
      docs: docs.length,
      chunks: chunks.length,
      generatedAt: upToDate && current ? current.generatedAt : generatedAt,
    };
    writeFileSync(opts.manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  }

  return {
    version,
    contentHash,
    upToDate,
    docs: docs.length,
    chunks: chunks.length,
    embedded: todo.length,
    reused: chunks.length - todo.length,
    embeddedWords,
    bytes: { docs: Buffer.byteLength(docsJson), chunks: Buffer.byteLength(chunksJson), vectors: vectors.byteLength, keyword: keyword.byteLength },
    deletedVersions,
  };
}
