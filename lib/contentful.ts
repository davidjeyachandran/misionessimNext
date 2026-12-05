import type { Document as RichTextDocument } from "@contentful/rich-text-types";
import { cache } from "react";
import { buildMemo } from "./build-memo";
import { buildBlogCatalogue } from "./content/blog-catalogue";
import {
  buildEditionIndex,
  pickFurtherReading,
} from "./content/edition-navigation";
import {
  buildRevistaCatalogue,
  normalizeRevistaSlug as normalizeStoredRevistaSlug,
} from "./content/revista-catalogue";
import { type ContentfulClient, createContentfulClient } from "./contentful/client";
import {
  fetchAllDraftRevistas,
  fetchAllEntries,
  fetchAllRevistas,
  fetchDraftEditionEntries,
  fetchPostBySlug,
} from "./contentful/queries";
import {
  DEFAULT_SNAPSHOT_DIR,
  readCatalogue,
  readPost,
  readRevistas,
  shouldUseSnapshot,
} from "./contentful/snapshot";
import { revistaPdfPath as buildRevistaPdfPath } from "./publishing/paths";
import { isReleased } from "./content/release-date";

// ---------------------------------------------------------------------------
// Where content comes from
//
// By default the site reads `content-snapshot/` (see lib/contentful/snapshot.ts)
// and makes no API calls at all: a build used to cost ~1,000 GraphQL calls
// against a hard monthly quota. `yarn sync:contentful` refreshes the snapshot.
// With no snapshot on disk it falls back to the live API, as before.
// CONTENTFUL_SOURCE=live|snapshot forces one or the other.

function useSnapshot(): boolean {
  return shouldUseSnapshot(DEFAULT_SNAPSHOT_DIR);
}

// Created on first use, so a snapshot build needs no Contentful credentials.
let liveClient: ContentfulClient | undefined;
function live(): ContentfulClient {
  return (liveClient ??= createContentfulClient({
    spaceId: process.env.CONTENTFUL_SPACE_ID ?? "",
    accessToken: process.env.CONTENTFUL_ACCESS_TOKEN ?? "",
  }));
}

// Draft preview only. Created on first use so builds and visitor requests
// never need the preview token.
let previewClient: ContentfulClient | undefined;

function previewClientFor(): ContentfulClient {
  return (previewClient ??= createContentfulClient({
    spaceId: process.env.CONTENTFUL_SPACE_ID ?? "",
    accessToken: process.env.CONTENTFUL_PREVIEW_ACCESS_TOKEN ?? "",
  }));
}

function previewGql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
  return previewClientFor().query<T>(query, variables);
}

// ---------------------------------------------------------------------------
// Types

export interface ContentfulImage {
  url: string;
  description?: string | null;
  width?: number | null;
  height?: number | null;
}

export interface BlogPostCard {
  slug: string;
  title: string;
  publishDate: string;
  description?: string | null;
  heroImage?: ContentfulImage | null;
  categories?: string[] | null;
  tags?: string[] | null;
  revistaSlug?: string | null;
}

export interface BlogPost extends BlogPostCard {
  /** CMS publish timestamp — the closest thing we have to a last-modified
   *  date, since the WordPress import did not carry one. Used for JSON-LD. */
  /** `publishedAt` is null for a never-published draft. */
  sys?: { id?: string; publishedAt?: string | null } | null;
  body?: {
    json: RichTextDocument;
    links?: {
      assets?: {
        block?: Array<{
          sys: { id: string };
          url: string;
          title?: string | null;
          description?: string | null;
          width?: number | null;
          height?: number | null;
        } | null>;
      };
    };
  } | null;
  revista?: {
    slug: string;
    title: string;
  } | null;
}

// ---------------------------------------------------------------------------
// De-duplication
//
// The Contentful space is shared with mi-movilicemos and holds ~911 blogPost
// entries: 335 imported from the misionessim.org WordPress site plus ~576
// from the VAMOS magazine PDF pipeline. 34 articles exist as duplicate rows
// (32 pairs + 2 triplicates = 36 surplus rows) because the two import
// pipelines generated different slug conventions for the same article
// (e.g. `abuelas-a-distancia` vs `abuelas-distancia`). We show all articles
// but collapse duplicates at the display layer — deleting rows is unsafe
// because the VAMOS entries are linked to `revista` issues that mi-movilicemos
// reads from the same space. Losing entries stay resolvable by direct URL
// (getBlogPostBySlug is unfiltered); they're just not surfaced in listings.

