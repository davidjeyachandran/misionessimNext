import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type APIResponse } from "@playwright/test";

/**
 * Read-only smoke test for a deployed site: run after every deploy with
 * `yarn test:smoke` (see playwright.smoke.config.ts). It picks posts and
 * editions from the live listings rather than naming them, so it doesn't
 * break when content changes. It never submits a form.
 */

const KEY_PAGES = [
  "/",
  "/nosotros/",
  "/recursos/",
  "/revistavamos/",
  "/blog/",
  "/ora/",
  "/dar/",
  "/sirve-con-sim/",
  "/buscar/",
  "/declaracion-de-fe-de-sim/",
  "/privacidad/",
];

// The header menu's internal sections (Historias is a separate site).
const NAV = [
  { name: "Nosotros", path: "/nosotros/" },
  { name: "Recursos", path: "/recursos/" },
  { name: "Revista VAMOS", path: "/revistavamos/" },
  { name: "Blog", path: "/blog/" },
  { name: "Ora", path: "/ora/" },
];

// Vercel's cache states for a page served without rendering it again.
const CACHED = ["HIT", "STALE", "PRERENDER"];

const redirects: { source: string; destination: string; permanent?: boolean }[] = JSON.parse(
  readFileSync(path.join(__dirname, "../../vercel.json"), "utf8"),
).redirects;

test.describe("key pages", () => {
  for (const url of KEY_PAGES) {
    test(`${url} loads`, async ({ page }) => {
      const res = await page.goto(url);
      expect(res?.status()).toBe(200);
      await expect(page.locator("h1").first()).toBeVisible();
      await expect(page).toHaveTitle(/\S/);
    });
  }

  test("sitemap.xml and robots.txt are served", async ({ request }) => {
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).toContain("<urlset");
    const robots = await request.get("/robots.txt");
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain("Sitemap:");
  });

  test("an unknown URL shows the 404 page", async ({ page }) => {
    const res = await page.goto("/esta-pagina-no-existe-smoke/");
    expect(res?.status()).toBe(404);
    await expect(page.locator("h1").first()).toBeVisible();
  });
});

test("the header menu reaches every section", async ({ page }) => {
  await page.goto("/");
  const menu = page.getByRole("navigation", { name: "Menú principal" });
  for (const { name, path } of NAV) {
    await menu.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.locator("h1").first()).toBeVisible();
  }
});

test("blog: listing → post", async ({ page }) => {
  await page.goto("/blog/");
  const first = page.locator('main a[href^="/blog/20"]').first();
  const href = await first.getAttribute("href");
  await first.click();
  await expect(page).toHaveURL(new RegExp(`${href}$`));
  await expect(page.locator("main h1")).toBeVisible();
  await expect(page.locator("main time").first()).toBeVisible();
});

test("revista: listing → edition → article, and the PDF downloads", async ({ page, request }) => {
  await page.goto("/revistavamos/");
  const edition = page.locator('main a[href^="/revistavamos/"]:not([href$=".pdf"]):not([href*="/page/"])').first();
  await edition.click();
  await expect(page).toHaveURL(/\/revistavamos\/[^/]+\/$/);
  await expect(page.locator("main h1")).toBeVisible();

  const pdfHref = await page.locator("main a[href$='.pdf']").first().getAttribute("href");
  expect(pdfHref, "edition page links a PDF").toBeTruthy();
  const pdf = await request.get(pdfHref!);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  const body = await pdf.body();
  expect(body.subarray(0, 5).toString()).toBe("%PDF-");
  expect(body.length).toBeGreaterThan(100_000);
  expect(pdf.headers()["cache-control"]).toContain("max-age=86400");

  await page.locator('main a[href^="/blog/20"]').first().click();
  await expect(page.locator("main h1")).toBeVisible();
});

test.describe("redirects", () => {
  // One legacy post URL and one old WordPress upload, both from vercel.json.
  const samples = [
    redirects.find((r) => r.source.startsWith("/blog/")),
    redirects.find((r) => r.source.startsWith("/wp-content/") && r.destination.endsWith(".pdf")),
  ].filter((r): r is (typeof redirects)[number] => Boolean(r));

  for (const r of samples) {
    test(`${r.source} → ${r.destination}`, async ({ request }) => {
      const res = await request.get(r.source, { maxRedirects: 0 });
      expect(res.status()).toBe(r.permanent === false ? 307 : 308);
      expect(new URL(res.headers()["location"], "http://x").pathname).toBe(r.destination);
      const target = await request.head(r.destination);
      expect(target.status()).toBe(200);
    });
  }
});

test("a post is served from Vercel's cache, not rendered per request", async ({ request }, testInfo) => {
  const listing = await request.get("/blog/");
  const href = (await listing.text()).match(/href="(\/blog\/20\d\d-\d\d\/[^"]+\/)"/)?.[1];
  expect(href).toBeTruthy();
  await request.get(href!);
  const res: APIResponse = await request.get(href!);
  const cache = res.headers()["x-vercel-cache"];
  if (!cache) testInfo.skip(true, "not served by Vercel");
  expect(CACHED, `x-vercel-cache was ${cache}`).toContain(cache);
});

test("the draft endpoint rejects requests without the secret", async ({ request }) => {
  const res = await request.get("/api/draft/?secret=wrong&id=x");
  expect(res.status()).toBe(401);
});

test("?edit shows the editor header on a post and ?edit=off hides it", async ({ page }) => {
  await page.goto("/blog/");
  const href = await page.locator('main a[href^="/blog/20"]').first().getAttribute("href");
  const toolbar = page.getByRole("toolbar", { name: "Herramientas de edición" });

  await page.goto(`${href}?edit`);
  const entry = page.locator("[data-contentful-entry]");
  await expect(entry, "post page carries its Contentful entry id").toBeAttached();
  const entryId = await entry.getAttribute("data-contentful-entry");
  await expect(toolbar.getByRole("link", { name: /^Editar/ })).toHaveAttribute(
    "href",
    new RegExp(`^https://app\\.contentful\\.com/spaces/[^/]+/entries/${entryId}$`),
  );
  await expect(toolbar.getByRole("link", { name: /^Nuevo artículo/ })).toBeVisible();

  await page.goto(`${href}?edit=off`);
  await expect(toolbar).toHaveCount(0);
});
