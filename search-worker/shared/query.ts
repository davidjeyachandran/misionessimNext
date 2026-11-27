// Parses what the visitor typed into the pieces the ranking tiers need.
//
//   fulani niger            phrase "fulani niger", terms [fulani, niger]
//   "iglesia de la puerta"  quoted ["iglesia de la puerta"] → only exact-phrase tiers
//   cómo saber si dios      contentTerms [saber, dios] (stopwords not required)
//
// Straight quotes, curly quotes and «guillemets» all work. An unbalanced quote
// is ignored rather than treated as an error.

import { normalize, tokenize } from "./normalize";
import { isStopword } from "./stopwords-es";

export interface ParsedQuery {
  /** Whole query, normalised, quote characters removed. */
  phrase: string;
  /** Normalised text of each balanced quoted span (empty spans dropped). */
  quoted: string[];
  /** Every distinct token, in order of first appearance. */
  terms: string[];
  /**
   * Tokens that must all match for the "all terms" tiers: terms minus
   * stopwords, or all terms if the query is only stopwords.
   */
  contentTerms: string[];
}

const QUOTE_PAIRS: Array<[string, string]> = [
  ['"', '"'],
  ["“", "”"],
  ["«", "»"],
];

export function parseQuery(raw: string): ParsedQuery {
  const quoted: string[] = [];
  let rest = raw;
  for (const [open, close] of QUOTE_PAIRS) {
    let out = "";
    let i = 0;
    while (i < rest.length) {
      const start = rest.indexOf(open, i);
      const end = start === -1 ? -1 : rest.indexOf(close, start + 1);
      if (start === -1 || end === -1) {
        out += rest.slice(i);
        break;
      }
      out += rest.slice(i, start) + " " + rest.slice(start + 1, end) + " ";
      const q = normalize(rest.slice(start + 1, end));
      if (q) quoted.push(q);
      i = end + 1;
    }
    rest = out;
  }

  // Leftover (unbalanced) quote characters are just dropped by normalisation.
  const phrase = normalize(rest);
  const terms = [...new Set(tokenize(rest))];
  const content = terms.filter((t) => !isStopword(t));
  return { phrase, quoted, terms, contentTerms: content.length ? content : terms };
}
