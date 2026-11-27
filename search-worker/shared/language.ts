// Cheap language check for the index builders: is this doc Spanish?
//
// Counts high-frequency function words that are distinctive for each
// language (words shared with Spanish, like "le", "para" or "sur", are
// deliberately left out of the other lists). Good enough to keep an
// untranslated English/French/Portuguese story out of the index; not a
// general-purpose language detector.

import { tokenize } from "./normalize";

const MARKERS = {
  es: new Set([
    "de", "la", "que", "el", "en", "y", "los", "del", "las", "por", "un",
    "para", "con", "una", "su", "al", "lo", "como", "pero", "sus", "es", "se",
  ]),
  en: new Set([
    "the", "and", "of", "to", "is", "that", "it", "for", "was", "with", "as",
    "on", "are", "be", "this", "by", "at", "from", "have", "they",
  ]),
  fr: new Set([
    "et", "des", "est", "une", "pour", "dans", "qui", "pas", "avec", "du",
    "au", "ce", "cette", "sont", "nous", "vous", "il",
  ]),
  pt: new Set([
    "nao", "uma", "com", "do", "da", "em", "dos", "das", "mais", "voce",
    "muito", "isso", "ele", "foi", "tem",
  ]),
} as const;

export type Lang = keyof typeof MARKERS;

export interface LanguageResult {
  /** True when the text should be indexed as Spanish. */
  ok: boolean;
  /** Language with the most marker hits ("es" when there were none). */
  lang: Lang;
  counts: Record<Lang, number>;
}

/** Below this many marker hits the text is too short to judge reliably. */
const MIN_EVIDENCE = 20;

export function detectSpanish(text: string): LanguageResult {
  const counts: Record<Lang, number> = { es: 0, en: 0, fr: 0, pt: 0 };
  for (const token of tokenize(text)) {
    for (const lang of Object.keys(MARKERS) as Lang[]) {
      if (MARKERS[lang].has(token)) counts[lang]++;
    }
  }
  let lang: Lang = "es";
  for (const l of Object.keys(counts) as Lang[]) {
    if (counts[l] > counts[lang]) lang = l;
  }
  const other = Math.max(counts.en, counts.fr, counts.pt);
  const total = counts.es + other;
  // Short texts (a title, an empty edition intro): only reject on clear
  // evidence of another language.
  const ok =
    total < MIN_EVIDENCE ? counts.es >= other : counts.es >= 2 * other;
  return { ok, lang, counts };
}
