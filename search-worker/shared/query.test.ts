import { describe, expect, it } from "vitest";
import { parseQuery } from "./query";

describe("parseQuery", () => {
  it("normalises an unquoted query into a phrase and terms", () => {
    expect(parseQuery("  Fulani   Níger ")).toEqual({
      phrase: "fulani niger",
      quoted: [],
      terms: ["fulani", "niger"],
      contentTerms: ["fulani", "niger"],
    });
  });

  it("drops stopwords from contentTerms but keeps them in terms and phrase", () => {
    const q = parseQuery("¿Cómo saber si Dios me llama?");
    expect(q.phrase).toBe("como saber si dios me llama");
    expect(q.terms).toEqual(["como", "saber", "si", "dios", "me", "llama"]);
    expect(q.contentTerms).toEqual(["saber", "dios", "llama"]);
  });

  it("falls back to all terms when the query is only stopwords", () => {
    expect(parseQuery("de la").contentTerms).toEqual(["de", "la"]);
  });

  it("extracts straight, curly and guillemet quoted phrases", () => {
    expect(parseQuery('"Iglesia de la Puerta" lima').quoted).toEqual(["iglesia de la puerta"]);
    expect(parseQuery("“Ébola” y «Liberia»").quoted).toEqual(["ebola", "liberia"]);
  });

  it("keeps quoted words in phrase and terms", () => {
    const q = parseQuery('misión "en Asia"');
    expect(q.phrase).toBe("mision en asia");
    expect(q.terms).toEqual(["mision", "en", "asia"]);
  });

  it("ignores unbalanced and empty quotes", () => {
    expect(parseQuery('"misiones en peru')).toMatchObject({ quoted: [], phrase: "misiones en peru" });
    expect(parseQuery('"" fe').quoted).toEqual([]);
  });

  it("dedupes repeated terms", () => {
    expect(parseQuery("fe Fe FE").terms).toEqual(["fe"]);
  });
});
