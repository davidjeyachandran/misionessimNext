// The search Worker end to end, with in-memory stand-ins for its bindings:
// R2 (Map), Workers AI (fixed vectors per query), rate limiting (switch) and
// D1 (node:sqlite running the real migration).
import type { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DIMS,
  currentKey,
  encodeVectors,
  indexKeys,
  type IndexChunk,
  type IndexDoc,
  type Site,
} from "../../search-worker/shared/index-format";
import type { Env } from "../../search-worker/src/env";
import { fakeD1, fakeR2 } from "./helpers/worker-bindings";
import worker from "../../search-worker/src/index";
import { ensureIndexes, resetIndexes } from "../../search-worker/src/indexes";
import { buildKeywordIndex, decodeKeywordIndex, encodeKeywordIndex } from "../../search-worker/shared/keyword-index";
import { bm25, containsPhrase, rowsWithAll } from "../../search-worker/src/keyword";
import { findMatches, makePassage } from "../../search-worker/src/passage";

// ---------------------------------------------------------------- fixtures

interface FixtureDoc {
  key: string;
  title: string;
  description?: string;
  body?: string;
  heading?: string;
  date: string;
  /** Dimension of the unit vector this doc's chunks point along. */
  dim: number;
  url?: string;
  canonical?: string;
}

const unit = (dim: number, weight = 1) => {
  const v = new Float32Array(DIMS);
  v[dim] = weight;
  return v;
};

function publish(store: Map<string, Uint8Array | string>, site: Site, version: string, fixtures: FixtureDoc[]) {
  const host = site === "sim" ? "https://misionessim.org" : "https://historias.misionessim.org";
  const docs: IndexDoc[] = [];
  const chunks: IndexChunk[] = [];
  const vectors: Float32Array[] = [];
  fixtures.forEach((f, id) => {
    const url = f.url ?? `${host}/${f.key}/`;
    docs.push({
      id,
      url,
      canonical: f.canonical ?? url,
      title: f.title,
      description: f.description ?? "",
      image: `${host}/img.webp`,
      date: f.date,
      site,
    });
    chunks.push({ id: `${site}:${f.key}:0`, doc: id, n: 0, heading: null, text: `${f.title}\n${f.description ?? ""}`, hash: "h" });
    vectors.push(unit(f.dim));
    if (f.body) {
      chunks.push({ id: `${site}:${f.key}:1`, doc: id, n: 1, heading: f.heading ?? null, text: f.body, hash: "h" });
      vectors.push(unit(f.dim));
    }
  });
  const k = indexKeys(site, version);
  store.set(k.docs, JSON.stringify({ version, model: "m", site, generatedAt: "", docs }));
  store.set(k.chunks, JSON.stringify({ chunks }));
  store.set(k.vectors, encodeVectors(vectors, DIMS));
  store.set(k.keyword, encodeKeywordIndex(buildKeywordIndex(chunks.map((c) => c.text))));
  store.set(currentKey(site), JSON.stringify({ version, generatedAt: "", contentHash: "c" }));
}

const SIM: FixtureDoc[] = [
  {
    key: "blog/8-pasos",
    title: "8 pasos para iniciar un ministerio deportivo en una iglesia",
    description: "Cómo empezar.",
    body: "Un ministerio deportivo usa el deporte para hacer discípulos.",
    date: "2026-09-01",
    dim: 2,
  },
  {
    key: "blog/deporte-discipulado",
    title: "Formando discípulos a través del deporte",
    description: "El fútbol como puente.",
    body: "Usamos el fútbol para conectar con jóvenes.",
    date: "2026-08-01",
    dim: 1, // the query vector points here: best on meaning alone
  },
  {
    key: "blog/mision-peru",
    title: "La Misión en Perú",
    description: "Historias de Arequipa.",
    body: "En la sierra del Perú, la iglesia creció entre los quechuas.",
    heading: "Arequipa",
    date: "2025-01-01",
    dim: 3,
  },
  {
    key: "blog/fulani-viejo",
    title: "Los fulani de Níger",
    description: "Un pueblo nómada.",
    date: "2020-01-01",
    dim: 4,
  },
  {
    key: "blog/fulani-nuevo",
    title: "Los fulani en Malí",
    description: "Un pueblo nómada.",
    date: "2024-01-01",
    dim: 5,
  },
];

