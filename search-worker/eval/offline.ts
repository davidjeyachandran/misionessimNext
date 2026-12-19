/**
 * Tune ranking settings offline: the Worker's own loader and rank() over the
 * real published indexes (local .search-index/ copies written by each
 * site's build:search-index), with query vectors embedded once and cached.
 *
 *   node --env-file=.env.local node_modules/.bin/tsx search-worker/eval/offline.ts
 *   ... offline.ts --grid=small          # fewer combinations
 *   ... offline.ts --show=current,best   # per-query table for those settings
 *
 * Nothing touches the live Worker or its search log.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { l2normalize, type Site } from "../shared/index-format";
import { parseQuery } from "../shared/query";
import type { R2Like } from "../src/env";
import { loadSiteIndex, type SiteIndex } from "../src/indexes";
import { rank, type RankParams } from "../src/rank";
import { correctQuery } from "../src/spell";
import { embedBatch, workersAiFromEnv } from "../../scripts/search/workers-ai";

const dir = path.dirname(new URL(import.meta.url).pathname);
const LOCAL: Record<Site, string> = {
  sim: path.resolve(dir, "../../.search-index/sim"),
  historias: path.join(os.homedir(), "websites/historias.misionessim.org/.search-index/historias"),
};

interface EvalQuery {
  id: string;
  kind: string;
  q: string;
  scope?: "all" | Site;
  expect: string[];
}

function localBucket(site: Site): { bucket: R2Like; version: string } {
  const base = LOCAL[site];
  const version = JSON.parse(readFileSync(path.join(base, "docs.json"), "utf8")).version as string;
  const bucket: R2Like = {
    async get(key) {
      const file = path.join(base, key.split("/").pop()!);
      if (!existsSync(file)) return null;
      const bytes = readFileSync(file);
      return {
        arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
        text: async () => bytes.toString("utf8"),
      };
    },
    put: async () => undefined,
    list: async () => ({ objects: [] }),
  };
  return { bucket, version };
}

async function queryVectors(queries: EvalQuery[]): Promise<Map<string, Float32Array>> {
  const cacheFile = path.join(dir, "results", "query-vectors.json");
  const cache: Record<string, number[]> = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
  const missing = queries.map((q) => q.q).filter((q) => !cache[q]);
  if (missing.length) {
    const vectors = await embedBatch(missing, workersAiFromEnv());
    missing.forEach((q, i) => (cache[q] = Array.from(vectors[i])));
    mkdirSync(path.dirname(cacheFile), { recursive: true });
    writeFileSync(cacheFile, JSON.stringify(cache));
  }
  return new Map(queries.map((q) => [q.q, l2normalize(cache[q.q])]));
}

interface Score {
  name: string;
  params: RankParams;
  hit1: number;
  hit3: number;
  hit10: number;
  mrr: number;
  watch: Record<string, number>;
  avgResults: number;
  perQuery: Array<{ id: string; rank: number | null; top: string; tier: number | null; n: number }>;
}

function score(
  name: string,
  params: RankParams,
  indexes: SiteIndex[],
  queries: EvalQuery[],
  vecs: Map<string, Float32Array>,
  spell = true,
): Score {
  const perQuery: Score["perQuery"] = [];
  const watch: Record<string, number> = {};
  let total = 0;
  for (const q of queries) {
    const scoped = q.scope && q.scope !== "all" ? indexes.filter((i) => i.site === q.scope) : indexes;
    const { query, corrected } = spell ? correctQuery(scoped, parseQuery(q.q)) : { query: parseQuery(q.q), corrected: null };
    const results = rank(scoped, query, vecs.get(corrected ?? q.q)!, params);
    total += results.length;
    const urls = results.map((r) => r.doc.url);
    const ranks = q.expect.map((u) => urls.indexOf(u)).filter((r) => r >= 0);
    if (!q.expect.length) watch[q.id] = results.length;
    perQuery.push({
      id: q.id,
      rank: ranks.length ? Math.min(...ranks) + 1 : null,
      top: results[0]?.doc.title.slice(0, 50) ?? "(none)",
      tier: results[0]?.tier ?? null,
      n: results.length,
    });
  }
  const scored = perQuery.filter((p) => queries.find((q) => q.id === p.id)!.expect.length);
  const hit = (k: number) => scored.filter((p) => p.rank !== null && p.rank <= k).length / scored.length;
  const mrr = scored.reduce((s, p) => s + (p.rank ? 1 / p.rank : 0), 0) / scored.length;
  return { name, params, hit1: hit(1), hit3: hit(3), hit10: hit(10), mrr, watch, avgResults: total / queries.length, perQuery };
}

async function main() {
  const arg = (n: string) => process.argv.find((a) => a.startsWith(`--${n}=`))?.split("=")[1];
  const queries = (JSON.parse(readFileSync(path.join(dir, "search-eval.json"), "utf8")) as { queries: EvalQuery[] }).queries;

  const indexes: SiteIndex[] = [];
  for (const site of ["sim", "historias"] as Site[]) {
    const { bucket, version } = localBucket(site);
    indexes.push(await loadSiteIndex(bucket, site, version));
    console.log(`loaded ${site} ${version}: ${indexes.at(-1)!.docs.length} docs`);
  }
  // The Worker embeds the corrected text when it fixes a typo: embed both.
  const corrections = new Map(queries.map((q) => [q.q, correctQuery(indexes, parseQuery(q.q))]));
  const texts = [...new Set(queries.flatMap((q) => [q.q, corrections.get(q.q)!.corrected ?? q.q]))];
  const vecs = await queryVectors(texts.map((t) => ({ q: t }) as EvalQuery));

  // "current" = the deployed settings (wrangler.toml [vars]).
  const base: RankParams = { minScore: 0.55, maxResults: 10, wBm25: 0.5, wSem: 0.5, dupCos: 0.97, tier4MaxTerms: 3 };
  const small = arg("grid") === "small";
  const grid: Array<[string, RankParams]> = [["current", base]];
  for (const minScore of small ? [0.45, 0.5] : [0.4, 0.45, 0.5, 0.55])
    for (const wBm25 of small ? [0.3, 0.5] : [0.2, 0.3, 0.5, 0.7])
      for (const tier4MaxTerms of [Infinity, 3, 2]) {
        const p = { ...base, minScore, wBm25, wSem: 1 - wBm25, tier4MaxTerms };
        grid.push([`min${minScore} bm${wBm25} t4≤${tier4MaxTerms}`, p]);
      }

  const scores = grid.map(([name, p]) => score(name, p, indexes, queries, vecs));
  scores.push(score("current, no typo fixing", base, indexes, queries, vecs, false));
  const ranked = [...scores].sort((a, b) => b.mrr - a.mrr || b.hit3 - a.hit3 || a.avgResults - b.avgResults);
  const fmt = (s: Score) =>
    `${s.name.padEnd(30)} hit@1 ${s.hit1.toFixed(2)}  hit@3 ${s.hit3.toFixed(2)}  hit@10 ${s.hit10.toFixed(2)}  MRR ${s.mrr.toFixed(3)}  cats=${Object.values(s.watch)[0] ?? "-"}`;
  console.log(`\n${fmt(scores[0])}\n${fmt(scores.at(-1)!)}\n--- top 12 of ${scores.length} ---`);
  ranked.slice(0, 12).forEach((s) => console.log(fmt(s)));

  for (const which of (arg("show") ?? "current,best").split(",")) {
    const s = which === "best" ? ranked[0] : scores.find((x) => x.name === which) ?? scores[0];
    console.log(`\n== ${s.name}`);
    for (const p of s.perQuery) console.log(`  ${String(p.rank ?? "–").padStart(2)}  ${p.id.padEnd(26)} t${p.tier ?? "-"} ${p.top}`);
  }
  writeFileSync(path.join(dir, "results", "offline-latest.json"), JSON.stringify(ranked.slice(0, 20), null, 1));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
