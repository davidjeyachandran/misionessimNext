import { expect, test } from "@playwright/test";

// `?edit` shows the editor header on pages backed by Contentful, remembered
// per browser until `?edit=off` (docs/adr/0002).
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const TOOLBAR = { name: "Herramientas de edición" };
const EDIT = { name: /^Editar/ };
const NEW_POST = { name: /^Nuevo artículo/ };
const NEW_REVISTA = { name: /^Nueva revista/ };

test("the editor header is hidden from visitors", async ({ page }) => {
  await page.goto(`${BASE}/blog/`);
  await page.locator('main a[href^="/blog/20"]').first().click();
  await expect(page.locator("[data-contentful-entry]")).toBeAttached();
  await expect(page.getByRole("toolbar", TOOLBAR)).toHaveCount(0);
});

test("?edit shows the editor header and is remembered", async ({ page }) => {
  // ?edit on a non-editable page still turns edit mode on.
  await page.goto(`${BASE}/?edit`);
  await expect(page.getByRole("toolbar", TOOLBAR)).toHaveCount(0);

  // A listing has no single entry to edit, but can create.
  await page.goto(`${BASE}/blog/`);
  const toolbar = page.getByRole("toolbar", TOOLBAR);
  await expect(toolbar.getByRole("link", NEW_POST)).toHaveAttribute("href", /entries\?contentTypeId=blogPost$/);
  await expect(toolbar.getByRole("link", NEW_REVISTA)).toHaveAttribute("href", /entries\?contentTypeId=revista$/);
  await expect(toolbar.getByRole("link", EDIT)).toHaveCount(0);

  await page.locator('main a[href^="/blog/20"]').first().click();
  const entryId = await page.locator("[data-contentful-entry]").getAttribute("data-contentful-entry");
  await expect(toolbar.getByRole("link", EDIT)).toHaveAttribute(
    "href",
    new RegExp(`^https://app\\.contentful\\.com/spaces/[^/]+/entries/${entryId}$`),
  );

  await page.goto(`${BASE}/revistavamos/?edit=off`);
  await expect(page.getByRole("toolbar", TOOLBAR)).toHaveCount(0);
  await page.locator('main a[href^="/revistavamos/"]').first().click();
  await expect(page.locator("[data-contentful-entry]")).toBeAttached();
  await expect(page.getByRole("toolbar", TOOLBAR)).toHaveCount(0);
});
