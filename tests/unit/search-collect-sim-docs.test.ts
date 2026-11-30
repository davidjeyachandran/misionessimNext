// Runs against the committed content-snapshot/, the same data builds use.
import { beforeAll, describe, expect, it } from "vitest";
import { getReleasedRevistas, getRevistaBySlug } from "../../lib/contentful";
import { duplicatePosts } from "../../lib/content/duplicate-posts";
import { DEFAULT_IMAGE, collectSimDocs, thumbnail } from "../../scripts/search/collect-sim-docs";
import type { SourceDoc } from "../../scripts/search/publish-index";

let docs: SourceDoc[];
beforeAll(async () => {
  docs = (await collectSimDocs()).docs;
}, 60_000);

describe("collectSimDocs", () => {
  it("collects blog posts and every edition, with unique keys", () => {
    const keys = docs.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.filter((k) => k.startsWith("blog/")).length).toBeGreaterThan(1000);
    expect(keys.filter((k) => k.startsWith("revista/")).length).toBeGreaterThan(100);
  });

  it("uses absolute misionessim URLs with a trailing slash", () => {
    for (const { doc } of docs) {
      expect(doc.url).toMatch(/^https:\/\/misionessim\.org\/(blog\/\d{4}-\d{2}|revistavamos)\/[^/]+\/$/);
      expect(doc.canonical).toBe(doc.url);
      expect(doc.site).toBe("sim");
      expect(doc.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(doc.title.trim()).not.toBe("");
      expect(doc.description.trim()).not.toBe("");
    }
  });

  it("never indexes posts or editions dated after today", () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const { doc } of docs) expect(doc.date <= today).toBe(true);
  });

  it("leaves out noindexed and redirected duplicates, like the sitemap", () => {
    const slugs = new Set(docs.map((d) => d.key));
    for (const e of [...duplicatePosts.noindex, ...duplicatePosts.redirects]) {
      expect(slugs.has(`blog/${e.slug}`)).toBe(false);
    }
  });

  it("indexes an edition by its own text, not its article list", async () => {
    const withPosts = (await getReleasedRevistas())[0];
    const full = await getRevistaBySlug(withPosts.slug);
    const doc = docs.find((d) => d.key === `revista/${withPosts.slug}`)!;
    const text = doc.sections.flatMap((s) => s.paragraphs).join(" ");
    for (const post of full!.posts.slice(0, 5)) expect(text).not.toContain(post.title);
  });

  it("gives every page an absolute thumbnail", () => {
    for (const { doc } of docs) expect(doc.image).toMatch(/^https:\/\/misionessim\.org\//);
  });
});

describe("thumbnail", () => {
  it("routes Contentful images through the /cdn/img/ proxy at 400px 16:9", () => {
    const url = thumbnail({ url: "https://images.ctfassets.net/sp/a/b/foto.jpg", width: 1600, height: 900 });
    expect(url).toMatch(/^https:\/\/misionessim\.org\/cdn\/img\/sp\/a\/b\/foto\.jpg\?/);
    const params = new URL(url).searchParams;
    expect(params.get("w")).toBe("400");
    expect(params.get("h")).toBe("225");
    expect(params.get("fm")).toBe("webp");
  });

  it("falls back to the site default image", () => {
    expect(thumbnail(null)).toBe(DEFAULT_IMAGE);
  });
});
