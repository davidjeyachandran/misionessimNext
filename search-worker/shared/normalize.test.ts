import { describe, expect, it } from "vitest";
import { countWords, normalize, normalizeWithMap, tokenize } from "./normalize";

describe("normalize", () => {
  it("lowercases and strips accents, including ñ and ü", () => {
    expect(normalize("Misión en Perú")).toBe("mision en peru");
    expect(normalize("Año pingüino")).toBe("ano pinguino");
  });

  it("turns punctuation runs (¿ ¡ « » quotes, dashes) into single spaces and trims", () => {
    expect(normalize("¿Cómo saber si Dios me llama?")).toBe("como saber si dios me llama");
    expect(normalize("  ¡Hola!  «mundo» — fin.  ")).toBe("hola mundo fin");
    expect(normalize("Côte d'Ivoire")).toBe("cote d ivoire");
  });

  it("keeps digits", () => {
    expect(normalize("VAMOS 2014, número 3")).toBe("vamos 2014 numero 3");
  });

  it("returns an empty string for punctuation-only input", () => {
    expect(normalize(" ¿?¡! ")).toBe("");
    expect(tokenize(" ¿?¡! ")).toEqual([]);
  });

  it("maps every normalised character back to its source position", () => {
    const src = "¿La Misión?";
    const { text, map } = normalizeWithMap(src);
    expect(text).toBe("la mision");
    expect(map).toHaveLength(text.length);
    // "mision" starts at text index 3 → source "M" at index 4.
    const start = text.indexOf("mision");
    const end = start + "mision".length - 1;
    expect(src.slice(map[start], map[end] + 1)).toBe("Misión");
  });

  it("maps correctly past characters outside the BMP", () => {
    const src = "😀 Fe";
    const { text, map } = normalizeWithMap(src);
    expect(text).toBe("fe");
    expect(src.slice(map[0], map[1] + 1)).toBe("Fe");
  });
});

describe("tokenize / countWords", () => {
  it("splits normalised text into tokens", () => {
    expect(tokenize("Los fulani, en Níger.")).toEqual(["los", "fulani", "en", "niger"]);
  });

  it("counts whitespace-separated words of raw text", () => {
    expect(countWords("  uno  dos\ntres ")).toBe(3);
    expect(countWords("")).toBe(0);
  });
});

describe("normalize fast path", () => {
  it("matches normalizeWithMap exactly", () => {
    const samples = [
      "¿Cómo saber si Dios me llama?",
      "  ¡Hola!  «mundo» — fin.  ",
      "Côte d'Ivoire, Año 2014: pingüino.",
      "😀 Fe y\tesperanza\n\nİstanbul ÉCOLE",
      "",
      " ¿?¡! ",
      "Ministerio​deportivo",
      "phi\u0331nxng sus", // standalone combining mark inside a word
    ];
    for (const s of samples) expect(normalize(s)).toBe(normalizeWithMap(s).text);
  });
});
