// The misionessim.org pages that go into the search index.
//
// Rule: index exactly the blog posts and revista editions the sitemap lists.
// The sitemap already drops duplicate, redirected and noindexed posts (see
// app/sitemap.ts and lib/content/duplicate-posts.ts), so this gives
// "canonical only" for free. Reads go through lib/contentful.ts, the same
// readers the site renders from: the committed snapshot, no API calls.

import {
  getReleasedBlogPostSlugs,
  getReleasedRevistas,
  getBlogPostBySlug,
  publishDateToSegment,
  type ContentfulImage,
} from "../../lib/contentful";
import { isExcludedFromSitemap } from "../../lib/content/duplicate-posts";
import contentfulImageLoader, { hintedSrc } from "../../lib/contentful-image-loader";
import { fechaToEdicion } from "../../lib/dates";
import { SITE_URL } from "../../lib/site";
import { detectSpanish } from "../../search-worker/shared/language";
import type { SourceDoc } from "./publish-index";
import { excerpt, richTextToSections, type RichNode } from "./richtext-to-sections";

/** Site-wide default social image (app/layout.tsx), used when a page has none. */
export const DEFAULT_IMAGE = `${SITE_URL}/home/banner-sim-home-2026-1200.webp`;

const THUMB_WIDTH = 400;

/**
 * Absolute 400px 16:9 WebP thumbnail via the site's own /cdn/img/ proxy, so a
 * result card on either site hits Vercel's edge cache rather than adding
 * Contentful bandwidth. Same URL builder as next/image on the site.
 */
export function thumbnail(image: ContentfulImage | null | undefined): string {
  if (!image?.url) return DEFAULT_IMAGE;
  const src = contentfulImageLoader({
    src: hintedSrc(image.url, [16, 9], image),
    width: THUMB_WIDTH,
  });
  return src.startsWith("/") ? `${SITE_URL}${src}` : src;
}

const absolute = (path: string) => `${SITE_URL}${path.endsWith("/") ? path : `${path}/`}`;

export interface CollectResult {
  docs: SourceDoc[];
  /** Pages left out because they don't read as Spanish. */
  skipped: Array<{ url: string; lang: string }>;
}

export async function collectSimDocs(options: { limit?: number } = {}): Promise<CollectResult> {
  const docs: SourceDoc[] = [];
  const skipped: CollectResult["skipped"] = [];

  const add = (doc: SourceDoc) => {
    const body = doc.sections.flatMap((s) => s.paragraphs).join(" ");
    const lang = detectSpanish(`${doc.doc.title} ${doc.doc.description} ${body}`);
    if (lang.ok) docs.push(doc);
    else skipped.push({ url: doc.doc.url, lang: lang.lang });
  };

  const posts = (await getReleasedBlogPostSlugs()).filter((p) => !isExcludedFromSitemap(p.slug));
  for (const { slug } of posts.slice(0, options.limit ?? posts.length)) {
    const post = await getBlogPostBySlug(slug);
    if (!post?.publishDate) continue;
    const sections = richTextToSections(post.body?.json as RichNode | undefined);
    const url = absolute(`/blog/${publishDateToSegment(post.publishDate)}/${post.slug}`);
    add({
      key: `blog/${post.slug}`,
      doc: {
        url,
        canonical: url,
        title: post.title,
        description: post.description?.trim() || excerpt(sections),
        image: thumbnail(post.heroImage),
        date: post.publishDate.slice(0, 10),
        site: "sim",
      },
      sections,
    });
  }

  // Editions are indexed by their own text only (title + intro), never the
  // article list: a search should land on the article, not on the edition
  // that lists it.
  const revistas = await getReleasedRevistas();
  for (const r of revistas.slice(0, options.limit ?? revistas.length)) {
    const sections = richTextToSections(r.body as RichNode | null | undefined);
    const url = absolute(`/revistavamos/${r.slug}`);
    add({
      key: `revista/${r.slug}`,
      doc: {
        url,
        canonical: url,
        title: r.title,
        description: excerpt(sections) || `Revista VAMOS, edición de ${fechaToEdicion(r.fecha)}.`,
        image: thumbnail(r.coverImage),
        date: (r.fecha ?? "").slice(0, 10),
        site: "sim",
      },
      sections,
    });
  }

  return { docs, skipped };
}
