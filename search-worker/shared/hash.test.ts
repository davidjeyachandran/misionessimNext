import { describe, expect, it } from "vitest";
import { chunkHash, sha256Hex } from "./hash";

describe("hash", () => {
  it("matches a known SHA-256 digest", async () => {
    expect(await sha256Hex("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("is stable and changes with the model or the text", async () => {
    const a = await chunkHash("@cf/baai/bge-m3", "Título: texto");
    expect(await chunkHash("@cf/baai/bge-m3", "Título: texto")).toBe(a);
    expect(await chunkHash("@cf/other/model", "Título: texto")).not.toBe(a);
    expect(await chunkHash("@cf/baai/bge-m3", "Título: texto.")).not.toBe(a);
  });
});
