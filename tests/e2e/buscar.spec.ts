import { expect, test, type Page, type Request } from "@playwright/test";

/**
 * /buscar/ against a mocked search Worker (search-worker/): every request to
 * `/api/search` and `/api/click` is intercepted, so this runs offline and
 * never writes to the production search log.
 */
// E2E_BASE_URL lets this run against a dev server on another port.
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const PAGE = `${BASE}/buscar/`;

const result = (n: number, site: "sim" | "historias" = "sim") => ({
  url: site === "sim" ? `${BASE}/nosotros/?r=${n}` : `https://historias.misionessim.org/simuk/h${n}/`,
  title: `Resultado ${n}: Misión en Perú`,
  image: `${BASE}/home/banner-sim-home-2026-1200.webp`,
  site,
  date: "2025-03-01",
  passage: { text: "La iglesia en Perú creció mucho.", highlights: [[14, 18]], heading: n === 1 ? "Arequipa" : null },
  tier: 1,
  score: 0.8,
});

interface Mock {
  bodies: Array<{ q: string; site: string; scope: string }>;
  clicks: string[];
  status: number;
  results: ReturnType<typeof result>[];
}

async function mockWorker(page: Page): Promise<Mock> {
  const mock: Mock = { bodies: [], clicks: [], status: 200, results: [result(1), result(2, "historias")] };
  await page.route("**/api/search", async (route) => {
    mock.bodies.push(JSON.parse((route.request() as Request).postData() ?? "{}"));
    if (mock.status !== 200) {
      await route.fulfill({ status: mock.status, contentType: "application/json", body: '{"error":"daily_cap"}' });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ searchId: "s-123", results: mock.results }),
    });
  });
  await page.route("**/api/click", async (route) => {
    mock.clicks.push((route.request() as Request).postData() ?? "");
    await route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
  });
  return mock;
}

const results = (page: Page) => page.getByRole("list", { name: "Resultados de búsqueda" }).getByRole("listitem");

async function searchFor(page: Page, q: string) {
  await page.getByRole("searchbox", { name: "Buscar en el sitio" }).fill(q);
  await page.getByRole("button", { name: "Buscar", exact: true }).click();
}

test.describe("/buscar/", () => {
  test("submits, updates the URL and renders result cards", async ({ page }) => {
    const mock = await mockWorker(page);
    await page.goto(PAGE);
    await searchFor(page, "  misión   perú ");

    await expect(page).toHaveURL(/\/buscar\/\?q=misi%C3%B3n\+per%C3%BA$/);
    await expect(results(page)).toHaveCount(2);
    expect(mock.bodies[0]).toEqual({ q: "misión perú", site: "sim", scope: "all" });

    const first = results(page).first();
    await expect(first.getByRole("heading", { name: "Resultado 1: Misión en Perú" })).toBeVisible();
    await expect(first.locator("mark")).toHaveText("Perú");
    await expect(first.getByText("Arequipa")).toBeVisible();
    await expect(first.getByText("SIM", { exact: true })).toBeVisible();
    await expect(results(page).nth(1).getByText("Historias", { exact: true })).toBeVisible();
    await expect(page.getByText("2 resultados para «misión perú»")).toBeAttached();
  });

  test("does not search as you type", async ({ page }) => {
    const mock = await mockWorker(page);
    await page.goto(PAGE);
    await page.getByRole("searchbox", { name: "Buscar en el sitio" }).fill("fulani");
    await page.waitForTimeout(500);
    expect(mock.bodies).toHaveLength(0);
  });

  test("the site filter sends a scope, updates ?sitio= and re-runs the query", async ({ page }) => {
    const mock = await mockWorker(page);
    await page.goto(PAGE);
    await searchFor(page, "fulani");
    await expect(results(page)).toHaveCount(2);

    await page.locator("fieldset").getByText("Historias", { exact: true }).click();
    await expect(page).toHaveURL(/[?&]sitio=historias/);
    await expect.poll(() => mock.bodies.at(-1)?.scope).toBe("historias");
    await expect(page.getByRole("radio", { name: "Historias" })).toBeChecked();

    await page.locator("fieldset").getByText("Todos", { exact: true }).click();
    await expect(page).not.toHaveURL(/sitio=/);
    await expect.poll(() => mock.bodies.at(-1)?.scope).toBe("all");
  });

  test("a shared URL runs its search on load, filter included", async ({ page }) => {
    const mock = await mockWorker(page);
    await page.goto(`${PAGE}?q=fulani&sitio=sim`);
    await expect(results(page)).toHaveCount(2);
    expect(mock.bodies[0]).toEqual({ q: "fulani", site: "sim", scope: "sim" });
    await expect(page.getByRole("searchbox", { name: "Buscar en el sitio" })).toHaveValue("fulani");
    await expect(page.getByRole("radio", { name: "Misiones SIM" })).toBeChecked();
  });

  test("shows the empty state", async ({ page }) => {
    const mock = await mockWorker(page);
    mock.results = [];
    await page.goto(PAGE);
    await searchFor(page, "zzzz");
    await expect(page.getByText("No se encontraron resultados para «zzzz».")).toBeVisible();
  });

  test("shows the unavailable message on an error or the daily cap", async ({ page }) => {
    const mock = await mockWorker(page);
    mock.status = 503;
    await page.goto(PAGE);
    await searchFor(page, "fulani");
    await expect(
      page.getByText("La búsqueda no está disponible en este momento. Inténtalo más tarde."),
    ).toBeVisible();
  });

  test("logs the clicked result with a text/plain beacon", async ({ page }) => {
    await mockWorker(page);
    await page.goto(PAGE);
    await searchFor(page, "fulani");
    const beacon = page.waitForRequest("**/api/click");
    await page.getByRole("link", { name: "Resultado 1: Misión en Perú" }).click();
    const req = await beacon;
    expect(req.headers()["content-type"]).toMatch(/^text\/plain/);
    expect(JSON.parse(req.postData() ?? "{}")).toEqual({
      searchId: "s-123",
      url: `${BASE}/nosotros/?r=1`,
      rank: 1,
    });
    await expect(page).toHaveURL(/\/nosotros\/\?r=1$/);
  });

  test("ignores queries shorter than two characters", async ({ page }) => {
    const mock = await mockWorker(page);
    await page.goto(PAGE);
    await searchFor(page, "a");
    await page.waitForTimeout(300);
    expect(mock.bodies).toHaveLength(0);
    await expect(page).toHaveURL(/\/buscar\/$/);
  });
});
