// D1 queries behind /admin, the CSV export and the monthly R2 export. Kept
// in one place so search-worker/README.md can quote them for console use.

import type { D1Like } from "./env";

export interface Range {
  from: number; // unix ms, inclusive
  to: number; // unix ms, exclusive
}

/** [first ms of month, first ms of next month) for "YYYY-MM", in UTC. */
export function monthRange(month: string): Range | null {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  if (mo < 1 || mo > 12) return null;
  return { from: Date.UTC(y, mo - 1, 1), to: Date.UTC(y, mo, 1) };
}

export function monthOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function shiftMonth(month: string, delta: number): string {
  const r = monthRange(month)!;
  const d = new Date(r.from);
  return monthOf(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1));
}

/** [from, to) for "YYYY-MM-DD" dates (to is inclusive as a day). */
export function dayRange(from: string, to: string): Range | null {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (!day.test(from) || !day.test(to)) return null;
  const f = Date.parse(`${from}T00:00:00Z`);
  const t = Date.parse(`${to}T00:00:00Z`) + 86_400_000;
  return Number.isFinite(f) && Number.isFinite(t) && f < t ? { from: f, to: t } : null;
}

export interface Dashboard {
  total: number;
  clickedSearches: number;
  bySite: Array<{ site: string; n: number }>;
  byScope: Array<{ scope: string; n: number }>;
  byTier: Array<{ tier: number | null; n: number }>;
  perDay: Array<{ day: string; n: number }>;
  topQueries: Array<{ query: string; n: number; avg_results: number }>;
  zeroResults: Array<{ query: string; n: number; last: number }>;
  topClicked: Array<{ url: string; n: number; avg_rank: number }>;
}

export async function dashboard(db: D1Like, r: Range): Promise<Dashboard> {
  const all = async <T>(sql: string) => (await db.prepare(sql).bind(r.from, r.to).all<T>()).results;
  const one = async <T>(sql: string) => (await db.prepare(sql).bind(r.from, r.to).first<T>())!;
  const IN_RANGE = "ts >= ? AND ts < ?";

  const [total, clicked, bySite, byScope, byTier, perDay, topQueries, zeroResults, topClicked] = await Promise.all([
    one<{ n: number }>(`SELECT COUNT(*) AS n FROM searches WHERE ${IN_RANGE}`),
    one<{ n: number }>(
      `SELECT COUNT(DISTINCT c.search_id) AS n FROM clicks c JOIN searches s ON s.id = c.search_id WHERE s.ts >= ? AND s.ts < ?`,
    ),
    all<{ site: string; n: number }>(
      `SELECT site, COUNT(*) AS n FROM searches WHERE ${IN_RANGE} GROUP BY site ORDER BY n DESC`,
    ),
    all<{ scope: string; n: number }>(
      `SELECT scope, COUNT(*) AS n FROM searches WHERE ${IN_RANGE} GROUP BY scope ORDER BY n DESC`,
    ),
    all<{ tier: number | null; n: number }>(
      `SELECT top_tier AS tier, COUNT(*) AS n FROM searches WHERE ${IN_RANGE} GROUP BY top_tier ORDER BY top_tier`,
    ),
    all<{ day: string; n: number }>(
      `SELECT strftime('%Y-%m-%d', ts / 1000, 'unixepoch') AS day, COUNT(*) AS n FROM searches WHERE ${IN_RANGE} GROUP BY day ORDER BY day`,
    ),
    all<{ query: string; n: number; avg_results: number }>(
      `SELECT MIN(query) AS query, COUNT(*) AS n, AVG(result_count) AS avg_results FROM searches WHERE ${IN_RANGE} GROUP BY lower(query) ORDER BY n DESC, query LIMIT 50`,
    ),
    all<{ query: string; n: number; last: number }>(
      `SELECT MIN(query) AS query, COUNT(*) AS n, MAX(ts) AS last FROM searches WHERE ${IN_RANGE} AND result_count = 0 GROUP BY lower(query) ORDER BY n DESC, last DESC LIMIT 50`,
    ),
    all<{ url: string; n: number; avg_rank: number }>(
      `SELECT c.url AS url, COUNT(*) AS n, AVG(c.rank) AS avg_rank FROM clicks c JOIN searches s ON s.id = c.search_id WHERE s.ts >= ? AND s.ts < ? GROUP BY c.url ORDER BY n DESC LIMIT 30`,
    ),
  ]);
  return { total: total.n, clickedSearches: clicked.n, bySite, byScope, byTier, perDay, topQueries, zeroResults, topClicked };
}

export interface ExportRow {
  id: string;
  ts: number;
  site: string;
  scope: string;
  query: string;
  result_count: number;
  top_tier: number | null;
  top_url: string | null;
  clicked_url: string | null;
  clicked_rank: number | null;
  clicked_ts: number | null;
}

/** Every search in range, left-joined with its first click. */
export async function exportRows(db: D1Like, r: Range): Promise<ExportRow[]> {
  return (
    await db
      .prepare(
        `SELECT s.id, s.ts, s.site, s.scope, s.query, s.result_count, s.top_tier, s.top_url,
                c.url AS clicked_url, c.rank AS clicked_rank, c.ts AS clicked_ts
         FROM searches s
         LEFT JOIN (SELECT search_id, MIN(id) AS first_id FROM clicks GROUP BY search_id) f ON f.search_id = s.id
         LEFT JOIN clicks c ON c.id = f.first_id
         WHERE s.ts >= ? AND s.ts < ?
         ORDER BY s.ts`,
      )
      .bind(r.from, r.to)
      .all<ExportRow>()
  ).results;
}

/** Deletes rows older than `days`; clicks first (they reference searches). */
export async function purgeOlderThan(db: D1Like, days: number, now: number): Promise<void> {
  const cutoff = now - days * 86_400_000;
  await db.prepare("DELETE FROM clicks WHERE ts < ? OR search_id IN (SELECT id FROM searches WHERE ts < ?)").bind(cutoff, cutoff).run();
  await db.prepare("DELETE FROM searches WHERE ts < ?").bind(cutoff).run();
}
