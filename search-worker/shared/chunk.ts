// Splits a doc into the chunks that get embedded and keyword-indexed.
//
//   chunk 0   title + description (what a result card shows)
//   chunk 1+  body, per section: paragraphs packed to ~250–350 words, with
//             ~40 words of sentence-aligned overlap between neighbours
//
// Never splits mid-sentence, except a single sentence longer than the
// maximum, which is cut at word boundaries (it would otherwise be unindexable).

import { countWords } from "./normalize";
import type { Section } from "./sections";

export interface ChunkOptions {
  /** Soft lower bound; sections shorter than this stay one chunk. */
  minWords: number;
  maxWords: number;
  /** Trailing sentences of the previous chunk repeated at the start of the next. */
  overlapWords: number;
  /** A section, or a section's last chunk, shorter than this merges with a neighbour. */
  mergeBelowWords: number;
}

export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = {
  minWords: 250,
  maxWords: 350,
  overlapWords: 40,
  mergeBelowWords: 60,
};

export interface Chunk {
  /** 0 = title + description; body chunks count up from 1. */
  n: number;
  heading: string | null;
  /** Plain text as shown in passages (no title prefix). */
  text: string;
  words: number;
}

// Sentence boundary: terminal punctuation (plus closing quotes/brackets),
// whitespace, then something that starts a sentence. Built with new RegExp
// for the same reason as normalize.ts.
const SENTENCE_BOUNDARY = new RegExp(
  "(?<=[.?!…][\"'”’»)\\]]*)\\s+(?=[\"'“«(¿¡]*[\\p{Lu}\\d¿¡])",
  "u",
);

export function splitSentences(paragraph: string): string[] {
  return paragraph
    .split(SENTENCE_BOUNDARY)
    .map((s) => s.trim())
    .filter(Boolean);
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** Text the embedding model sees. Chunk 0 already starts with the title. */
export function embedText(title: string, chunk: Chunk): string {
  return chunk.n === 0 ? chunk.text : `${title}: ${chunk.text}`;
}

export function chunkDoc(
  title: string,
  description: string | null | undefined,
  sections: Section[],
  options: Partial<ChunkOptions> = {},
): Chunk[] {
  const opts = { ...DEFAULT_CHUNK_OPTIONS, ...options };
  const head = clean(title);
  const desc = clean(description ?? "");
  const first = desc ? `${head}\n${desc}` : head;
  const chunks: Chunk[] = [{ n: 0, heading: null, text: first, words: countWords(first) }];

  for (const section of mergeShortSections(sections, opts.mergeBelowWords)) {
    for (const text of packSection(section.paragraphs, opts)) {
      chunks.push({ n: chunks.length, heading: section.heading, text, words: countWords(text) });
    }
  }
  return chunks;
}

function sectionWords(s: Section): number {
  return s.paragraphs.reduce((sum, p) => sum + countWords(p), 0);
}

/** Drop empty paragraphs/sections and fold short sections into a neighbour. */
function mergeShortSections(sections: Section[], below: number): Section[] {
  const cleaned = sections
    .map((s) => ({
      heading: s.heading ? clean(s.heading) || null : null,
      paragraphs: s.paragraphs.map(clean).filter(Boolean),
    }))
    .filter((s) => s.paragraphs.length > 0);

  const out: Section[] = [];
  let carry: Section | null = null;
  for (const s of cleaned) {
    const current: Section = carry
      ? { heading: carry.heading ?? s.heading, paragraphs: [...carry.paragraphs, ...s.paragraphs] }
      : s;
    carry = null;
    if (sectionWords(current) < below) carry = current;
    else out.push(current);
  }
  if (carry) {
    const prev = out[out.length - 1];
    if (prev) prev.paragraphs.push(...carry.paragraphs);
    else out.push(carry);
  }
  return out;
}

interface Unit {
  text: string;
  sentences: string[];
  words: number;
}

/** Paragraphs → units no longer than maxWords (long paragraphs split by sentence). */
function toUnits(paragraphs: string[], max: number): Unit[] {
  const units: Unit[] = [];
  for (const p of paragraphs) {
    const sentences = splitSentences(p).flatMap((s) => hardSplit(s, max));
    let buf: string[] = [];
    let words = 0;
    for (const s of sentences) {
      const w = countWords(s);
      if (words + w > max && buf.length) {
        units.push({ text: buf.join(" "), sentences: buf, words });
        buf = [];
        words = 0;
      }
      buf.push(s);
      words += w;
    }
    if (buf.length) units.push({ text: buf.join(" "), sentences: buf, words });
  }
  return units;
}

/** Last resort for a single sentence longer than max: cut at word boundaries. */
function hardSplit(sentence: string, max: number): string[] {
  const words = sentence.split(/\s+/);
  if (words.length <= max) return [sentence];
  const parts: string[] = [];
  for (let i = 0; i < words.length; i += max) parts.push(words.slice(i, i + max).join(" "));
  return parts;
}

/** Trailing whole sentences totalling at most `budget` words. */
function overlapFrom(sentences: string[], budget: number): string[] {
  const out: string[] = [];
  let words = 0;
  for (let i = sentences.length - 1; i >= 0; i--) {
    const w = countWords(sentences[i]);
    if (words + w > budget) break;
    out.unshift(sentences[i]);
    words += w;
  }
  return out;
}

function packSection(paragraphs: string[], opts: ChunkOptions): string[] {
  const units = toUnits(paragraphs, opts.maxWords);
  const total = units.reduce((s, u) => s + u.words, 0);
  if (total <= opts.maxWords) return units.length ? [units.map((u) => u.text).join("\n\n")] : [];

  interface Draft { overlap: string[]; units: Unit[]; newWords: number }
  const drafts: Draft[] = [];
  let cur: Draft = { overlap: [], units: [], newWords: 0 };
  const overlapWords = (d: Draft) => d.overlap.reduce((s, x) => s + countWords(x), 0);

  for (const u of units) {
    if (cur.units.length && overlapWords(cur) + cur.newWords + u.words > opts.maxWords) {
      drafts.push(cur);
      const prevSentences = cur.units.flatMap((x) => x.sentences);
      cur = { overlap: overlapFrom(prevSentences, opts.overlapWords), units: [], newWords: 0 };
    }
    // Overlap is a nicety: drop it rather than exceed the maximum.
    if (overlapWords(cur) + u.words > opts.maxWords) cur.overlap = [];
    cur.units.push(u);
    cur.newWords += u.words;
  }
  if (cur.units.length) {
    const prev = drafts[drafts.length - 1];
    // A tiny tail reads badly as a result passage: fold it into the previous chunk.
    if (prev && cur.newWords < opts.mergeBelowWords) {
      prev.units.push(...cur.units);
      prev.newWords += cur.newWords;
    } else {
      drafts.push(cur);
    }
  }

  return drafts.map((d) =>
    [...(d.overlap.length ? [d.overlap.join(" ")] : []), ...d.units.map((u) => u.text)].join("\n\n"),
  );
}
