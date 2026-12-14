// Typo correction against the index vocabulary (search-worker/src/spell.ts).
import { describe, expect, it } from "vitest";
import { buildKeywordIndex } from "../../search-worker/shared/keyword-index";
import { parseQuery } from "../../search-worker/shared/query";
import type { SiteIndex } from "../../search-worker/src/indexes";
import { correctQuery, editDistance, maxEdits } from "../../search-worker/src/spell";

/** Only the keyword index matters to spell.ts. */
function siteIndex(texts: string[]): SiteIndex {
  return { keyword: buildKeywordIndex(texts) } as SiteIndex;
}

const times = (n: number, text: string) => Array.from({ length: n }, () => text);

const SIM = siteIndex([
  ...times(5, "Revista VAMOS: cuidado integral del misionero"),
  ...times(4, "Aprendices orales y discipulado en la iglesia"),
  ...times(3, "Discipulado y oración"),
  ...times(300, "Oración por las misiones"),
  "Revista sobre la oracio", // a stray typo on one page
  "Sanson y los filisteos", // real but rare word
  ...times(2, "pastor pastora"),
]);
const HIST = siteIndex(times(3, "Historias de oración"));

const fix = (q: string, indexes = [SIM, HIST]) => correctQuery(indexes, parseQuery(q)).corrected;

describe("editDistance", () => {
  it("counts inserts, deletes, substitutions and adjacent swaps as one edit", () => {
    expect(editDistance("integrl", "integral", 2)).toBe(1);
    expect(editDistance("integlal", "integral", 2)).toBe(1);
    expect(editDistance("oarles", "orales", 2)).toBe(1);
    expect(editDistance("apredices", "aprendices", 2)).toBe(1);
  });

  it("stops early once the limit is passed", () => {
    expect(editDistance("abc", "xyz", 1)).toBe(2);
    expect(editDistance("short", "much longer", 2)).toBe(3);
  });

  it("allows two edits only for longer words", () => {
    expect(maxEdits(9)).toBe(1);
    expect(maxEdits(10)).toBe(2);
  });
});

describe("correctQuery", () => {
  it("fixes the misspellings seen in the search log", () => {
    expect(fix("Cuidado integrL")).toBe("cuidado integral");
    expect(fix("Cuidado integlal")).toBe("cuidado integral");
    expect(fix("Apredices orsles")).toBe("aprendices orales");
    expect(fix("Revista disipulado")).toBe("revista discipulado");
    expect(fix("Edicion dicipulado")).toBe("edicion discipulado");
    expect(fix("Rebista vamos")).toBe("revista vamos");
  });

  it("leaves correct queries alone, whatever their accents or capitals", () => {
    expect(fix("Cuidado integral")).toBeNull();
    expect(fix("ORACIÓN")).toBeNull();
  });

  it("fixes a rare stray typo next to a far more common word", () => {
    expect(fix("Revista de la oracio")).toBe("revista de la oracion");
  });

  it("applies the hand-picked variants, even to a word on too few pages", () => {
    expect(fix("Sanzón")).toBe("sanson");
    expect(fix("SANZON")).toBe("sanson");
  });

  it("keeps a rare real word that has no common neighbour", () => {
    expect(fix("Sanson")).toBeNull();
  });

  it("never suggests a word found on fewer than three chunks", () => {
    // "pastora" is one edit from "pastoral" but only on two chunks.
    expect(fix("pastoral")).toBeNull();
  });

  it("does not touch quoted queries, stopwords, short words or numbers", () => {
    expect(fix('"cuidado integrl"')).toBeNull();
    expect(fix("orac")).toBeNull();
    expect(fix("cats")).toBeNull();
    expect(fix("2016")).toBeNull();
  });

  it("counts pages across both sites", () => {
    // "historias" only exists in the Historias index.
    expect(fix("histotias", [SIM, HIST])).toBe("historias");
    expect(fix("histotias", [SIM])).toBeNull();
  });

  it("rewrites every part of the parsed query", () => {
    const { query } = correctQuery([SIM, HIST], parseQuery("cuidado integrl"));
    expect(query).toEqual({
      phrase: "cuidado integral",
      quoted: [],
      terms: ["cuidado", "integral"],
      contentTerms: ["cuidado", "integral"],
    });
  });
});
