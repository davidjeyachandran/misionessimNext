// Spanish stopwords, already normalised (lowercase, no accents) so they can be
// compared with tokens from normalize.ts directly.
//
// Used by the Worker: a query word in this list is not required for the
// "all query terms" tiers. Stopwords still count inside phrase matches.

export const STOPWORDS_ES: ReadonlySet<string> = new Set([
  "a", "al", "algo", "algunas", "algunos", "ante", "antes", "como", "con",
  "contra", "cual", "cuando", "de", "del", "desde", "donde", "durante", "e",
  "el", "ella", "ellas", "ellos", "en", "entre", "era", "es", "esa", "ese",
  "eso", "esta", "estan", "estar", "estas", "este", "esto", "estos", "fue",
  "ha", "han", "hasta", "hay", "la", "las", "le", "les", "lo", "los", "mas",
  "me", "mi", "mis", "mucho", "muchos", "muy", "nada", "ni", "no", "nos",
  "nosotros", "o", "otra", "otras", "otro", "otros", "para", "pero", "poco",
  "por", "porque", "que", "quien", "quienes", "se", "sea", "ser", "si", "sin",
  "sobre", "son", "su", "sus", "tambien", "tanto", "te", "ti", "todo",
  "todos", "tu", "tus", "u", "un", "una", "uno", "unos", "y", "ya", "yo",
]);

export function isStopword(token: string): boolean {
  return STOPWORDS_ES.has(token);
}
