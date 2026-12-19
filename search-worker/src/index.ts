// search.misionessim.org: one search across misionessim.org and
// historias.misionessim.org. See docs/search-spec.md §2.
//
//   POST /api/search   { q, site, scope? } → ranked results (logged to D1)
//   POST /api/click    { searchId, url, rank } as text/plain (sendBeacon)
//   GET  /health       index versions and sizes (no personal data)
//   GET  /admin…       report and CSV exports, behind Cloudflare Access (admin.ts)
//   scheduled          180-day retention and the monthly R2 export (cron.ts)

import { MODEL, l2normalize, type Site } from "../shared/index-format";
import { parseQuery } from "../shared/query";
import { handleAdmin } from "./admin";
import { recordClick } from "./click";
import { runScheduled } from "./cron";
import type { Env, ExecutionContextLike, ScheduledControllerLike } from "./env";
import { ensureIndexes, indexStatus } from "./indexes";
import { rank, type RankParams } from "./rank";
import { correctQuery } from "./spell";

export const SITES_ALL: readonly Site[] = ["sim", "historias"];
type Scope = "all" | Site;

const MIN_QUERY = 2;
const MAX_QUERY = 200;

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(code);
  }
}

const list = (csv: string) => csv.split(",").map((s) => s.trim()).filter(Boolean);
const num = (value: string | undefined, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export function rankParams(env: Env): RankParams {
  return {
    minScore: num(env.MIN_SCORE, 0.55),
    maxResults: Math.max(1, Math.floor(num(env.MAX_RESULTS, 10))),
    wBm25: num(env.W_BM25, 0.5),
    wSem: num(env.W_SEM, 0.5),
    dupCos: num(env.DUP_COS, 0.97),
    tier4MaxTerms: num(env.TIER4_MAX_TERMS, Infinity),
  };
}

function corsHeaders(env: Env, origin: string | null): Record<string, string> {
  if (!origin || !list(env.ALLOWED_ORIGINS).includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(body: unknown, status: number, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

export interface SearchRequest {
  q: string;
  site: Site;
  scope: Scope;
}

export function parseSearchBody(body: unknown, env: Env): SearchRequest {
  if (!body || typeof body !== "object") throw new HttpError(400, "invalid_body");
  const { q, site, scope } = body as Record<string, unknown>;
  if (typeof q !== "string") throw new HttpError(400, "invalid_query");
  const query = q.replace(/\s+/g, " ").trim();
  if (query.length < MIN_QUERY || query.length > MAX_QUERY) throw new HttpError(400, "invalid_query");
  const sites = list(env.SITES) as Site[];
  if (typeof site !== "string" || !SITES_ALL.includes(site as Site)) throw new HttpError(400, "invalid_site");
  const s = scope ?? "all";
  if (s !== "all" && !(typeof s === "string" && sites.includes(s as Site))) throw new HttpError(400, "invalid_scope");
  return { q: query, site: site as Site, scope: s as Scope };
}

function utcMidnight(now: number): number {
  const d = new Date(now);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

async function embedQuery(env: Env, q: string): Promise<Float32Array | null> {
  try {
    const out = (await env.AI.run(MODEL, { text: [q] })) as { data?: number[][] };
    const v = out?.data?.[0];
    return v ? l2normalize(v) : null;
  } catch (err) {
    // Keyword tiers still answer; only the meaning-only tier is lost.
    console.warn(`query embedding failed: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
}

export async function handleSearch(
  request: Request,
  env: Env,
  ctx: ExecutionContextLike,
  now: number = Date.now(),
): Promise<{ status: number; body: unknown }> {
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const { success } = await env.RL.limit({ key: ip });
  if (!success) throw new HttpError(429, "rate_limited");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, "invalid_body");
  }
  const req = parseSearchBody(body, env);

  const cap = Math.floor(num(env.DAILY_CAP, 1000));
  const today = await env.DB.prepare("SELECT COUNT(*) AS n FROM searches WHERE ts >= ?")
    .bind(utcMidnight(now))
    .first<{ n: number }>();
  if ((today?.n ?? 0) >= cap) throw new HttpError(503, "daily_cap");

  const sites = (req.scope === "all" ? list(env.SITES) : [req.scope]) as Site[];
  const [indexes, vector] = await Promise.all([ensureIndexes(env.INDEX, sites), embedQuery(env, req.q)]);
  if (indexes.length === 0) throw new HttpError(503, "index_unavailable");

  // A misspelled word matches no page, so search with the closest real word
  // instead, and embed that corrected text too (one extra call, typos only).
  const { query, corrected } = correctQuery(indexes, parseQuery(req.q));
  const queryVector = corrected ? ((await embedQuery(env, corrected)) ?? vector) : vector;
  const results = rank(indexes, query, queryVector, rankParams(env));
  const searchId = crypto.randomUUID();
  const top = results[0];
  if (env.LOG_SEARCHES !== "false") ctx.waitUntil(
    env.DB.prepare(
      "INSERT INTO searches (id, ts, site, scope, query, result_count, top_tier, top_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
      .bind(searchId, now, req.site, req.scope, req.q, results.length, top?.tier ?? null, top?.doc.url ?? null)
      .run()
      .catch((err: unknown) => console.warn(`search log failed: ${String(err)}`)),
  );

  return {
    status: 200,
    body: {
      searchId,
      corrected,
      results: results.map((r) => ({
        url: r.doc.url,
        title: r.doc.title,
        image: r.doc.image,
        site: r.doc.site,
        date: r.doc.date,
        passage: r.passage,
        tier: r.tier,
        score: r.score,
      })),
    },
  };
}

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const cors = corsHeaders(env, origin);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: cors["Access-Control-Allow-Origin"] ? 204 : 403, headers: cors });
    }

    if (url.pathname === "/api/search" && request.method === "POST") {
      // Browsers from other origins are refused; no-Origin callers (curl, the
      // eval script) are allowed, since CORS only protects browsers.
      if (origin && !cors["Access-Control-Allow-Origin"]) return json({ error: "origin_not_allowed" }, 403, {});
      try {
        const { status, body } = await handleSearch(request, env, ctx);
        return json(body, status, cors);
      } catch (err) {
        if (err instanceof HttpError) return json({ error: err.code }, err.status, cors);
        console.error(err);
        return json({ error: "internal" }, 500, cors);
      }
    }

    if (url.pathname === "/api/click" && request.method === "POST") {
      // Always 204: a beacon must never retry, and a bad click is just dropped.
      try {
        const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
        if ((await env.RL.limit({ key: `click:${ip}` })).success) {
          const raw = await request.text();
          ctx.waitUntil(recordClick(env, raw).catch((err: unknown) => console.warn(`click log failed: ${String(err)}`)));
        }
      } catch (err) {
        console.warn(`click failed: ${String(err)}`);
      }
      return new Response(null, { status: 204, headers: cors });
    }

    if ((url.pathname === "/admin" || url.pathname.startsWith("/admin/")) && request.method === "GET") {
      return handleAdmin(request, env);
    }

    if (url.pathname === "/health" && request.method === "GET") {
      const started = Date.now();
      await ensureIndexes(env.INDEX, list(env.SITES) as Site[]);
      return json({ loadMs: Date.now() - started, sites: indexStatus() }, 200, {});
    }

    return json({ error: "not_found" }, 404, cors);
  },

  async scheduled(controller: ScheduledControllerLike, env: Env, ctx: ExecutionContextLike): Promise<void> {
    ctx.waitUntil(runScheduled(controller, env));
  },
};

export default worker;
