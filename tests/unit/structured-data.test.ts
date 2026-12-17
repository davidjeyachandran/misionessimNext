import { describe, expect, it } from "vitest";
import { SITE_URL } from "../../lib/site";
import {
  articleGraph,
  breadcrumbGraph,
  jsonLdProps,
  siteGraph,
} from "../../lib/structured-data";

const CTF = "https://images.ctfassets.net/abc123/def/ghi/hero.jpg";

describe("jsonLdProps", () => {
  it("wraps the graph in a schema.org context", () => {
    const parsed = JSON.parse(jsonLdProps([{ "@type": "Thing" }]).__html);

    expect(parsed).toEqual({
      "@context": "https://schema.org",
      "@graph": [{ "@type": "Thing" }],
    });
  });

  it("escapes < so CMS text cannot close the script tag", () => {
    const { __html } = jsonLdProps([{ headline: "</script><script>alert(1)</script>" }]);

    expect(__html).not.toContain("<");
    // Still valid JSON that decodes back to the original text.
    expect(JSON.parse(__html)["@graph"][0].headline).toBe(
      "</script><script>alert(1)</script>",
    );
  });
});

describe("siteGraph", () => {
  it("emits an Organization and a WebSite that point at each other", () => {
    const [org, site] = siteGraph();

    expect(org["@type"]).toBe("Organization");
    expect(site["@type"]).toBe("WebSite");
    expect(site.publisher).toEqual({ "@id": org["@id"] });
    expect(org["@id"]).toBe(`${SITE_URL}/#organization`);
  });

  it("uses absolute URLs for the logo", () => {
    const [org] = siteGraph();
    const logo = org.logo as { url: string };

    expect(logo.url).toBe(`${SITE_URL}/home/SIM-Logotipo.png`);
  });

  it("does not advertise a SearchAction", () => {
    const [, site] = siteGraph();

    expect(site.potentialAction).toBeUndefined();
  });
});

describe("breadcrumbGraph", () => {
  it("numbers crumbs from 1 and makes their paths absolute", () => {
    const crumbs = breadcrumbGraph("/blog/2025-06/slug/", [
      { name: "Inicio", path: "/" },
      { name: "Blog", path: "blog/" },
      { name: "Título" },
    ]);

    expect(crumbs["@id"]).toBe(`${SITE_URL}/blog/2025-06/slug/#breadcrumb`);
    expect(crumbs.itemListElement).toEqual([
      { "@type": "ListItem", position: 1, name: "Inicio", item: `${SITE_URL}/` },
      { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_URL}/blog/` },
      { "@type": "ListItem", position: 3, name: "Título" },
    ]);
  });
});

describe("articleGraph", () => {
  it("emits only the required fields for a bare article", () => {
    const article = articleGraph({ path: "/blog/2025-06/slug/", headline: "Hola" });
    const url = `${SITE_URL}/blog/2025-06/slug/`;

    expect(article).toEqual({
      "@type": "Article",
      "@id": `${url}#article`,
      isPartOf: { "@id": `${SITE_URL}/#website` },
      mainEntityOfPage: url,
      url,
      headline: "Hola",
      author: { "@id": `${SITE_URL}/#organization` },
      publisher: { "@id": `${SITE_URL}/#organization` },
      inLanguage: "es",
    });
  });

  it("falls back to datePublished for dateModified", () => {
    const article = articleGraph({
      path: "/a/",
      headline: "A",
      datePublished: "2025-06-01T00:00:00Z",
    });

    expect(article.dateModified).toBe("2025-06-01T00:00:00Z");
  });

  it("keeps an explicit dateModified", () => {
    const article = articleGraph({
      path: "/a/",
      headline: "A",
      datePublished: "2025-06-01T00:00:00Z",
      dateModified: "2025-07-01T00:00:00Z",
    });

    expect(article.dateModified).toBe("2025-07-01T00:00:00Z");
  });

  it("uses the capped social rendition of the image", () => {
    const article = articleGraph({
      path: "/a/",
      headline: "A",
      image: { url: CTF, width: 3000, height: 1500 },
    });

    expect(article.image).toMatchObject({
      "@type": "ImageObject",
      width: 1200,
      height: 600,
    });
    expect(article.thumbnailUrl).toBe((article.image as { url: string }).url);
  });

  it("omits empty categories and tags, keeps non-empty ones", () => {
    expect(articleGraph({ path: "/a/", headline: "A", categories: [], tags: [] })).not.toHaveProperty(
      "articleSection",
    );

    const article = articleGraph({
      path: "/a/",
      headline: "A",
      categories: ["Oración"],
      tags: ["misiones"],
      inLanguage: "en",
    });

    expect(article.articleSection).toEqual(["Oración"]);
    expect(article.keywords).toEqual(["misiones"]);
    expect(article.inLanguage).toBe("en");
  });
});
