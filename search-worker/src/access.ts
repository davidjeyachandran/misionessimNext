// Cloudflare Access check for /admin. Access sits in front of
// search.misionessim.org/admin* and adds a signed JWT
// (Cf-Access-Jwt-Assertion) to every request it lets through; verifying it
// here means /admin can't be reached around Access (another hostname, a
// misconfigured policy). Fails closed: without ACCESS_TEAM_DOMAIN and
// ACCESS_AUD set, every /admin request is refused.

import type { Env } from "./env";

interface Jwk {
  kid: string;
  kty: string;
  n: string;
  e: string;
  alg?: string;
}

const CERTS_TTL_MS = 60 * 60 * 1000;
let certsCache: { url: string; at: number; keys: Jwk[] } | null = null;

/** For tests. */
export function resetAccessCache(): void {
  certsCache = null;
}

function b64urlBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(s.length / 4) * 4, "=");
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlJson<T>(s: string): T {
  return JSON.parse(new TextDecoder().decode(b64urlBytes(s))) as T;
}

async function certs(team: string, fetchFn: typeof fetch, now: number): Promise<Jwk[]> {
  const url = `https://${team}/cdn-cgi/access/certs`;
  if (certsCache && certsCache.url === url && now - certsCache.at < CERTS_TTL_MS) return certsCache.keys;
  const res = await fetchFn(url);
  if (!res.ok) throw new Error(`Access certs: HTTP ${res.status}`);
  const { keys } = (await res.json()) as { keys: Jwk[] };
  certsCache = { url, at: now, keys };
  return keys;
}

export type AccessResult = { ok: true; email: string | null } | { ok: false; reason: string };

export async function verifyAccess(
  request: Request,
  env: Env,
  options: { fetch?: typeof fetch; now?: number } = {},
): Promise<AccessResult> {
  const team = env.ACCESS_TEAM_DOMAIN?.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const aud = env.ACCESS_AUD;
  if (!team || !aud) return { ok: false, reason: "not_configured" };

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return { ok: false, reason: "missing_token" };
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "malformed" };

  const now = options.now ?? Date.now();
  try {
    const header = b64urlJson<{ kid?: string; alg?: string }>(parts[0]);
    const payload = b64urlJson<{ aud?: string | string[]; exp?: number; nbf?: number; iss?: string; email?: string }>(
      parts[1],
    );
    if (header.alg !== "RS256") return { ok: false, reason: "bad_alg" };

    const keys = await certs(team, options.fetch ?? fetch, now);
    const jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) return { ok: false, reason: "unknown_key" };
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]), signed);
    if (!valid) return { ok: false, reason: "bad_signature" };

    const auds = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    if (!auds.includes(aud)) return { ok: false, reason: "bad_audience" };
    if (payload.iss !== `https://${team}`) return { ok: false, reason: "bad_issuer" };
    const seconds = now / 1000;
    if (typeof payload.exp !== "number" || payload.exp < seconds) return { ok: false, reason: "expired" };
    if (typeof payload.nbf === "number" && payload.nbf > seconds + 60) return { ok: false, reason: "not_yet_valid" };
    return { ok: true, email: payload.email ?? null };
  } catch (err) {
    return { ok: false, reason: `error: ${err instanceof Error ? err.message : String(err)}` };
  }
}
