import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DIMS, decodeVectors, rowCount } from "../../search-worker/shared/index-format";
import {
  MAX_EMBED_CHARS,
  estimateTokens,
  packBatches,
  publishIndex,
  type SourceDoc,
} from "../../scripts/search/publish-index";
import { memoryStore } from "../../scripts/search/r2";

function source(key: string, body: string, title = `Título ${key}`): SourceDoc {
  return {
    key,
    doc: {
      url: `https://misionessim.org/blog/2025-01/${key}/`,
      canonical: `https://misionessim.org/blog/2025-01/${key}/`,
      title,
      description: `Descripción de ${key}.`,
      image: "https://misionessim.org/home/x.webp",
      date: "2025-01-01",
      site: "sim",
    },
    sections: [{ heading: null, paragraphs: [body] }],
  };
}

/** Deterministic fake embedder that records what it was asked to embed. */
function fakeEmbed() {
  const calls: string[][] = [];
  const embed = async (texts: string[]) => {
    calls.push(texts);
    return texts.map((t) => {
      const v = new Float32Array(DIMS);
      v[t.length % DIMS] = 1;
      return v;
    });
  };
  return { calls, embed, count: () => calls.flat().length };
}

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "search-index-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const opts = (store: ReturnType<typeof memoryStore>, embed: ReturnType<typeof fakeEmbed>, extra = {}) => ({
  site: "sim" as const,
  store,
  embed: embed.embed,
  outDir: path.join(dir, "out"),
  manifestPath: path.join(dir, "manifest.json"),
  ...extra,
});

describe("publishIndex", () => {
  it("uploads the three files, then current.json last, and writes the manifest", async () => {
    const store = memoryStore();
    const embed = fakeEmbed();
    const r = await publishIndex([source("a", "Uno dos tres."), source("b", "Cuatro cinco.")], opts(store, embed));

    expect(r).toMatchObject({ docs: 2, chunks: 4, embedded: 4, reused: 0, upToDate: false });
    expect(store.puts).toEqual([
      `sim/${r.version}/docs.json`,
      `sim/${r.version}/chunks.json`,
      `sim/${r.version}/vectors.bin`,
      `sim/${r.version}/keyword.bin`,
      "sim/current.json",
    ]);
    const vectors = decodeVectors(store.data.get(`sim/${r.version}/vectors.bin`)!, DIMS);
    expect(rowCount(vectors, DIMS)).toBe(4);
    const chunks = JSON.parse(new TextDecoder().decode(store.data.get(`sim/${r.version}/chunks.json`)!)).chunks;
    expect(chunks.map((c: { id: string }) => c.id)).toEqual(["sim:a:0", "sim:a:1", "sim:b:0", "sim:b:1"]);
    expect(JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"))).toMatchObject({
      site: "sim",
      version: r.version,
      contentHash: r.contentHash,
      docs: 2,
      chunks: 4,
    });
  });

  it("re-running unchanged content embeds and uploads nothing", async () => {
    const store = memoryStore();
    const sources = [source("a", "Uno dos tres.")];
    const first = await publishIndex(sources, opts(store, fakeEmbed()));
    store.puts.length = 0;
    const embed = fakeEmbed();
    const second = await publishIndex(sources, opts(store, embed));
    expect(second).toMatchObject({ version: first.version, upToDate: true, embedded: 0 });
    expect(embed.count()).toBe(0);
    expect(store.puts).toEqual([]);
  });

  it("only embeds changed chunks and keeps a rollback list", async () => {
    const store = memoryStore();
    const v1 = await publishIndex([source("a", "Uno."), source("b", "Dos.")], opts(store, fakeEmbed()));
    const embed = fakeEmbed();
    const v2 = await publishIndex([source("a", "Uno."), source("b", "Dos, cambiado.")], opts(store, embed));
    expect(v2.version).not.toBe(v1.version);
    expect(v2).toMatchObject({ embedded: 1, reused: 3 });
    const current = JSON.parse(new TextDecoder().decode(store.data.get("sim/current.json")!));
    expect(current).toMatchObject({ version: v2.version, previous: [v1.version] });
  });

  it("keeps the newest 3 versions and prunes older ones", async () => {
    const store = memoryStore();
    const versions: string[] = [];
    for (let i = 0; i < 5; i++) {
      versions.push((await publishIndex([source("a", `Versión ${i}.`)], opts(store, fakeEmbed()))).version);
    }
    const stored = new Set([...store.data.keys()].map((k) => k.split("/")[1]));
    expect(stored).toEqual(new Set(["current.json", ...versions.slice(-3)]));
  });

  it("--force re-embeds everything even when unchanged", async () => {
    const store = memoryStore();
    const sources = [source("a", "Uno.")];
    await publishIndex(sources, opts(store, fakeEmbed()));
    const embed = fakeEmbed();
    const r = await publishIndex(sources, opts(store, embed, { force: true }));
    expect(r.embedded).toBe(2);
    expect(r.upToDate).toBe(false);
  });

  it("a dry run writes local files but nothing to the store or manifest", async () => {
    const store = memoryStore();
    await publishIndex([source("a", "Uno.")], opts(store, fakeEmbed(), { dryRun: true, manifestPath: undefined }));
    expect(store.puts).toEqual([]);
    expect(readFileSync(path.join(dir, "out", "docs.json"), "utf8")).toContain('"sim"');
  });

  it("embeds identical chunk text once and batches requests", async () => {
    const store = memoryStore();
    const embed = fakeEmbed();
    const sources = Array.from({ length: 5 }, (_, i) => source(`p${i}`, "Mismo cuerpo.", "Mismo título"));
    const r = await publishIndex(sources, opts(store, embed, { batchSize: 1 }));
    expect(r.chunks).toBe(10);
    // Descriptions differ per doc (5 distinct chunk 0s); the body is shared (1).
    expect(embed.count()).toBe(6);
    expect(embed.calls.every((c) => c.length === 1)).toBe(true);
  });

  it("rejects duplicate source keys", async () => {
    await expect(
      publishIndex([source("a", "x."), source("a", "y.")], opts(memoryStore(), fakeEmbed())),
    ).rejects.toThrow(/duplicate source key a/);
  });
});

describe("packBatches", () => {
  const size = (s: string) => s.length;

  it("splits on count and on the token budget", () => {
    expect(packBatches(["a", "b", "c"], size, 2, 100)).toEqual([["a", "b"], ["c"]]);
    expect(packBatches(["aaaa", "bbbb", "cc"], size, 10, 6)).toEqual([["aaaa"], ["bbbb", "cc"]]);
  });

  it("sends an oversize item on its own instead of dropping it", () => {
    expect(packBatches(["a", "x".repeat(50), "b"], size, 10, 10)).toEqual([["a"], ["x".repeat(50)], ["b"]]);
  });
});

describe("publishIndex embedding limits", () => {
  it("keeps every request under the token budget and caps very long texts", async () => {
    const store = memoryStore();
    const embed = fakeEmbed();
    const long = "x".repeat(20_000); // one "word": the shape that broke the Workers AI limit
    const sources = Array.from({ length: 6 }, (_, i) => source(`p${i}`, `${long}${i}`));
    await publishIndex(sources, opts(store, embed, { maxBatchTokens: 6000 }));
    for (const call of embed.calls) {
      expect(call.reduce((n, t) => n + estimateTokens(t), 0) <= 6000 || call.length === 1).toBe(true);
      for (const t of call) expect(t.length).toBeLessThanOrEqual(MAX_EMBED_CHARS);
    }
  });
});
