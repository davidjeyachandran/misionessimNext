// Text normalisation shared by the index builders and the Worker. Both sides
// MUST normalise identically, or keyword matches silently stop working.
//
// Rules: lowercase, strip accents (NFD, drop combining marks; ñ → n), and turn
// every run of non-letter/non-digit characters into a single space.
//
// Pure TS, no Node or Worker APIs: this folder is copied into the Historias
// repo (lib/search-shared/) and bundled into the Worker.

// Built with new RegExp so TypeScript's regex checker (target ES2017 at the
// repo root) doesn't reject Unicode property escapes.
const WORD_CHAR = new RegExp("[\\p{L}\\p{N}]", "u");
const COMBINING_MARK = new RegExp("\\p{M}", "gu");

export interface Normalized {
  /** Normalised text: lowercase, accent-free, single spaces, trimmed. */
  text: string;
  /**
   * map[i] = index (UTF-16) in the original string of the character that
   * produced text[i]. Lets a match in normalised text be highlighted in the
   * original, accented text.
   */
  map: number[];
}

/** Normalise and keep a per-character map back to the original string. */
export function normalizeWithMap(input: string): Normalized {
  let text = "";
  const map: number[] = [];
  let i = 0;
  for (const ch of input) {
    const folded = ch.normalize("NFD").replace(COMBINING_MARK, "").toLowerCase();
    // A standalone combining mark (e.g. U+0331 in romanised Thai) belongs to
    // the letter before it: drop it without breaking the word.
    if (folded === "" && ch.normalize("NFD").replace(COMBINING_MARK, "") === "" && ch.trim() !== "") {
      i += ch.length;
      continue;
    }
    let emitted = false;
    for (const out of folded) {
      if (WORD_CHAR.test(out)) {
        text += out;
        // A folded character can expand (e.g. "ß" stays one, ligatures may
        // not): every output unit maps back to the same source position.
        for (let k = 0; k < out.length; k++) map.push(i);
        emitted = true;
      }
    }
    if (!emitted && text.length > 0 && text[text.length - 1] !== " ") {
      text += " ";
      map.push(i);
    }
    i += ch.length;
  }
  if (text.endsWith(" ")) {
    text = text.slice(0, -1);
    map.pop();
  }
  return { text, map };
}

const NON_WORD_RUN = new RegExp("[^\\p{L}\\p{N}]+", "gu");

/**
 * Same result as normalizeWithMap(input).text, done with whole-string native
 * operations instead of a per-character loop. The Worker tokenises ~13M
 * characters when it loads an index, and the per-character version cost
 * 4–9 s of CPU per cold start. Equality with normalizeWithMap is asserted in
 * normalize.test.ts and was checked across every indexed chunk.
 */
export function normalize(input: string): string {
  return input.normalize("NFD").replace(COMBINING_MARK, "").toLowerCase().replace(NON_WORD_RUN, " ").trim();
}

export function tokenize(input: string): string[] {
  const text = normalize(input);
  return text ? text.split(" ") : [];
}

/** Whitespace word count of raw text (used for chunk sizing). */
export function countWords(input: string): number {
  const t = input.trim();
  return t ? t.split(/\s+/).length : 0;
}
