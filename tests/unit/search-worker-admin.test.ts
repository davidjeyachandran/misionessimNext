// P7: click logging, retention, monthly export, CSV and the Access-protected
// /admin, with in-memory bindings (helpers/worker-bindings.ts).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { resetAccessCache } from "../../search-worker/src/access";
import { dayRange, monthRange, shiftMonth } from "../../search-worker/src/admin-queries";
import { parseClick } from "../../search-worker/src/click";
import { CRON_MONTHLY_EXPORT, CRON_RETENTION, runScheduled } from "../../search-worker/src/cron";
import { toCsv } from "../../search-worker/src/csv";
import type { Env } from "../../search-worker/src/env";
import worker from "../../search-worker/src/index";
import { handleAdmin } from "../../search-worker/src/admin";
import { fakeD1, fakeR2 } from "./helpers/worker-bindings";

const TEAM = "misionessim.cloudflareaccess.com";
const AUD = "aud-tag-123";
const SEARCH_ID = "11111111-2222-4333-8444-555555555555";
const NOV = Date.UTC(2026, 10, 15, 12); // 2026-11-15

function setup(vars: Partial<Env> = {}) {
  const d1 = fakeD1();
  const r2 = fakeR2();
  const env: Env = {
    AI: { run: async () => ({ data: [] }) },
    DB: d1,
    INDEX: r2,
    RL: { limit: async () => ({ success: true }) },
    SITES: "sim,historias",
    ALLOWED_ORIGINS: "https://misionessim.org",
    MIN_SCORE: "0.45",
    MAX_RESULTS: "10",
    DAILY_CAP: "1000",
    W_BM25: "0.5",
    W_SEM: "0.5",
    DUP_COS: "0.97",
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_AUD: AUD,
    ...vars,
  };
  const addSearch = (id: string, ts: number, query: string, results = 3, site = "sim", scope = "all") =>
    d1.db
      .prepare("INSERT INTO searches (id, ts, site, scope, query, result_count, top_tier, top_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .run(id, ts, site, scope, query, results, results ? 1 : null, results ? "https://misionessim.org/a/" : null);
  const addClick = (searchId: string, ts: number, url: string, rank: number) =>
    d1.db.prepare("INSERT INTO clicks (search_id, ts, url, rank) VALUES (?, ?, ?, ?)").run(searchId, ts, url, rank);
  const count = (table: string) => (d1.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  return { env, db: d1.db, r2, addSearch, addClick, count };
}

// ------------------------------------------------------------------ Access JWTs

const b64url = (bytes: Uint8Array | string) =>
  Buffer.from(typeof bytes === "string" ? bytes : bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function keyPair(kid: string) {
  const pair = (await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" },
    true,
    ["sign", "verify"],
  )) as CryptoKeyPair;
  const jwk = (await crypto.subtle.exportKey("jwk", pair.publicKey)) as JsonWebKey;
  return { pair, jwk: { ...jwk, kid } };
}

async function token(priv: CryptoKey, kid: string, claims: Record<string, unknown>) {
  const head = b64url(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
  const body = b64url(JSON.stringify(claims));
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", priv, new TextEncoder().encode(`${head}.${body}`)));
  return `${head}.${body}.${b64url(sig)}`;
}

let signer: Awaited<ReturnType<typeof keyPair>>;
let impostor: Awaited<ReturnType<typeof keyPair>>;
let certFetches = 0;
const certsFetch = (async (url: string) => {
  certFetches++;
  expect(url).toBe(`https://${TEAM}/cdn-cgi/access/certs`);
  return new Response(JSON.stringify({ keys: [signer.jwk] }), { headers: { "Content-Type": "application/json" } });
}) as unknown as typeof fetch;

const goodClaims = () => ({
  aud: [AUD],
  iss: `https://${TEAM}`,
  email: "david@example.org",
  exp: Math.floor(NOV / 1000) + 3600,
  iat: Math.floor(NOV / 1000),
});

async function admin(env: Env, path: string, jwt?: string) {
  const headers: Record<string, string> = jwt ? { "Cf-Access-Jwt-Assertion": jwt } : {};
  return handleAdmin(new Request(`https://search.misionessim.org${path}`, { headers }), env, { fetch: certsFetch, now: NOV });
}

beforeEach(async () => {
  resetAccessCache();
  certFetches = 0;
  signer ??= await keyPair("k1");
  impostor ??= await keyPair("k1"); // same kid, different key: a forgery
});
afterEach(() => resetAccessCache());

// ------------------------------------------------------------------ clicks

describe("click validation", () => {
  const ok = { searchId: SEARCH_ID, url: "https://historias.misionessim.org/simuk/x/", rank: 2 };
  it("accepts a well-formed click on an allowed host", () => {
    expect(parseClick(JSON.stringify(ok))).toEqual(ok);
  });
  it.each([
    ["not json", "nope"],
    ["bad id", JSON.stringify({ ...ok, searchId: "x" })],
    ["other host", JSON.stringify({ ...ok, url: "https://evil.example/x" })],
    ["http", JSON.stringify({ ...ok, url: "http://misionessim.org/x" })],
    ["rank 0", JSON.stringify({ ...ok, rank: 0 })],
    ["rank float", JSON.stringify({ ...ok, rank: 1.5 })],
    ["huge body", "x".repeat(5000)],
  ])("rejects %s", (_, raw) => {
    expect(parseClick(raw)).toBeNull();
  });
});

describe("POST /api/click", () => {
  async function postClick(env: Env, body: string) {
    const waits: Promise<unknown>[] = [];
    const res = await worker.fetch(
      new Request("https://search.misionessim.org/api/click", {
        method: "POST",
        headers: { "Content-Type": "text/plain", Origin: "https://misionessim.org" },
        body,
      }),
      env,
      { waitUntil: (p) => void waits.push(p) },
    );
    await Promise.all(waits);
    return res;
  }

  it("records a click on a logged search and answers 204", async () => {
    const t = setup();
    t.addSearch(SEARCH_ID, NOV, "fulani");
    const res = await postClick(t.env, JSON.stringify({ searchId: SEARCH_ID, url: "https://misionessim.org/blog/x/", rank: 1 }));
    expect(res.status).toBe(204);
    expect(t.db.prepare("SELECT search_id, url, rank FROM clicks").all()).toEqual([
      { search_id: SEARCH_ID, url: "https://misionessim.org/blog/x/", rank: 1 },
    ]);
  });

  it("drops clicks for unknown searches, other hosts and garbage, still answering 204", async () => {
    const t = setup();
    t.addSearch(SEARCH_ID, NOV, "fulani");
    for (const body of [
      JSON.stringify({ searchId: "99999999-2222-4333-8444-555555555555", url: "https://misionessim.org/x/", rank: 1 }),
      JSON.stringify({ searchId: SEARCH_ID, url: "https://evil.example/x/", rank: 1 }),
      "{",
    ]) {
      expect((await postClick(t.env, body)).status).toBe(204);
    }
    expect(t.count("clicks")).toBe(0);
  });

  it("writes nothing on the dev Worker (LOG_SEARCHES=false)", async () => {
    const t = setup({ LOG_SEARCHES: "false" });
    t.addSearch(SEARCH_ID, NOV, "fulani");
    await postClick(t.env, JSON.stringify({ searchId: SEARCH_ID, url: "https://misionessim.org/x/", rank: 1 }));
    expect(t.count("clicks")).toBe(0);
  });
});

// ------------------------------------------------------------------ crons and CSV

describe("scheduled jobs", () => {
  it("retention deletes rows older than 180 days, clicks first", async () => {
    const t = setup();
    const now = NOV;
    const old = now - 181 * 86_400_000;
    t.addSearch("old-search", old, "vieja");
    t.addClick("old-search", old, "https://misionessim.org/a/", 1);
    t.addSearch(SEARCH_ID, now - 10 * 86_400_000, "reciente");
    t.addClick(SEARCH_ID, now - 10 * 86_400_000, "https://misionessim.org/b/", 2);
    await runScheduled({ cron: CRON_RETENTION, scheduledTime: now }, t.env);
    expect(t.db.prepare("SELECT id FROM searches").all()).toEqual([{ id: SEARCH_ID }]);
    expect(t.count("clicks")).toBe(1);
  });

  it("the monthly job writes last month's CSV to R2", async () => {
    const t = setup();
    t.addSearch(SEARCH_ID, NOV, "fulani");
    t.addClick(SEARCH_ID, NOV + 5000, "https://misionessim.org/a/", 3);
    t.addClick(SEARCH_ID, NOV + 9000, "https://misionessim.org/b/", 1); // only the first click is exported
    t.addSearch("dec-search", Date.UTC(2026, 11, 1, 1), "diciembre"); // next month: excluded
    await runScheduled({ cron: CRON_MONTHLY_EXPORT, scheduledTime: Date.UTC(2026, 11, 1, 6) }, t.env);
    const csv = String(t.r2.store.get("exports/2026-11.csv"));
    const lines = csv.replace(/^﻿/, "").trim().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^fecha_utc,sitio_origen,filtro,busqueda/);
    expect(lines[1]).toContain("fulani");
    expect(lines[1]).toContain("https://misionessim.org/a/,3,");
    expect(csv).not.toContain("diciembre");
  });
});

describe("CSV", () => {
  const row = (query: string) => ({
    id: "i",
    ts: NOV,
    site: "sim",
    scope: "all",
    query,
    result_count: 0,
    top_tier: null,
    top_url: null,
    clicked_url: null,
    clicked_rank: null,
    clicked_ts: null,
  });

  it("quotes commas, quotes and newlines", () => {
    const line = toCsv([row('dijo "sí", y\nluego')]).split("\r\n")[1];
    expect(line).toContain('"dijo ""sí"", y\nluego"');
  });

  it("neutralises spreadsheet formulas in visitor input", () => {
    for (const q of ["=HYPERLINK(1)", "+1", "-1", "@SUM(1)"]) {
      expect(toCsv([row(q)]).split("\r\n")[1]).toContain(`'${q}`);
    }
  });

  it("starts with a UTF-8 BOM so Excel shows accents", () => {
    expect(toCsv([]).startsWith("﻿")).toBe(true);
  });
});

describe("date helpers", () => {
  it("builds UTC month and day ranges", () => {
    expect(monthRange("2026-11")).toEqual({ from: Date.UTC(2026, 10, 1), to: Date.UTC(2026, 11, 1) });
    expect(monthRange("2026-13")).toBeNull();
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(dayRange("2026-11-01", "2026-11-30")).toEqual({ from: Date.UTC(2026, 10, 1), to: Date.UTC(2026, 11, 1) });
    expect(dayRange("2026-11-30", "2026-11-01")).toBeNull();
    expect(dayRange("ayer", "hoy")).toBeNull();
  });
});

// ------------------------------------------------------------------ /admin and Access

describe("/admin behind Cloudflare Access", () => {
  it("is closed until Access is configured", async () => {
    const t = setup({ ACCESS_TEAM_DOMAIN: undefined, ACCESS_AUD: undefined });
    const res = await admin(t.env, "/admin", await token(signer.pair.privateKey, "k1", goodClaims()));
    expect(res.status).toBe(403);
    expect(await res.text()).toContain("no está configurado");
  });

  it("refuses requests without, or with an invalid, Access token", async () => {
    const t = setup();
    expect((await admin(t.env, "/admin")).status).toBe(403);
    expect((await admin(t.env, "/admin", "not.a.jwt")).status).toBe(403);
    const forged = await token(impostor.pair.privateKey, "k1", goodClaims());
    expect((await admin(t.env, "/admin", forged)).status).toBe(403);
    const wrongAud = await token(signer.pair.privateKey, "k1", { ...goodClaims(), aud: ["other"] });
    expect((await admin(t.env, "/admin", wrongAud)).status).toBe(403);
    const wrongIss = await token(signer.pair.privateKey, "k1", { ...goodClaims(), iss: "https://evil.cloudflareaccess.com" });
    expect((await admin(t.env, "/admin", wrongIss)).status).toBe(403);
    const expired = await token(signer.pair.privateKey, "k1", { ...goodClaims(), exp: Math.floor(NOV / 1000) - 10 });
    expect((await admin(t.env, "/admin", expired)).status).toBe(403);
  });

  it("is not reachable through the main router without a token either", async () => {
    const t = setup();
    const res = await worker.fetch(new Request("https://search.misionessim.org/admin"), t.env, { waitUntil: () => {} });
    expect(res.status).toBe(403);
  });

  it("renders the monthly report with visitor input escaped", async () => {
    const t = setup();
    t.addSearch(SEARCH_ID, NOV, "fulani", 5, "historias", "historias");
    t.addClick(SEARCH_ID, NOV, "https://historias.misionessim.org/simuk/x/", 1);
    t.addSearch("s2", NOV + 1, "Fulani", 5);
    t.addSearch("s3", NOV + 2, "<script>alert(1)</script>", 0);
    t.addSearch("s4", Date.UTC(2026, 9, 3), "octubre", 2); // previous month: not counted
    const jwt = await token(signer.pair.privateKey, "k1", goodClaims());
    const res = await admin(t.env, "/admin?month=2026-11", jwt);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const page = await res.text();
    expect(page).toContain("<b>3</b>búsquedas");
    expect(page).toContain("33 %"); // 1 of 3 searches had a click
    expect(page).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(page).not.toContain("<script>alert");
    expect(page).not.toContain("octubre");
    expect(page).toContain("historias.misionessim.org/simuk/x/");
    // Certificates are fetched once and cached.
    await admin(t.env, "/admin?month=2026-11", jwt);
    expect(certFetches).toBe(1);
  });

  it("serves a CSV for a date range and stored monthly exports", async () => {
    const t = setup();
    t.addSearch(SEARCH_ID, NOV, "fulani");
    const jwt = await token(signer.pair.privateKey, "k1", goodClaims());
    const res = await admin(t.env, "/admin/export.csv?from=2026-11-01&to=2026-11-30", jwt);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toMatch(/^text\/csv/);
    expect(res.headers.get("Content-Disposition")).toContain("busquedas-2026-11-01-a-2026-11-30.csv");
    expect(await res.text()).toContain("fulani");
    expect((await admin(t.env, "/admin/export.csv?from=x&to=y", jwt)).status).toBe(400);

    await runScheduled({ cron: CRON_MONTHLY_EXPORT, scheduledTime: Date.UTC(2026, 11, 1, 6) }, t.env);
    const stored = await admin(t.env, "/admin/exports/2026-11.csv", jwt);
    expect(stored.status).toBe(200);
    expect(await stored.text()).toContain("fulani");
    expect((await admin(t.env, "/admin/exports/2020-01.csv", jwt)).status).toBe(404);
    const page = await (await admin(t.env, "/admin?month=2026-11", jwt)).text();
    expect(page).toContain('href="/admin/exports/2026-11.csv"');
  });
});
