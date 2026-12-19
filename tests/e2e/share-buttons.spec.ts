import { expect, test } from "@playwright/test";

// Articles and editions carry the WhatsApp share button, tagged so the visits
// a shared link brings are counted as shares (utm_medium=share) and the click
// sends GA a `share` event with the kind of page shared.
const cases = [
  {
    name: "article",
    path: "/blog/2024-03/el-caracter-determinara-mi-influencia/",
    label: "Compartir este artículo",
    contentType: "articulo",
  },
  {
    name: "edition",
    path: "/revistavamos/soy-influencer/",
    label: "Compartir esta edición",
    contentType: "revista",
  },
];

for (const c of cases) {
  test(`an ${c.name} offers a tagged WhatsApp share link`, async ({ page }) => {
    await page.goto(`http://localhost:3000${c.path}`);

    const share = page.getByRole("link", { name: c.label });
    await expect(share).toBeVisible();
    await expect(share).toHaveAttribute("data-track", "share");
    await expect(share).toHaveAttribute("data-track-content-type", c.contentType);
    await expect(share).toHaveAttribute("data-track-item-id", c.path);

    const href = (await share.getAttribute("href"))!;
    expect(href.startsWith("https://wa.me/?text=")).toBe(true);
    const text = decodeURIComponent(href.slice("https://wa.me/?text=".length));
    expect(text).toContain(`${c.path}?utm_source=whatsapp&utm_medium=share`);
  });
}