const HISTORIAS: FixtureDoc[] = [
  {
    key: "simuk/fulani-mariama",
    title: "El tratamiento de Mariama",
    description: "Una historia fulani.",
    body: "Mariama, una mujer fulani, encontró esperanza.",
    date: "2025-06-01",
    dim: 6,
  },
  {
    // Same story as the SIM post below (same title), on a non-canonical URL.
    key: "simuk/duplicado",
    title: "Agua para la aldea",
    description: "Un pozo nuevo.",
    date: "2026-01-01",
    dim: 7,
    canonical: "https://misionessim.org/blog/agua/",
  },
];

const SIM_DUP: FixtureDoc = {
  key: "blog/agua",
  title: "Agua para la aldea",
  description: "Un pozo nuevo.",
  date: "2025-01-01",
  dim: 7,
  url: "https://misionessim.org/blog/agua/",
};

interface Harness {
  env: Env;
  store: Map<string, Uint8Array | string>;
  db: DatabaseSync;
  setRateLimited(v: boolean): void;
  setAiFails(v: boolean): void;
  queryDims: Map<string, number>;
  waits: Promise<unknown>[];
}

function harness(vars: Partial<Env> = {}): Harness {
  const store = new Map<string, Uint8Array | string>();
  publish(store, "sim", "s1", [...SIM, SIM_DUP]);
  publish(store, "historias", "h1", HISTORIAS);
  const d1 = fakeD1();
  let limited = false;
  let aiFails = false;
  const queryDims = new Map<string, number>([
    ["ministerio deportivo", 1],
    ["deporte", 1],
    ["fulani", 6],
  ]);
  const env: Env = {
    AI: {
      run: async (_model, { text }) => {
        if (aiFails) throw new Error("AI down");
        return { data: text.map((t) => Array.from(unit(queryDims.get(t) ?? 1000, 1))) };
      },
    },
    DB: d1,
    INDEX: fakeR2(store),
    RL: { limit: async () => ({ success: !limited }) },
    SITES: "sim,historias",
    ALLOWED_ORIGINS: "https://misionessim.org,https://historias.misionessim.org",
    MIN_SCORE: "0.45",
    MAX_RESULTS: "10",
    DAILY_CAP: "1000",
    W_BM25: "0.5",
    W_SEM: "0.5",
    DUP_COS: "0.97",
    ...vars,
  };
  return {
    env,
    store,
    db: d1.db,
    setRateLimited: (v) => (limited = v),
    setAiFails: (v) => (aiFails = v),
    queryDims,
    waits: [],
  };
}

