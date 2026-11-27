import { describe, expect, it } from "vitest";
import { DEFAULT_CHUNK_OPTIONS, chunkDoc, embedText, splitSentences } from "./chunk";
import { countWords } from "./normalize";
import type { Section } from "./sections";

/** A sentence of exactly `n` words, starting with a capital and ending in a period. */
function sentence(n: number, tag: string): string {
  const words = Array.from({ length: n }, (_, i) => (i === 0 ? `Frase${tag}` : `palabra${i}`));
  return `${words.join(" ")}.`;
}

/** A paragraph of `count` sentences of `len` words each. */
function paragraph(count: number, len: number, tag: string): string {
  return Array.from({ length: count }, (_, i) => sentence(len, `${tag}${i}`)).join(" ");
}

const { maxWords, mergeBelowWords, overlapWords } = DEFAULT_CHUNK_OPTIONS;

describe("splitSentences", () => {
  it("splits on terminal punctuation followed by a new sentence", () => {
    expect(splitSentences("Fue al campo. ¿Por qué? ¡Porque Dios lo llamó! Y se quedó.")).toEqual([
      "Fue al campo.",
      "¿Por qué?",
      "¡Porque Dios lo llamó!",
      "Y se quedó.",
    ]);
  });

  it("handles closing quotes and opening guillemets", () => {
    expect(splitSentences("Dijo: «Ven». «Iré», respondió.")).toEqual(["Dijo: «Ven».", "«Iré», respondió."]);
  });

  it("does not split before a lowercase word or inside numbers", () => {
    expect(splitSentences("Costó 3.5 dólares. etc. y más.")).toEqual(["Costó 3.5 dólares. etc. y más."]);
  });
});

describe("chunkDoc", () => {
  it("makes chunk 0 from title and description", () => {
    const [c0] = chunkDoc("  Título  ", " Una   descripción. ", []);
    expect(c0).toEqual({ n: 0, heading: null, text: "Título\nUna descripción.", words: 3 });
  });

  it("uses the title alone when there is no description", () => {
    expect(chunkDoc("Título", null, [])[0].text).toBe("Título");
  });

  it("keeps a short body as one chunk", () => {
    const chunks = chunkDoc("T", "", [{ heading: null, paragraphs: [paragraph(10, 10, "a")] }]);
    expect(chunks).toHaveLength(2);
    expect(chunks[1]).toMatchObject({ n: 1, heading: null, words: 100 });
  });

  it("packs a long section into bounded chunks with sentence-aligned overlap", () => {
    const paragraphs = Array.from({ length: 12 }, (_, i) => paragraph(5, 20, `p${i}`)); // 1,200 words
    const chunks = chunkDoc("T", "", [{ heading: "Historia", paragraphs }]).slice(1);
    expect(chunks.length).toBeGreaterThanOrEqual(4);

    for (const c of chunks) {
      expect(c.heading).toBe("Historia");
      expect(c.words).toBeLessThanOrEqual(maxWords + mergeBelowWords);
      expect(c.text.trim().endsWith(".")).toBe(true); // never ends mid-sentence
    }
    // Every chunk after the first starts with an overlap block: whole trailing
    // sentences of the previous chunk, at most overlapWords long.
    for (let i = 1; i < chunks.length; i++) {
      const overlap = chunks[i].text.split("\n\n")[0];
      expect(chunks[i - 1].text.endsWith(overlap)).toBe(true);
      expect(countWords(overlap)).toBeGreaterThan(0);
      expect(countWords(overlap)).toBeLessThanOrEqual(overlapWords);
      expect(splitSentences(overlap).every((s) => s.endsWith("."))).toBe(true);
    }
    // Nothing is lost: every sentence of the input appears in some chunk.
    const all = chunks.map((c) => c.text).join(" ");
    for (const p of paragraphs) for (const s of splitSentences(p)) expect(all).toContain(s);
  });

  it("numbers chunks consecutively across sections", () => {
    const sections: Section[] = [
      { heading: "Uno", paragraphs: [paragraph(10, 10, "a")] },
      { heading: "Dos", paragraphs: [paragraph(10, 10, "b")] },
    ];
    expect(chunkDoc("T", "", sections).map((c) => [c.n, c.heading])).toEqual([
      [0, null],
      [1, "Uno"],
      [2, "Dos"],
    ]);
  });

  it("merges a short section forward, keeping its heading", () => {
    const sections: Section[] = [
      { heading: "Intro", paragraphs: [paragraph(2, 10, "a")] }, // 20 words
      { heading: "Cuerpo", paragraphs: [paragraph(10, 10, "b")] },
    ];
    const body = chunkDoc("T", "", sections).slice(1);
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({ heading: "Intro", words: 120 });
  });

  it("merges a short last section backward", () => {
    const sections: Section[] = [
      { heading: "Cuerpo", paragraphs: [paragraph(10, 10, "a")] },
      { heading: "Final", paragraphs: [sentence(8, "z")] },
    ];
    const body = chunkDoc("T", "", sections).slice(1);
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({ heading: "Cuerpo", words: 108 });
  });

  it("folds a tiny tail into the previous chunk", () => {
    // 340 words then 20 words: the 20-word tail should not stand alone.
    const sections: Section[] = [{ heading: null, paragraphs: [paragraph(17, 20, "a"), paragraph(1, 20, "b")] }];
    const body = chunkDoc("T", "", sections).slice(1);
    expect(body).toHaveLength(1);
    expect(body[0].words).toBe(360);
  });

  it("splits a paragraph longer than the maximum at sentence boundaries", () => {
    const long = paragraph(40, 20, "x"); // one 800-word paragraph
    const body = chunkDoc("T", "", [{ heading: null, paragraphs: [long] }]).slice(1);
    expect(body.length).toBeGreaterThanOrEqual(3);
    for (const c of body) expect(c.words).toBeLessThanOrEqual(maxWords + mergeBelowWords);
  });

  it("hard-splits a single sentence longer than the maximum", () => {
    const giant = sentence(900, "g");
    const body = chunkDoc("T", "", [{ heading: null, paragraphs: [giant] }]).slice(1);
    expect(body.length).toBeGreaterThanOrEqual(3);
    for (const c of body) expect(c.words).toBeLessThanOrEqual(maxWords + mergeBelowWords);
  });

  it("ignores empty paragraphs and sections", () => {
    const chunks = chunkDoc("T", "", [
      { heading: "Vacía", paragraphs: ["", "   "] },
      { heading: null, paragraphs: [] },
    ]);
    expect(chunks).toHaveLength(1);
  });
});

describe("embedText", () => {
  it("prefixes body chunks with the title but not chunk 0", () => {
    const [c0, c1] = chunkDoc("Mi título", "Desc", [{ heading: null, paragraphs: [paragraph(8, 10, "a")] }]);
    expect(embedText("Mi título", c0)).toBe("Mi título\nDesc");
    expect(embedText("Mi título", c1).startsWith("Mi título: Frase")).toBe(true);
  });
});
