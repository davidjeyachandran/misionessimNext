// Runs against the committed content-snapshot/, the same data builds use.
import { describe, expect, it } from "vitest";
import {
  getAllBlogPostSlugs,
  getAllCategories,
  getBlogPosts,
  getReleasedBlogPostSlugs,
} from "../../lib/contentful";

const now = () => Date.now();
const released = (date: string) => !date || Date.parse(date) <= now();

describe("held-back (future-dated) posts", () => {
  it("are left off the blog index", async () => {
    const { total, items } = await getBlogPosts(10_000, 0);
    expect(items.every((p) => released(p.publishDate ?? ""))).toBe(true);
    expect(total).toBe((await getReleasedBlogPostSlugs()).length);
  });

  it("still build their own pages", async () => {
    const all = await getAllBlogPostSlugs();
    const listed = await getReleasedBlogPostSlugs();
    expect(all.length).toBe(
      listed.length + all.filter((p) => !released(p.publishDate)).length,
    );
  });

  it("are not counted in category totals", async () => {
    const counted = (await getAllCategories()).reduce((n, c) => n + c.count, 0);
    const { items } = await getBlogPosts(10_000, 0);
    const possible = items.reduce((n, p) => n + (p.categories?.length ?? 0), 0);
    expect(counted).toBeLessThanOrEqual(possible);
  });
});
