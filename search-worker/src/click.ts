// POST /api/click: which result a visitor opened. Sent with
// navigator.sendBeacon as text/plain (a JSON content type would need a CORS
// preflight, which beacons can't do). Always answers 204 so a beacon never
// retries; invalid clicks are dropped silently.

import type { Env } from "./env";

export const CLICK_HOSTS = new Set(["misionessim.org", "www.misionessim.org", "historias.misionessim.org"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY = 2048;

export interface Click {
  searchId: string;
  url: string;
  rank: number;
}

/** The click if its shape is valid, else null. Doesn't touch the database. */
export function parseClick(raw: string): Click | null {
  if (!raw || raw.length > MAX_BODY) return null;
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!body || typeof body !== "object") return null;
  const { searchId, url, rank } = body as Record<string, unknown>;
  if (typeof searchId !== "string" || !UUID.test(searchId)) return null;
  if (typeof rank !== "number" || !Number.isInteger(rank) || rank < 1 || rank > 50) return null;
  if (typeof url !== "string" || url.length > 500) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || !CLICK_HOSTS.has(parsed.hostname)) return null;
  return { searchId, url: parsed.toString(), rank };
}

/** Records a valid click on a search that exists. Returns whether a row was written. */
export async function recordClick(env: Env, raw: string, now: number = Date.now()): Promise<boolean> {
  if (env.LOG_SEARCHES === "false") return false;
  const click = parseClick(raw);
  if (!click) return false;
  const search = await env.DB.prepare("SELECT id FROM searches WHERE id = ?").bind(click.searchId).first();
  if (!search) return false;
  await env.DB.prepare("INSERT INTO clicks (search_id, ts, url, rank) VALUES (?, ?, ?, ?)")
    .bind(click.searchId, now, click.url, click.rank)
    .run();
  return true;
}
