import { describe, expect, it } from "vitest";
import { excerpt, richTextToSections, type RichNode } from "../../scripts/search/richtext-to-sections";

const text = (value: string): RichNode => ({ nodeType: "text", value });
const p = (...content: RichNode[]): RichNode => ({ nodeType: "paragraph", content });
const h = (level: number, value: string): RichNode => ({ nodeType: `heading-${level}`, content: [text(value)] });
const doc = (...content: RichNode[]): RichNode => ({ nodeType: "document", content });

describe("richTextToSections", () => {
  it("starts a section at each heading and keeps text before the first", () => {
    const sections = richTextToSections(
      doc(p(text("Intro.")), h(2, "Primera parte"), p(text("Uno.")), h(3, "Segunda"), p(text("Dos."))),
    );
    expect(sections).toEqual([
      { heading: null, paragraphs: ["Intro."] },
      { heading: "Primera parte", paragraphs: ["Uno."] },
      { heading: "Segunda", paragraphs: ["Dos."] },
    ]);
  });

  it("keeps hyperlink text inline", () => {
    const link = { nodeType: "hyperlink", content: [text("SIM")] };
    expect(richTextToSections(doc(p(text("Visita "), link, text(" hoy."))))[0].paragraphs).toEqual([
      "Visita SIM hoy.",
    ]);
  });

  it("turns each list item into a paragraph", () => {
    const li = (s: string) => ({ nodeType: "list-item", content: [p(text(s))] });
    const list = { nodeType: "unordered-list", content: [li("Orar."), li("Ir.")] };
    expect(richTextToSections(doc(list))[0].paragraphs).toEqual(["Orar.", "Ir."]);
  });

  it("descends into blockquotes", () => {
    const quote = { nodeType: "blockquote", content: [p(text("Id y haced discípulos."))] };
    expect(richTextToSections(doc(quote))[0].paragraphs).toEqual(["Id y haced discípulos."]);
  });

  it("joins table cells with a separator, one paragraph per row", () => {
    const cell = (s: string): RichNode => ({ nodeType: "table-cell", content: [p(text(s))] });
    const row = (...cells: RichNode[]): RichNode => ({ nodeType: "table-row", content: cells });
    const table = { nodeType: "table", content: [row(cell("País"), cell("Obreros")), row(cell("Perú"), cell("12"))] };
    expect(richTextToSections(doc(table))[0].paragraphs).toEqual(["País · Obreros", "Perú · 12"]);
  });

  it("drops embedded assets, rules, empty paragraphs and empty headings", () => {
    const asset: RichNode = { nodeType: "embedded-asset-block", content: [] };
    const sections = richTextToSections(
      doc(asset, { nodeType: "hr", content: [] }, p(text("   ")), h(2, ""), p(text("Texto."))),
    );
    expect(sections).toEqual([{ heading: null, paragraphs: ["Texto."] }]);
  });

  it("returns nothing for a missing body", () => {
    expect(richTextToSections(null)).toEqual([]);
  });
});

describe("excerpt", () => {
  it("returns short bodies whole and cuts long ones at a word boundary", () => {
    expect(excerpt([{ heading: null, paragraphs: ["Corto."] }])).toBe("Corto.");
    const long = excerpt([{ heading: null, paragraphs: ["palabra ".repeat(40).trim()] }], 50);
    expect(long.endsWith("…")).toBe(true);
    expect(long.length).toBeLessThanOrEqual(51);
    expect(long).not.toMatch(/ …$/);
  });
});
