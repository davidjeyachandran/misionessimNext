import { expect, test } from "@playwright/test";

// 50 of the 119 editions carry an empty `description` on their cover asset,
// so the cover link used to fall back to alt="" and announce as nothing.
// This edition is one of them — picked deliberately, so the test fails again
// if the link ever goes back to borrowing its name from the image.
const EDITION_WITH_BLANK_COVER_DESCRIPTION = "/revistavamos/el-clamor-macedonio/";

// The cover link names what it does, not the artwork. This edition now has
// its articles online, so the cover jumps to them; an edition without
// articles opens the PDF instead and is named "Descargar PDF: …".
test("the cover link names where it goes, not the artwork", async ({ page }) => {
  await page.goto(`http://localhost:3000${EDITION_WITH_BLANK_COVER_DESCRIPTION}`);

  const title = (await page.getByRole("heading", { level: 1 }).innerText()).trim();
  const coverLink = page.locator("main header a").filter({ has: page.locator("img") });

  await expect(coverLink).toHaveAccessibleName(`Ir a los artículos: ${title}`);
  await expect(coverLink).toHaveAttribute("href", "#articulos");
});

test("the cover image always has alt text", async ({ page }) => {
  await page.goto(`http://localhost:3000${EDITION_WITH_BLANK_COVER_DESCRIPTION}`);

  const cover = page.locator("main header img").first();
  const alt = await cover.getAttribute("alt");
  expect(alt?.trim()).toBeTruthy();
});