export interface RawEntry {
  sys?: { publishedAt?: string | null } | null;
  slug: string;
  title: string;
  publishDate: string | null;
  description?: string | null;
  categories?: string[] | null;
  tags?: string[] | null;
  author?: string | null;
  heroImage?: ContentfulImage | null;
  revista?: { sys: { id: string }; slug: string; title: string } | null;
}

// Every blogPost, read once and memoized for the whole build. This was
// `cache()`, which reset on every page render; see `buildMemo` for why that
// cost ~3,000 calls a build.
const getAllEntries = buildMemo(async (): Promise<RawEntry[]> =>
  useSnapshot()
    ? readCatalogue<RawEntry>(DEFAULT_SNAPSHOT_DIR)
    : fetchAllEntries(live()),
);

function toCard(e: RawEntry): BlogPostCard {
  return {
    slug: e.slug,
    title: e.title,
    publishDate: e.publishDate ?? "",
    description: e.description,
    heroImage: e.heroImage,
    categories: e.categories,
    tags: e.tags,
    revistaSlug: e.revista?.slug ?? null,
  };
}

// The de-duplicated, date-sorted catalogue used by every listing. Entries
// without a publishDate are dropped from listings (they can't form a valid
// /blog/[date]/[slug] URL); they remain reachable by direct slug.
const getCanonicalEntries = buildMemo(async (): Promise<RawEntry[]> => {
  const all = await getAllEntries();
  return buildBlogCatalogue(all);
});

// Posts whose publishDate has arrived — what every listing shows. Articles of
// an edition published ahead of its month keep their own pages (built from the
// full catalogue) but stay off the blog index, archives, sitemap and search
// until the first build on or after their date.
const getReleasedEntries = buildMemo(async (): Promise<RawEntry[]> => {
  const now = new Date();
  return (await getCanonicalEntries()).filter((e) => isReleased(e.publishDate ?? "", now));
});

// ---------------------------------------------------------------------------
// Listing queries (operate on the cached, de-duplicated catalogue)

export const getAllBlogPostSlugs = cache(
  async (): Promise<{ slug: string; publishDate: string }[]> => {
    const entries = await getCanonicalEntries();
    return entries.map((e) => ({ slug: e.slug, publishDate: e.publishDate ?? "" }));
  },
);

// The released subset of getAllBlogPostSlugs, for the sitemap and search.
// generateStaticParams keeps the full list so held-back posts still build.
export const getReleasedBlogPostSlugs = cache(
  async (): Promise<{ slug: string; publishDate: string }[]> => {
    const entries = await getReleasedEntries();
    return entries.map((e) => ({ slug: e.slug, publishDate: e.publishDate ?? "" }));
  },
);

// Cards for a hand-picked set of posts, in the order given. Used by editorial
// pages (e.g. /ora/) that feature specific articles: the copy stays in the CMS
// so titles, dates and excerpts can't drift from the blog.
export const getBlogPostCardsBySlugs = cache(
  async (slugs: string[]): Promise<BlogPostCard[]> => {
    const entries = await getCanonicalEntries();
    const bySlug = new Map(entries.map((e) => [e.slug, e]));
    return slugs
      .map((slug) => bySlug.get(slug))
      .filter((e): e is RawEntry => Boolean(e))
      .map(toCard);
  },
);

export const getBlogPosts = cache(
  async (limit = 12, skip = 0): Promise<{ total: number; items: BlogPostCard[] }> => {
    const entries = await getReleasedEntries();
    return {
      total: entries.length,
      items: entries.slice(skip, skip + limit).map(toCard),
    };
  },
);

// ---------------------------------------------------------------------------
// Taxonomy archives (category / tag)
//
// Author archives were dropped: the WP import only carries account names
// (admin/SIM Latinoamérica), not editorial bylines. Contentful stores the
// human-readable term names ("Contextualización", "misiones"). Archive URLs
// use a clean slug derived from the name (`/blog/category/contextualizacion/`),
// matched back by comparing slugify(storedName) to the URL segment. A term
// resolves to its display name from the first matching entry.

