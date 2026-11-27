// The on-R2 index format, shared by the builders (writers) and the Worker
// (reader). See docs/search-spec.md §1.
//
//   <site>/current.json            pointer to the live version (written last)
//   <site>/<version>/docs.json     one row per page
//   <site>/<version>/chunks.json   one row per chunk; array index = vectors.bin row
//   <site>/<version>/vectors.bin   float32 little-endian, chunks × DIMS, row-major
//   <site>/<version>/keyword.bin   prebuilt keyword index (shared/keyword-index.ts)

export const MODEL = "@cf/baai/bge-m3";
export const DIMS = 1024;

export type Site = "sim" | "historias";

export interface IndexDoc {
  /** Position in docs.json; chunks refer to it. */
  id: number;
  /** Absolute URL with trailing slash. */
  url: string;
  /** Canonical URL; equals url except for pages that point elsewhere. */
  canonical: string;
  title: string;
  description: string;
  /** Absolute 400px thumbnail URL. */
  image: string;
  /** ISO date (YYYY-MM-DD or full ISO). */
  date: string;
  site: Site;
}

export interface DocsFile {
  version: string;
  model: string;
  site: Site;
  generatedAt: string;
  docs: IndexDoc[];
}

export interface IndexChunk {
  /** Stable id: `${site}:${slug}:${n}`. */
  id: string;
  doc: number;
  n: number;
  heading: string | null;
  text: string;
  hash: string;
}

export interface ChunksFile {
  chunks: IndexChunk[];
}

export interface CurrentPointer {
  version: string;
  generatedAt: string;
  contentHash: string;
  /** Earlier versions still stored, newest first: rollback targets. */
  previous?: string[];
}

export const indexKeys = (site: Site, version: string) => ({
  docs: `${site}/${version}/docs.json`,
  chunks: `${site}/${version}/chunks.json`,
  vectors: `${site}/${version}/vectors.bin`,
  keyword: `${site}/${version}/keyword.bin`,
});

export const currentKey = (site: Site) => `${site}/current.json`;

/** L2-normalise; a zero vector is returned unchanged (as zeros). */
export function l2normalize(v: ArrayLike<number>): Float32Array {
  let sum = 0;
  for (let i = 0; i < v.length; i++) sum += v[i] * v[i];
  const out = new Float32Array(v.length);
  const norm = Math.sqrt(sum);
  if (norm === 0) return out;
  for (let i = 0; i < v.length; i++) out[i] = v[i] / norm;
  return out;
}

/** Rows → little-endian float32 bytes. Throws if any row has the wrong width. */
export function encodeVectors(rows: ArrayLike<number>[], dims: number = DIMS): Uint8Array {
  const buf = new ArrayBuffer(rows.length * dims * 4);
  const view = new DataView(buf);
  rows.forEach((row, r) => {
    if (row.length !== dims) throw new Error(`vector ${r} has ${row.length} dims, expected ${dims}`);
    for (let i = 0; i < dims; i++) view.setFloat32((r * dims + i) * 4, row[i], true);
  });
  return new Uint8Array(buf);
}

const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

/**
 * Bytes → one flat Float32Array (rows × dims). Zero-copy on little-endian
 * platforms when the bytes are 4-byte aligned, which matters in the Worker:
 * the ~45 MB file must not be held twice.
 */
export function decodeVectors(
  bytes: ArrayBuffer | Uint8Array,
  dims: number = DIMS,
): Float32Array {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (u8.byteLength % (dims * 4) !== 0) {
    throw new Error(`vectors.bin is ${u8.byteLength} bytes, not a multiple of ${dims * 4}`);
  }
  const count = u8.byteLength / 4;
  if (LITTLE_ENDIAN && u8.byteOffset % 4 === 0) {
    return new Float32Array(u8.buffer, u8.byteOffset, count);
  }
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const out = new Float32Array(count);
  for (let i = 0; i < count; i++) out[i] = view.getFloat32(i * 4, true);
  return out;
}

/** Row i of a flat vector array, as a view (no copy). */
export function vectorRow(flat: Float32Array, i: number, dims: number = DIMS): Float32Array {
  return flat.subarray(i * dims, (i + 1) * dims);
}

export function rowCount(flat: Float32Array, dims: number = DIMS): number {
  return flat.length / dims;
}
