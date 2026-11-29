/**
 * Score the search against search-worker/eval/search-eval.json.
 *
 *   npx tsx search-worker/eval/run.ts                      # dev Worker (no logging)
 *   npx tsx search-worker/eval/run.ts --base=https://search.misionessim.org
 *   npx tsx search-worker/eval/run.ts --only=topic-deportivo,name-fulani
 *
 * Reports hit@1, hit@3, hit@10 and MRR over queries with expectations, plus
 * empty-result and duplicate checks, and writes the raw results to
 * search-worker/eval/results/<timestamp>.json. Paced under the Worker's
 * 20 requests/minute rate limit. Prefer the dev Worker: it doesn't log, so
 * evaluation stays out of the search statistics.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const DEV = "https://misionessim-search-dev.davidjeyachandran.workers.dev";
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");
const BASE = (arg("base") ?? DEV).replace(/\/+$/, "");
const ONLY = arg("only")?.split(",");
const PACE_MS = 3200;

interface EvalQuery {
  id: string;
  kind: string;
  q: string;
  scope?: "all" | "sim" | "historias";
  expect: string[];
  expectEmpty?: boolean;
  duplicates?: [string, string];
  note?: string;
}
interface Result {
  url: string;
  title: string;
  site: string;
  tier: number;
  score: number;
}

const dir = path.dirname(new URL(import.meta.url).pathname);
const file = JSON.parse(readFileSync(path.join(dir, "search-eval.json"), "utf8")) as { queries: EvalQuery[] };
const queries = file.queries.filter((q) => !ONLY || ONLY.includes(q.id));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function search(q: EvalQuery): Promise<Result[]> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${BASE}/api/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "misionessim-search-eval" },
      body: JSON.stringify({ q: q.q, site: "sim", scope: q.scope ?? "all" }),
    });
    if (res.status === 429) {
      await sleep(20_000);
      continue;
    }
    if (!res.ok) throw new Error(`${q.id}: HTTP ${res.status} ${await res.text()}`);
    return ((await res.json()) as { results: Result[] }).results;
  }
  throw new Error(`${q.id}: rate limited`);
}

async function main() {
  console.log(`Evaluating ${queries.length} queries against ${BASE}\n`);
  const rows: Array<{ q: EvalQuery; results: Result[]; rank: number | null; ok: boolean; problem?: string }> = [];
  for (const [i, q] of queries.entries()) {
    if (i > 0) await sleep(PACE_MS);
    const results = await search(q);
    const urls = results.map((r) => r.url);
    const ranks = q.expect.map((u) => urls.indexOf(u)).filter((r) => r >= 0);
    const rank = ranks.length ? Math.min(...ranks) + 1 : null;
    let ok = q.expectEmpty ? results.length === 0 : rank !== null && rank <= 3;
    let problem: string | undefined;
    if (q.expectEmpty && results.length) problem = `${results.length} results (expected none)`;
    if (q.duplicates && q.duplicates.every((u) => urls.includes(u))) {
      ok = false;
      problem = "both duplicates shown";
    }
    rows.push({ q, results, rank, ok, problem });
    const top = results[0] ? `t${results[0].tier} ${results[0].title.slice(0, 48)}` : "(no results)";
    console.log(
      `${ok ? "✓" : "✗"} ${q.id.padEnd(26)} rank ${String(rank ?? "–").padStart(2)}  n=${String(results.length).padStart(2)}  top: ${top}${problem ? `  ← ${problem}` : ""}`,
    );
  }

  const scored = rows.filter((r) => r.q.expect.length);
  const hit = (k: number) => scored.filter((r) => r.rank !== null && r.rank <= k).length / scored.length;
  const mrr = scored.reduce((s, r) => s + (r.rank ? 1 / r.rank : 0), 0) / scored.length;
  const empties = rows.filter((r) => r.q.expectEmpty);
  const dups = rows.filter((r) => r.q.duplicates);
  const summary = {
    base: BASE,
    at: new Date().toISOString(),
    queries: rows.length,
    hit1: +hit(1).toFixed(3),
    hit3: +hit(3).toFixed(3),
    hit10: +hit(10).toFixed(3),
    mrr: +mrr.toFixed(3),
    emptyOk: `${empties.filter((r) => r.results.length === 0).length}/${empties.length}`,
    duplicatesOk: `${dups.filter((r) => r.problem !== "both duplicates shown").length}/${dups.length}`,
    tierMix: rows.reduce<Record<string, number>>((m, r) => {
      const t = String(r.results[0]?.tier ?? "none");
      m[t] = (m[t] ?? 0) + 1;
      return m;
    }, {}),
  };
  console.log(`\n${JSON.stringify(summary, null, 2)}`);

  const out = path.join(dir, "results");
  mkdirSync(out, { recursive: true });
  const name = path.join(out, `${summary.at.replace(/[:.]/g, "-")}.json`);
  writeFileSync(name, JSON.stringify({ summary, rows: rows.map(({ q, results, rank, ok, problem }) => ({ id: q.id, q: q.q, rank, ok, problem, results })) }, null, 1));
  console.log(`\nwrote ${path.relative(process.cwd(), name)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