async function call(h: Harness, body: unknown, origin: string | null = "https://misionessim.org") {
  const headers: Record<string, string> = { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.7" };
  if (origin) headers.Origin = origin;
  const res = await worker.fetch(
    new Request("https://search.misionessim.org/api/search", { method: "POST", headers, body: JSON.stringify(body) }),
    h.env,
    { waitUntil: (p) => void h.waits.push(p) },
  );
  await Promise.all(h.waits);
  return {
    res,
    json: (await res.json()) as { error?: string; searchId?: string; corrected?: string | null; results?: Result[] },
  };
}

interface Result {
  url: string;
  title: string;
  site: string;
  date: string;
  tier: number;
  score: number;
  passage: { text: string; highlights: [number, number][]; heading: string | null };
}

const titles = (r: Result[] | undefined) => (r ?? []).map((x) => x.title);

let h: Harness;
beforeEach(() => {
  resetIndexes();
  h = harness();
});
afterEach(() => resetIndexes());

// ---------------------------------------------------------------- HTTP layer

describe("HTTP", () => {
  it("answers a CORS preflight only for allowed origins", async () => {
    const pre = (origin: string) =>
      worker.fetch(
        new Request("https://search.misionessim.org/api/search", { method: "OPTIONS", headers: { Origin: origin } }),
        h.env,
        { waitUntil: () => {} },
      );
    const ok = await pre("https://historias.misionessim.org");
    expect(ok.status).toBe(204);
    expect(ok.headers.get("Access-Control-Allow-Origin")).toBe("https://historias.misionessim.org");
    expect((await pre("https://evil.example")).status).toBe(403);
  });

  it("refuses browsers from other origins but allows no-Origin callers", async () => {
    expect((await call(h, { q: "fulani", site: "sim" }, "https://evil.example")).res.status).toBe(403);
    expect((await call(h, { q: "fulani", site: "sim" }, null)).res.status).toBe(200);
  });

  it("validates the query, site and scope", async () => {
    for (const body of [
      { q: "a", site: "sim" },
      { q: "x".repeat(201), site: "sim" },
      { q: "   ", site: "sim" },
      { q: "fulani", site: "otra" },
      { q: "fulani", site: "sim", scope: "todo" },
      "no es json",
    ]) {
      const { res, json } = await call(h, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(json.error).toMatch(/^invalid_/);
    }
  });

  it("returns 429 when rate limited", async () => {
    h.setRateLimited(true);
    expect((await call(h, { q: "fulani", site: "sim" })).res.status).toBe(429);
  });

  it("returns 503 once the daily cap is reached, counting only today", async () => {
    h = harness({ DAILY_CAP: "2" });
    const insert = h.db.prepare("INSERT INTO searches (id, ts, site, query, result_count) VALUES (?, ?, 'sim', 'x', 0)");
    insert.run("old", Date.now() - 2 * 86_400_000); // yesterday: not counted
    expect((await call(h, { q: "fulani", site: "sim" })).res.status).toBe(200);
    expect((await call(h, { q: "fulani", site: "sim" })).res.status).toBe(200);
    const { res, json } = await call(h, { q: "fulani", site: "sim" });
    expect(res.status).toBe(503);
    expect(json.error).toBe("daily_cap");
  });

  it("logs each search with site and scope, and nothing identifying", async () => {
    const { json } = await call(h, { q: "  Ministerio   deportivo ", site: "historias", scope: "sim" });
    const row = h.db.prepare("SELECT * FROM searches WHERE id = ?").get(json.searchId!) as Record<string, unknown>;
    expect(row).toMatchObject({ site: "historias", scope: "sim", query: "Ministerio deportivo", top_tier: 1 });
    expect(Object.keys(row).sort()).toEqual(
      ["id", "query", "result_count", "scope", "site", "top_tier", "top_url", "ts"].sort(),
    );
    expect(JSON.stringify(row)).not.toContain("203.0.113.7");
  });
});

describe("search log switch", () => {
  it("skips the D1 log when LOG_SEARCHES is false", async () => {
    h = harness({ LOG_SEARCHES: "false" });
    const { res } = await call(h, { q: "fulani", site: "sim" });
    expect(res.status).toBe(200);
    expect(h.db.prepare("SELECT COUNT(*) AS n FROM searches").get()).toEqual({ n: 0 });
  });
});

// ---------------------------------------------------------------- ranking

describe("ranking", () => {
  it("puts an exact title phrase above a stronger meaning-only match", async () => {
    const { json } = await call(h, { q: "ministerio deportivo", site: "sim" });
    const r = json.results!;
    expect(r[0]).toMatchObject({ title: "8 pasos para iniciar un ministerio deportivo en una iglesia", tier: 1 });
    const semanticOnly = r.find((x) => x.title === "Formando discípulos a través del deporte")!;
    expect(semanticOnly.tier).toBe(5);
  });

  it("matches without accents or capitals", async () => {
    h.queryDims.set("MISION en peru", 1000);
    const phrase = await call(h, { q: "MISION en peru", site: "sim" });
    expect(phrase.json.results![0]).toMatchObject({ title: "La Misión en Perú", tier: 1 });
    // Same words, not adjacent: every term in the title is tier 2.
    h.queryDims.set("peru mision", 1000);
    const terms = await call(h, { q: "peru mision", site: "sim" });
    expect(terms.json.results![0]).toMatchObject({ title: "La Misión en Perú", tier: 2 });
  });

  it("quoted queries return exact-phrase matches only", async () => {
    const { json } = await call(h, { q: '"ministerio deportivo"', site: "sim" });
    expect(json.results!.every((x) => x.tier === 1 || x.tier === 3)).toBe(true);
    expect(titles(json.results)).not.toContain("Formando discípulos a través del deporte");
  });

  it("finds a phrase in the body as tier 3", async () => {
    h.queryDims.set("sierra del peru", 1000);
    const { json } = await call(h, { q: "sierra del peru", site: "sim" });
    expect(json.results![0]).toMatchObject({ title: "La Misión en Perú", tier: 3 });
    expect(json.results![0].passage.heading).toBe("Arequipa");
  });

  it("breaks a tie in favour of the newer page", async () => {
    h.queryDims.set("fulani nomada", 1000);
    const { json } = await call(h, { q: "fulani nómada", site: "sim", scope: "sim" });
    expect(titles(json.results).slice(0, 2)).toEqual(["Los fulani en Malí", "Los fulani de Níger"]);
  });

  it("searches both sites by default and one site when scoped", async () => {
    const both = await call(h, { q: "fulani", site: "sim" });
    expect(new Set(both.json.results!.map((r) => r.site))).toEqual(new Set(["sim", "historias"]));
    const scoped = await call(h, { q: "fulani", site: "sim", scope: "historias" });
    expect(scoped.json.results!.every((r) => r.site === "historias")).toBe(true);
    expect(scoped.json.results!.length).toBeGreaterThan(0);
  });

  it("collapses duplicates to the canonical copy", async () => {
    h.queryDims.set("agua para la aldea", 7);
    const both = await call(h, { q: "agua para la aldea", site: "sim" });
    const copies = both.json.results!.filter((r) => r.title === "Agua para la aldea");
    expect(copies).toHaveLength(1);
    expect(copies[0].url).toBe("https://misionessim.org/blog/agua/");
    // Scoped to Historias, its own copy is the only candidate and is shown.
    const scoped = await call(h, { q: "agua para la aldea", site: "sim", scope: "historias" });
    expect(scoped.json.results![0].url).toBe("https://historias.misionessim.org/simuk/duplicado/");
  });

  it("highlights matches on the original accented text", async () => {
    h.queryDims.set("mision peru", 1000);
    const { json } = await call(h, { q: "mision peru", site: "sim" });
    const p = json.results![0].passage;
    const marked = p.highlights.map(([s, e]) => p.text.slice(s, e));
    expect(marked).toContain("Perú");
  });

  it("still answers from keywords when the embedding call fails", async () => {
    h.setAiFails(true);
    const { res, json } = await call(h, { q: "ministerio deportivo", site: "sim" });
    expect(res.status).toBe(200);
    expect(json.results![0].tier).toBe(1);
    expect(json.results!.every((r) => r.tier <= 4)).toBe(true);
  });

  it("long queries: a page with all the words no longer outranks a strong meaning match", async () => {
    // "agua aldea pozo nuevo" (4 content words) appears in full only on the
    // "Agua para la aldea" pages; the query's meaning points at another doc.
    h.queryDims.set("agua aldea pozo nuevo", 1);
    const vars = { W_BM25: "0.3", W_SEM: "0.7" };
    h = harness({ ...vars, TIER4_MAX_TERMS: "3" });
    h.queryDims.set("agua aldea pozo nuevo", 1);
    const capped = await call(h, { q: "agua aldea pozo nuevo", site: "sim" });
    expect(capped.json.results![0]).toMatchObject({ title: "Formando discípulos a través del deporte", tier: 5 });

    resetIndexes();
    h = harness(vars); // no cap: the all-words page wins on tier
    h.queryDims.set("agua aldea pozo nuevo", 1);
    const uncapped = await call(h, { q: "agua aldea pozo nuevo", site: "sim" });
    expect(uncapped.json.results![0]).toMatchObject({ title: "Agua para la aldea", tier: 4 });
  });

  it("searches with the corrected word when the query is misspelled", async () => {
    const { json } = await call(h, { q: "Fulsni", site: "sim" });
    expect(json.corrected).toBe("fulani");
    expect(titles(json.results)).toContain("Los fulani de Níger");
    expect(json.results![0].passage.highlights.length + json.results![0].tier).toBeGreaterThan(0);
  });

  it("reports no correction for a correctly spelled query", async () => {
    const { json } = await call(h, { q: "fulani", site: "sim" });
    expect(json.corrected).toBeNull();
  });

  it("returns no results when nothing matches", async () => {
    const { json } = await call(h, { q: "zzzz qqqq", site: "sim" });
    expect(json.results).toEqual([]);
  });

  it("caps results at MAX_RESULTS", async () => {
    h = harness({ MAX_RESULTS: "2", MIN_SCORE: "-1" });
    const { json } = await call(h, { q: "fulani", site: "sim" });
    expect(json.results).toHaveLength(2);
  });
});

// ---------------------------------------------------------------- loading

describe("index loading", () => {
  it("serves the other site when one index is missing", async () => {
    h.store.delete(currentKey("historias"));
    const { res, json } = await call(h, { q: "fulani", site: "sim" });
    expect(res.status).toBe(200);
    expect(json.results!.every((r) => r.site === "sim")).toBe(true);
  });

  it("returns 503 when no index can be loaded", async () => {
    h.store.delete(currentKey("historias"));
    h.store.delete(currentKey("sim"));
    expect((await call(h, { q: "fulani", site: "sim" })).res.status).toBe(503);
  });

  it("picks up a new version after the pointer TTL", async () => {
    const t0 = Date.now();
    const [first] = await ensureIndexes(h.env.INDEX, ["sim"], { now: t0 });
    expect(first.version).toBe("s1");
    publish(h.store, "sim", "s2", SIM.slice(0, 1));
    const [cached] = await ensureIndexes(h.env.INDEX, ["sim"], { now: t0 + 1000 });
    expect(cached.version).toBe("s1");
    await ensureIndexes(h.env.INDEX, ["sim"], { now: t0 + 6 * 60_000 }); // refresh starts in background
    const [next] = await ensureIndexes(h.env.INDEX, ["sim"], { now: t0 + 6 * 60_000 + 1 });
    await new Promise((r) => setTimeout(r, 0));
    const [settled] = await ensureIndexes(h.env.INDEX, ["sim"], { now: t0 + 6 * 60_000 + 2 });
    expect([next.version, settled.version]).toContain("s2");
  });

  it("keeps the loaded version if a new one is broken", async () => {
    const t0 = Date.now();
    await ensureIndexes(h.env.INDEX, ["sim"], { now: t0 });
    h.store.set(currentKey("sim"), JSON.stringify({ version: "missing", generatedAt: "", contentHash: "" }));
    await ensureIndexes(h.env.INDEX, ["sim"], { now: t0 + 6 * 60_000, log: () => {} });
    await new Promise((r) => setTimeout(r, 10));
    const [still] = await ensureIndexes(h.env.INDEX, ["sim"], { now: t0 + 6 * 60_000 + 1 });
    expect(still.version).toBe("s1");
  });
});

// ---------------------------------------------------------------- units

describe("keyword index", () => {
  const texts = ["el pozo de agua", "agua agua agua limpia", "una iglesia en la aldea", "el pozo nuevo"];
  const idx = buildKeywordIndex(texts);

  it("scores rarer and more frequent terms higher", () => {
    const scores = bm25(idx, ["agua"]);
    expect(scores.get(1)!).toBeGreaterThan(scores.get(0)!);
    expect(scores.has(2)).toBe(false);
  });

  it("intersects postings", () => {
    expect(rowsWithAll(idx, ["el", "pozo"])).toEqual([0, 3]);
    expect(rowsWithAll(idx, ["pozo", "nada"])).toEqual([]);
  });

  it("matches phrases on token boundaries only", () => {
    expect(containsPhrase("la mision en peru", "mision en")).toBe(true);
    expect(containsPhrase("la misionero", "mision")).toBe(false);
  });
});

describe("keyword.bin", () => {
  it("round-trips through encode/decode", () => {
    const texts = ["el pozo de agua", "agua agua agua limpia", "", "Misión en Perú"];
    const built = buildKeywordIndex(texts);
    const decoded = decodeKeywordIndex(encodeKeywordIndex(built));
    expect(decoded.chunkCount).toBe(4);
    expect(decoded.avgLength).toBeCloseTo(built.avgLength, 5);
    expect([...decoded.terms.keys()]).toEqual([...built.terms.keys()]);
    for (const t of ["agua", "mision", "peru"]) expect(bm25(decoded, [t])).toEqual(bm25(built, [t]));
    expect(Array.from(decoded.lengths)).toEqual(Array.from(built.lengths));
  });

  it("is byte-identical for identical content", () => {
    const a = encodeKeywordIndex(buildKeywordIndex(["b a", "a c"]));
    const b = encodeKeywordIndex(buildKeywordIndex(["b a", "a c"]));
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it("rejects a file with a bad header", () => {
    expect(() => decodeKeywordIndex(new Uint8Array(24))).toThrow(/bad header/);
  });

  it("falls back to building the index when keyword.bin is missing", async () => {
    for (const k of [...h.store.keys()]) if (k.endsWith("keyword.bin")) h.store.delete(k);
    const { json } = await call(h, { q: "ministerio deportivo", site: "sim" });
    expect(json.results![0].tier).toBe(1);
  });
});

describe("passages", () => {
  it("finds whole-word matches only", () => {
    expect(findMatches("Misionero y misión", ["mision"])).toEqual([[12, 18]]);
  });

  it("centres a late match on its sentence and marks cut ends", () => {
    const long = `${"Texto de relleno sin nada. ".repeat(20)}Aquí está la palabra clave fulani. ${"Más texto. ".repeat(20)}`;
    const p = makePassage(long, ["fulani"], null);
    expect(p.text.startsWith("…Aquí está")).toBe(true);
    expect(p.text.endsWith("…")).toBe(true);
    expect(p.text.length).toBeLessThanOrEqual(202);
    const [[s, e]] = p.highlights;
    expect(p.text.slice(s, e)).toBe("fulani");
  });

  it("starts at the beginning when the match is early", () => {
    const p = makePassage("Los fulani viven en el Sahel.", ["fulani"], "Intro");
    expect(p).toEqual({ text: "Los fulani viven en el Sahel.", highlights: [[4, 10]], heading: "Intro" });
  });
});
