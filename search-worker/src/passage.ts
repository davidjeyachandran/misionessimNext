// The ~200-character passage shown under a result, centred on the first
// match, with highlight offsets into the passage's own (accented) text.

import { normalizeWithMap } from "../shared/normalize";

export const PASSAGE_CHARS = 200;
/** How far back from the first hit to look for a sentence start. */
const LOOKBACK = 80;

export interface Passage {
  text: string;
  /** [start, end) offsets into `text`. */
  highlights: Array<[number, number]>;
  heading: string | null;
}

/** [start, end) ranges in `source` where any needle occurs on token boundaries. */
export function findMatches(source: string, needles: readonly string[]): Array<[number, number]> {
  const { text, map } = normalizeWithMap(source);
  const ranges: Array<[number, number]> = [];
  for (const needle of new Set(needles.filter(Boolean))) {
    let from = 0;
    for (;;) {
      const i = text.indexOf(needle, from);
      if (i === -1) break;
      const end = i + needle.length;
      const boundaryBefore = i === 0 || text[i - 1] === " ";
      const boundaryAfter = end === text.length || text[end] === " ";
      if (boundaryBefore && boundaryAfter) {
        const last = map[end - 1];
        const lastLen = source.codePointAt(last)! > 0xffff ? 2 : 1;
        ranges.push([map[i], last + lastLen]);
      }
      from = i + 1;
    }
  }
  // Sort, then merge overlaps (a phrase and its own words).
  ranges.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const prev = merged[merged.length - 1];
    if (prev && r[0] <= prev[1]) prev[1] = Math.max(prev[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged;
}

const SENTENCE_END = /[.?!…]["'”’»)\]]*\s/g;

export function makePassage(
  source: string,
  needles: readonly string[],
  heading: string | null,
  maxChars: number = PASSAGE_CHARS,
): Passage {
  const clean = source.replace(/\s+/g, " ").trim();
  const matches = findMatches(clean, needles);

  let start = 0;
  if (matches.length && matches[0][0] > maxChars * 0.6) {
    const hit = matches[0][0];
    // Prefer the start of the hit's sentence, if it is close enough.
    const windowStart = Math.max(0, hit - LOOKBACK);
    SENTENCE_END.lastIndex = windowStart;
    let sentenceStart = -1;
    for (let m = SENTENCE_END.exec(clean); m && m.index < hit; m = SENTENCE_END.exec(clean)) {
      sentenceStart = m.index + m[0].length;
    }
    if (sentenceStart >= 0 && sentenceStart <= hit) start = sentenceStart;
    else {
      const space = clean.lastIndexOf(" ", Math.max(0, hit - 40));
      start = space > 0 ? space + 1 : 0;
    }
  }

  let end = Math.min(clean.length, start + maxChars);
  if (end < clean.length) {
    const space = clean.lastIndexOf(" ", end);
    if (space > start + maxChars * 0.5) end = space;
  }

  const prefix = start > 0 ? "…" : "";
  const suffix = end < clean.length ? "…" : "";
  const text = `${prefix}${clean.slice(start, end).trimEnd()}${suffix}`;
  const shift = prefix.length - start;
  const highlights = matches
    .filter(([s, e]) => s >= start && e <= end)
    .map(([s, e]): [number, number] => [s + shift, e + shift]);
  return { text, highlights, heading };
}
