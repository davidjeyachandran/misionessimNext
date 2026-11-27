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
  batchSize?: number;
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
  bytes: { docs: number; chunks: number; vectors: number };
  deletedVersions: string[];
}

/** Hash of everything that affects the index, computed without embedding. */
export async function contentHashOf(sources: SourceDoc[]): Promise<string> {
  const sorted = [...sources].sort((a, b) => a.key.localeCompare(b.key));
  return sha256Hex(JSON.stringify(sorted));
}

/** Same content + model + chunking rules → same version. */
async function versionOf(contentHash: string): Promise<string> {
  return (await sha256Hex(`${MODEL}\n${JSON.stringify(DEFAULT_CHUNK_OPTIONS)}\n${contentHash}`)).slice(0, 12);
}

const decoder = new TextDecoder();
const readJson = <T>(bytes: Uint8Array): T => JSON.parse(decoder.decode(bytes)) as T;

export async function publishIndex(sources: SourceDoc[], opts: PublishOptions): Promise<PublishResult> {
  const log = opts.log ?? (() => {});
  const keep = opts.keep ?? 3;
  const batchSize = opts.batchSize ?? 50;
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
      const text = embedText(source.doc.title, chunk);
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
  for (let i = 0; i < todo.length; i += batchSize) {
    const batch = todo.slice(i, i + batchSize);
    const vectors = await opts.embed(batch.map(([, t]) => t));
    batch.forEach(([hash, t], j) => {
      cache.set(hash, vectors[j]);
      embeddedWords += t.split(/\s+/).length;
    });
    log(`  embedded ${Math.min(i + batchSize, todo.length)}/${todo.length}`);
  }

  // 5. Files.
  const docsFile: DocsFile = { version, model: MODEL, site: opts.site, generatedAt, docs };
  const chunksFile: ChunksFile = { chunks };
  const docsJson = JSON.stringify(docsFile);
  const chunksJson = JSON.stringify(chunksFile);
  const vectors = encodeVectors(chunks.map((c) => cache.get(c.hash)!), DIMS);

  mkdirSync(opts.outDir, { recursive: true });
  writeFileSync(path.join(opts.outDir, "docs.json"), docsJson);
  writeFileSync(path.join(opts.outDir, "chunks.json"), chunksJson);
  writeFileSync(path.join(opts.outDir, "vectors.bin"), vectors);

  // 6. Upload, then flip the pointer, then prune.
  const deletedVersions: string[] = [];
  if (!opts.dryRun && !upToDate) {
    const k = indexKeys(opts.site, version);
    await opts.store.put(k.docs, docsJson, "application/json");
    await opts.store.put(k.chunks, chunksJson, "application/json");
    await opts.store.put(k.vectors, vectors, "application/octet-stream");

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
    bytes: { docs: Buffer.byteLength(docsJson), chunks: Buffer.byteLength(chunksJson), vectors: vectors.byteLength },
    deletedVersions,
  };
}
