// Keyword index over chunk texts: postings, term frequencies and lengths for
// BM25. Built once at publish time and stored next to the vectors as
// keyword.bin, so a cold Worker reads typed-array views instead of
// tokenising ~13M characters (that cost seconds of CPU per cold start).
//
// keyword.bin, little-endian:
//   header   u32 magic, u32 chunkCount, u32 termCount, u32 postingCount, f32 avgLength
//   u32[chunkCount]     tokens per chunk
//   u32[termCount + 1]  offsets into rows/freqs per term
//   u32[postingCount]   chunk rows, ascending per term
//   u16[postingCount]   term frequency per posting (padded to 4 bytes)
//   utf-8               terms joined by "\n", in term-id order

import { tokenize } from "./normalize";

const MAGIC = 0x4b570001; // "KW", format 1
const HEADER_BYTES = 20;

export interface KeywordIndex {
  terms: Map<string, number>;
  offsets: Uint32Array;
  rows: Uint32Array;
  freqs: Uint16Array;
  lengths: Uint32Array;
  avgLength: number;
  chunkCount: number;
}

export interface Postings {
  rows: Uint32Array;
  freqs: Uint16Array;
}

export function postingsOf(index: KeywordIndex, term: string): Postings | null {
  const id = index.terms.get(term);
  if (id === undefined) return null;
  const start = index.offsets[id];
  const end = index.offsets[id + 1];
  return { rows: index.rows.subarray(start, end), freqs: index.freqs.subarray(start, end) };
}

function termCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const t of tokenize(text)) counts.set(t, (counts.get(t) ?? 0) + 1);
  return counts;
}

/** Two passes (count, then fill) so postings go straight into typed arrays. */
export function buildKeywordIndex(texts: readonly string[]): KeywordIndex {
  const df = new Map<string, number>();
  const lengths = new Uint32Array(texts.length);
  let total = 0;
  texts.forEach((text, row) => {
    let len = 0;
    for (const [t, n] of termCounts(text)) {
      df.set(t, (df.get(t) ?? 0) + 1);
      len += n;
    }
    lengths[row] = len;
    total += len;
  });

  // Sorted term order makes the file deterministic for identical content.
  const sortedTerms = [...df.keys()].sort();
  const terms = new Map<string, number>();
  const offsets = new Uint32Array(sortedTerms.length + 1);
  let acc = 0;
  sortedTerms.forEach((t, id) => {
    terms.set(t, id);
    offsets[id] = acc;
    acc += df.get(t)!;
  });
  offsets[sortedTerms.length] = acc;
  df.clear();

  const rows = new Uint32Array(acc);
  const freqs = new Uint16Array(acc);
  const fill = offsets.slice(0, sortedTerms.length);
  texts.forEach((text, row) => {
    for (const [t, n] of termCounts(text)) {
      const id = terms.get(t)!;
      const i = fill[id]++;
      rows[i] = row;
      freqs[i] = Math.min(n, 65535);
    }
  });

  return {
    terms,
    offsets,
    rows,
    freqs,
    lengths,
    avgLength: texts.length ? total / texts.length : 0,
    chunkCount: texts.length,
  };
}

export function encodeKeywordIndex(index: KeywordIndex): Uint8Array {
  const termCount = index.terms.size;
  const postingCount = index.rows.length;
  const termList = new Array<string>(termCount);
  for (const [t, id] of index.terms) termList[id] = t;
  const termBytes = new TextEncoder().encode(termList.join("\n"));

  const freqBytes = postingCount * 2;
  const freqPadded = freqBytes + ((4 - (freqBytes % 4)) % 4);
  const size =
    HEADER_BYTES + 4 * index.chunkCount + 4 * (termCount + 1) + 4 * postingCount + freqPadded + termBytes.length;
  const buf = new ArrayBuffer(size);
  const view = new DataView(buf);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, index.chunkCount, true);
  view.setUint32(8, termCount, true);
  view.setUint32(12, postingCount, true);
  view.setFloat32(16, index.avgLength, true);

  let off = HEADER_BYTES;
  const putU32 = (arr: Uint32Array) => {
    for (let i = 0; i < arr.length; i++) view.setUint32(off + i * 4, arr[i], true);
    off += arr.length * 4;
  };
  putU32(index.lengths);
  putU32(index.offsets);
  putU32(index.rows);
  for (let i = 0; i < postingCount; i++) view.setUint16(off + i * 2, index.freqs[i], true);
  off += freqPadded;
  new Uint8Array(buf, off).set(termBytes);
  return new Uint8Array(buf);
}

const LITTLE_ENDIAN = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;

export function decodeKeywordIndex(bytes: ArrayBuffer | Uint8Array): KeywordIndex {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8.byteLength < HEADER_BYTES || view.getUint32(0, true) !== MAGIC) {
    throw new Error("keyword.bin: bad header");
  }
  const chunkCount = view.getUint32(4, true);
  const termCount = view.getUint32(8, true);
  const postingCount = view.getUint32(12, true);
  const avgLength = view.getFloat32(16, true);

  // Views when the platform and alignment allow (no copy), else a copy.
  const zeroCopy = LITTLE_ENDIAN && u8.byteOffset % 4 === 0;
  let off = HEADER_BYTES;
  const u32 = (n: number) => {
    let out: Uint32Array;
    if (zeroCopy) out = new Uint32Array(u8.buffer, u8.byteOffset + off, n);
    else {
      out = new Uint32Array(n);
      for (let i = 0; i < n; i++) out[i] = view.getUint32(off + i * 4, true);
    }
    off += n * 4;
    return out;
  };
  const lengths = u32(chunkCount);
  const offsets = u32(termCount + 1);
  const rows = u32(postingCount);
  let freqs: Uint16Array;
  if (zeroCopy) freqs = new Uint16Array(u8.buffer, u8.byteOffset + off, postingCount);
  else {
    freqs = new Uint16Array(postingCount);
    for (let i = 0; i < postingCount; i++) freqs[i] = view.getUint16(off + i * 2, true);
  }
  off += postingCount * 2 + ((4 - ((postingCount * 2) % 4)) % 4);

  const termText = new TextDecoder().decode(u8.subarray(off));
  const list = termCount ? termText.split("\n") : [];
  if (list.length !== termCount) throw new Error(`keyword.bin: ${list.length} terms, expected ${termCount}`);
  const terms = new Map<string, number>();
  list.forEach((t, id) => terms.set(t, id));
  return { terms, offsets, rows, freqs, lengths, avgLength, chunkCount };
}