export function slugify(value: string): string {
  return (value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface TaxonomyTerm {
  name: string;
  slug: string;
  count: number;
  /** Publish date of the term's newest post — the archive's `<lastmod>`. */
  latest: string;
}

type TaxonomyKind = "categories" | "tags";

async function aggregateTerms(kind: TaxonomyKind): Promise<TaxonomyTerm[]> {
  const entries = await getReleasedEntries();
  const bySlug = new Map<string, TaxonomyTerm>();
  for (const e of entries) {
    for (const value of e[kind] ?? []) {
      if (!value) continue;
      const slug = slugify(value);
      if (!slug) continue;
      const existing = bySlug.get(slug);
      // The catalogue is date-descending, so the first entry to claim a term
      // is its newest post and fixes the term's `latest`.
      if (existing) existing.count++;
      else bySlug.set(slug, { name: value, slug, count: 1, latest: e.publishDate ?? "" });
    }
  }
  return [...bySlug.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );
}

export const getAllCategories = cache(() => aggregateTerms("categories"));
export const getAllTags = cache(() => aggregateTerms("tags"));

interface TermArchive {
  name: string;
  total: number;
  items: BlogPostCard[];
}

async function archiveBySlug(
  kind: TaxonomyKind,
  slug: string,
  limit: number,
  skip: number,
): Promise<TermArchive> {
  const entries = await getReleasedEntries();
  let name = "";
  const matching = entries.filter((e) => {
    const hit = (e[kind] ?? []).find((v) => slugify(v) === slug);
    if (hit && !name) name = hit;
    return Boolean(hit);
  });
  return {
    name,
    total: matching.length,
    items: matching.slice(skip, skip + limit).map(toCard),
  };
}

export const getBlogPostsByCategory = cache(
  (slug: string, limit = 12, skip = 0) => archiveBySlug("categories", slug, limit, skip),
);
export const getBlogPostsByTag = cache(
  (slug: string, limit = 12, skip = 0) => archiveBySlug("tags", slug, limit, skip),
);

// ---------------------------------------------------------------------------
// Single-post query (unfiltered — any slug, including a de-duplicated loser,
// still resolves so existing/shared URLs never 404).

export const getBlogPostBySlug = cache(async (slug: string): Promise<BlogPost | null> =>
  useSnapshot()
    ? readPost<BlogPost>(DEFAULT_SNAPSHOT_DIR, slug)
    : fetchPostBySlug(live(), slug),
);

// Draft preview: one Preview API call, and the only call a draft page makes.
export const getDraftBlogPostBySlug = cache((slug: string) =>
  fetchPostBySlug(previewClientFor(), slug, true),
);

export async function getDraftBlogPostEntry(
  id: string,
): Promise<{ slug: string; publishDate: string | null } | null> {
  const data = await previewGql<{
    blogPost: { slug: string | null; publishDate: string | null } | null;
  }>(
    `query ($id: String!) {
      blogPost(id: $id, preview: true) { slug publishDate }
    }`,
    { id },
  );
  const entry = data.blogPost;
  return entry?.slug ? { slug: entry.slug, publishDate: entry.publishDate } : null;
}

// Derive the URL date segment (YYYY-MM) from a publishDate ISO string.
export function publishDateToSegment(publishDate: string): string {
  return publishDate.slice(0, 7); // "2024-01-15T..." → "2024-01"
}

// ---------------------------------------------------------------------------
// Revista VAMOS — magazine editions, served at /revistavamos/. The entries
// come from the earlier VAMOS PDF pipeline (110 published; the last ~5 print
// editions are still to be imported). Each edition links its articles via
// blogPostsCollection and carries the full PDF as a plain asset link (no
// embedder, per the migration decision).

export interface RevistaCard {
  /** Contentful entry id — the only truly unique key (see normalizeRevistaSlug). */
  id: string;
  /** URL-safe slug used for /revistavamos/<slug>/ routes. */
  slug: string;
  title: string;
  fecha: string;
  coverImage?: ContentfulImage | null;
  pdfUrl?: string | null;
  /** Intro paragraph shown below the title (RichText). Empty for most editions. */
  body?: RichTextDocument | null;
}

export interface Revista extends RevistaCard {
  posts: BlogPostCard[];
}

// The original VAMOS import stored most revista slugs with a leading "/"
// ("/la-oracion", "/africa" — ~104 of 110 entries), and two distinct
// editions ("La Oración" 2010 + 2014) share the IDENTICAL stored slug.
// The data is shared with mi-movilicemos, so it stays untouched; URLs are
// normalized here instead, and slug collisions are disambiguated with the
// edition year (newest keeps the base slug — matching the legacy site,
// where only the newer edition was reachable).
export function normalizeRevistaSlug(storedSlug: string): string {
  return normalizeStoredRevistaSlug(storedSlug);
}

export interface RawRevista {
  /** `publishedAt` is only fetched for draft preview; null when never published. */
  sys: { id: string; publishedAt?: string | null };
  slug: string;
  title: string;
  fecha: string;
  coverImage?: ContentfulImage | null;
  revistaPdf?: { url: string } | null;
  body?: { json: RichTextDocument } | null;
}

// The magazine PDF is served from our own domain rather than the raw
// Contentful CDN URL: `/revistavamos/<slug>/<file>.pdf`. A generated rewrite
// block in vercel.json proxies each of those to its ctfassets URL — see
// scripts/build-revista-pdf-rewrites.ts, which MUST derive the same filename
// (the asset URL's last segment, already ASCII-escaped by Contentful) and the
// same slug, or the pretty URL 404s. `trailingSlash: true` does not apply
// here: Vercel exempts paths ending in a file extension.
export function revistaPdfPath(
  urlSlug: string,
  assetUrl: string | null | undefined,
): string | null {
  return buildRevistaPdfPath(urlSlug, assetUrl);
}

function toRevistaCard(r: RawRevista, urlSlug: string): RevistaCard {
  return {
    id: r.sys.id,
    slug: urlSlug,
    title: (r.title ?? "").trim(),
    fecha: r.fecha,
    coverImage: r.coverImage,
    pdfUrl: revistaPdfPath(urlSlug, r.revistaPdf?.url),
    body: r.body?.json ?? null,
  };
}

// All editions, newest first, with unique URL slugs assigned.
export const getAllRevistas = buildMemo(async (): Promise<RevistaCard[]> => {
  const all = useSnapshot()
    ? readRevistas<RawRevista>(DEFAULT_SNAPSHOT_DIR)
    : await fetchAllRevistas(live());

  return buildRevistaCatalogue(all.map((entry) => ({ ...entry, id: entry.sys.id }))).map(
    ({ entry, slug }) => toRevistaCard(entry, slug),
  );
});

// Editions whose Fecha has arrived — what every listing shows (/revistavamos/,
// sitemap, search, prev/next). An edition published ahead of its month is
// still in getAllRevistas, so its own page builds and is reachable by direct
// URL. Filtering after the catalogue is built keeps every slug unchanged when
// the edition is released.
export async function getReleasedRevistas(): Promise<RevistaCard[]> {
  const now = new Date();
  return (await getAllRevistas()).filter((r) => isReleased(r.fecha, now));
}

export interface RevistaNeighbours {
  /** The edition published before this one (older). */
  previous: RevistaCard | null;
  /** The edition published after this one (newer). */
  next: RevistaCard | null;
}

// The editions either side of this one in the catalogue's own order (newest
// first), so stepping through matches the /revistavamos/ listing exactly.
// An upcoming edition never appears as a neighbour, but its own page still
// steps back to the released editions before it.
export async function getRevistaNeighbours(slug: string): Promise<RevistaNeighbours> {
  const all = await getAllRevistas();
  const now = new Date();
  const listed = (r: RevistaCard) => r.slug === slug || isReleased(r.fecha, now);
  const visible = all.filter(listed);
  const i = visible.findIndex((r) => r.slug === slug);
  if (i === -1) return { previous: null, next: null };
  return { previous: visible[i + 1] ?? null, next: visible[i - 1] ?? null };
}

// ---------------------------------------------------------------------------
// Onward navigation
//
// One reading sequence per edition, derived once per build from the same
// catalogue every listing already uses. The revista link travels with each
// row, so this costs no extra API calls — and because the article page and the
// edition page read the identical sequence, "artículo 4 de 24" can never
// disagree with the list it points at.

const getEditionIndex = buildMemo(async () =>
  buildEditionIndex(await getCanonicalEntries()),
);

export interface PostNavigation {
  /** The edition this article belongs to, and where it sits inside it. */
  edition: (RevistaCard & { position: number; total: number }) | null;
  /** The article before this one — earlier in the edition, or older on the blog. */
  previous: BlogPostCard | null;
  next: BlogPostCard | null;
  /** Further reading from the same edition; empty when there is no edition. */
  more: BlogPostCard[];
}

const NO_NAVIGATION: PostNavigation = {
  edition: null,
  previous: null,
  next: null,
  more: [],
};

export const getPostNavigation = cache(
  async (slug: string, moreCount = 3): Promise<PostNavigation> => {
    const { sequences, placements } = await getEditionIndex();
    const placement = placements.get(slug);
    const edition = placement
      ? (await getAllRevistas()).find((r) => r.id === placement.revistaId)
      : undefined;

    if (placement && edition) {
      const sequence = sequences.get(placement.revistaId) ?? [];
      const { index } = placement;
      return {
        edition: { ...edition, position: index + 1, total: sequence.length },
        previous: index > 0 ? toCard(sequence[index - 1]) : null,
        next: index < sequence.length - 1 ? toCard(sequence[index + 1]) : null,
        more: pickFurtherReading(sequence, index, moreCount).map(toCard),
      };
    }

    // No edition (or an edition that is no longer published): the blog itself
    // is the sequence. It runs newest first, so the previous article is the
    // older neighbour.
    // Released posts only, so no neighbour link gives away a held-back post;
    // a held-back post itself still finds its place among them.
    const now = new Date();
    const entries = (await getCanonicalEntries()).filter(
      (e) => e.slug === slug || isReleased(e.publishDate ?? "", now),
    );
    const at = entries.findIndex((e) => e.slug === slug);
    if (at === -1) return NO_NAVIGATION;
    return {
      edition: null,
      previous: at < entries.length - 1 ? toCard(entries[at + 1]) : null,
      next: at > 0 ? toCard(entries[at - 1]) : null,
      more: [],
    };
  },
);

export const getRevistaBySlug = cache(async (slug: string): Promise<Revista | null> => {
  // Resolve the URL slug through the (cached) catalogue — stored slugs are
  // neither URL-safe nor unique, so the entry id is the real lookup key.
  const card = (await getAllRevistas()).find((r) => r.slug === slug);
  if (!card) return null;

  // The articles come from the shared reading sequence rather than the
  // edition's own `blogPostsCollection`. That link order carried no editorial
  // meaning (it is the order the VAMOS import created the links in), it capped
  // at 50 articles, and reading it cost one GraphQL call per edition.
  const { sequences } = await getEditionIndex();
  return { ...card, posts: (sequences.get(card.id) ?? []).map(toCard) };
});

// ---------------------------------------------------------------------------
// Draft preview of a Revista edition (docs/plan-draft-preview.md)

export interface DraftRevista extends Revista {
  /** False for an edition that has never been published. */
  published: boolean;
}

// URL slugs are assigned across the whole catalogue (see
// buildRevistaCatalogue), so a draft edition's slug needs every edition,
// drafts included: ~2 Preview API calls, shared by one request via cache().
const getDraftRevistaCatalogue = cache(async () => {
  const all = await fetchAllDraftRevistas(previewClientFor());
  // A draft may not have its Fecha yet; it sorts as the oldest.
  const entries = all.map((entry) => ({ ...entry, id: entry.sys.id, fecha: entry.fecha ?? "" }));
  return buildRevistaCatalogue(entries).map(({ entry, slug }) => ({
    ...toRevistaCard(entry, slug),
    // The first-party /revistavamos/<slug>/<file>.pdf path only exists once a
    // build has generated its rewrite, so a draft links the asset directly.
    pdfUrl: draftPdfUrl(entry.revistaPdf?.url),
    published: Boolean(entry.sys.publishedAt),
  }));
});

function draftPdfUrl(assetUrl: string | null | undefined): string | null {
  if (!assetUrl) return null;
  return assetUrl.startsWith("//") ? `https:${assetUrl}` : assetUrl;
}

// For the /api/draft/ redirect: the edition's URL slug, from its entry id.
export async function getDraftRevistaEntry(id: string): Promise<{ slug: string } | null> {
  const card = (await getDraftRevistaCatalogue()).find((r) => r.id === id);
  return card ? { slug: card.slug } : null;
}

// The edition with its articles, drafts included: the catalogue plus one call.
// Articles without a publishDate are left out, as on the live page: they have
// no /blog/<YYYY-MM>/<slug>/ URL to link to.
export const getDraftRevistaBySlug = cache(async (slug: string): Promise<DraftRevista | null> => {
  const card = (await getDraftRevistaCatalogue()).find((r) => r.slug === slug);
  if (!card) return null;
  const entries = await fetchDraftEditionEntries(previewClientFor(), card.id);
  const { sequences } = buildEditionIndex(entries);
  return { ...card, posts: (sequences.get(card.id) ?? []).map(toCard) };
});
