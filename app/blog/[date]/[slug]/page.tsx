import { documentToReactComponents, type Options } from "@contentful/rich-text-react-renderer";
import { BLOCKS, INLINES, MARKS } from "@contentful/rich-text-types";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { draftMode } from "next/headers";
import { notFound } from "next/navigation";
import { DraftBar } from "../../../_components/DraftBar";
import { EditorHeader } from "../../../_components/EditorHeader";
import { PageAnalytics } from "../../../_components/PageAnalytics";
import { draftPostPath } from "../../../../lib/draft-preview";
import {
  getAllBlogPostSlugs,
  getBlogPostBySlug,
  getDraftBlogPostBySlug,
  getPostNavigation,
  normalizeRevistaSlug,
  publishDateToSegment,
  slugify,
} from "../../../../lib/contentful";
import { hintedSrc } from "../../../../lib/contentful-image-loader";
import { PostOnwardNav } from "../../_components/PostOnwardNav";
import { isNoindexedPost } from "../../../../lib/content/duplicate-posts";
import { formatPostDate } from "../../../../lib/dates";
import { socialImage } from "../../../../lib/social-image";
import {
  articleGraph,
  breadcrumbGraph,
  jsonLdProps,
} from "../../../../lib/structured-data";

// Unknown URLs 404 without calling Contentful; Draft Mode still renders them,
// which is how never-published posts are previewed (docs/adr/0001).
export const dynamicParams = false;

// Metadata and page share one fetch per request via React cache().
async function loadPost(slug: string) {
  const { isEnabled: isDraft } = await draftMode();
  const post = isDraft ? await getDraftBlogPostBySlug(slug) : await getBlogPostBySlug(slug);
  return { post, isDraft };
}

export async function generateStaticParams() {
  const slugs = await getAllBlogPostSlugs();
  return slugs.map(({ slug, publishDate }) => ({
    date: publishDateToSegment(publishDate),
    slug,
  }));
}

type Props = { params: Promise<{ date: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { date, slug } = await params;
  const { post } = await loadPost(slug);
  if (!post) return {};
  // Canonicalise to the post's own publishDate segment, so a request that
  // reached this post under a different date segment still points search
  // engines at the one true URL.
  const canonicalDate = post.publishDate
    ? publishDateToSegment(post.publishDate)
    : date;
  // Twitter tags do NOT inherit from openGraph — Next only emits `twitter:*`
  // from the `twitter` field, so without this block every article kept the
  // root layout's homepage banner as its card image.
  const card = socialImage(post.heroImage);
  return {
    title: post.title,
    description: post.description ?? undefined,
    alternates: { canonical: `/blog/${canonicalDate}/${slug}/` },
    // Near-duplicates of another post (data/duplicate-posts.json): stay live,
    // but out of the index. `follow` keeps passing link equity along.
    ...(isNoindexedPost(slug) ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: "article",
      title: post.title,
      description: post.description ?? undefined,
      images: card ? [card] : [],
    },
    ...(card
      ? {
          twitter: {
            card: "summary_large_image",
            title: post.title,
            description: post.description ?? undefined,
            images: [card.url],
          },
        }
      : {}),
  };
}

// Breadcrumb and taxonomy chips opt out of prefetching for the same reason the
// site chrome does — see SiteHeader. PostOnwardNav deliberately keeps its
// prefetch: it sits below the fold, so it costs nothing at load, and it is the
// genuine next-navigation candidate on an article page.
const PREFETCH = false;

// The hero slot. `HERO_ASPECT` must stay in step with the `aspect-[16/9]`
// class on the wrapper below — Tailwind only sees literal class names, so the
// ratio can't be interpolated from here. It drives the CDN-side crop: without
// it `object-cover` frames the image by downloading every row and discarding
// the ones outside the box.
const HERO_ASPECT = [16, 9] as const;

// The slot is `max-w-3xl` (768px) inside `px-4`, so it tops out at 736px —
// the old "768px" over-asked by a tier on retina desktops. Kept as a bare
// `100vw` below that breakpoint rather than the exact `calc(100vw - 32px)`:
// Next only prunes the srcset down to the device tiers when it can parse a
// plain `vw` out of `sizes`, and a `calc()` silently widened it from 5 URLs
// to 12.
const HERO_SIZES = "(min-width: 768px) 736px, 100vw";

interface HyperlinkNode {
  data: { uri: string };
}

function buildRichTextOptions(
  assetMap: Map<string, { url: string; title?: string | null }>,
): Options {
  return {
    renderMark: {
      [MARKS.BOLD]: (text) => <strong className="font-semibold">{text}</strong>,
      [MARKS.ITALIC]: (text) => <em>{text}</em>,
    },
    renderNode: {
      [BLOCKS.PARAGRAPH]: (_node, children) => (
        <p className="mb-4 leading-relaxed">{children}</p>
      ),
      [BLOCKS.HEADING_1]: (_node, children) => (
        <h2 className="font-heading mt-8 mb-3 text-2xl font-bold text-ink">{children}</h2>
      ),
      [BLOCKS.HEADING_2]: (_node, children) => (
        <h2 className="font-heading mt-8 mb-3 text-2xl font-bold text-ink">{children}</h2>
      ),
      [BLOCKS.HEADING_3]: (_node, children) => (
        <h3 className="font-heading mt-6 mb-2 text-xl font-bold text-ink">{children}</h3>
      ),
      [BLOCKS.HEADING_4]: (_node, children) => (
        <h4 className="font-heading mt-4 mb-2 text-lg font-semibold text-ink">{children}</h4>
      ),
      [BLOCKS.UL_LIST]: (_node, children) => (
        <ul className="mb-4 list-disc pl-6 space-y-1">{children}</ul>
      ),
      [BLOCKS.OL_LIST]: (_node, children) => (
        <ol className="mb-4 list-decimal pl-6 space-y-1">{children}</ol>
      ),
      [BLOCKS.LIST_ITEM]: (_node, children) => (
        <li className="leading-relaxed">{children}</li>
      ),
      [BLOCKS.QUOTE]: (_node, children) => (
        <blockquote className="my-6 border-l-4 border-brand pl-4 italic text-muted">
          {children}
        </blockquote>
      ),
      [BLOCKS.HR]: () => <hr className="my-8 border-hairline" />,
      [BLOCKS.EMBEDDED_ASSET]: (node) => {
        const id = node.data?.target?.sys?.id as string | undefined;
        const asset = id ? assetMap.get(id) : undefined;
        if (!asset?.url) return null;
        return (
          <figure className="my-6">
            <Image
              src={asset.url}
              alt={asset.title ?? ""}
              width={800}
              height={450}
              className="rounded-md w-full object-cover"
            />
          </figure>
        );
      },
      [BLOCKS.TABLE]: (_node, children) => (
        <div className="my-6 overflow-x-auto">
          <table className="w-full border-collapse text-sm">{children}</table>
        </div>
      ),
      [BLOCKS.TABLE_ROW]: (_node, children) => (
        <tr className="border-b border-hairline">{children}</tr>
      ),
      [BLOCKS.TABLE_HEADER_CELL]: (_node, children) => (
        <th className="px-3 py-2 text-left font-semibold bg-cream">{children}</th>
      ),
      [BLOCKS.TABLE_CELL]: (_node, children) => (
        <td className="px-3 py-2">{children}</td>
      ),
      [INLINES.HYPERLINK]: (node, children) => {
        const { uri } = (node as unknown as HyperlinkNode).data;

        // YouTube embed (emitted by the iframe→[video](url) turndown rule)
        if (uri.includes("youtube.com/embed/")) {
          return (
            <span className="relative my-6 block aspect-video">
              <iframe
                src={uri}
                className="absolute inset-0 w-full h-full rounded-md"
                allowFullScreen
                title="Video"
              />
            </span>
          );
        }

        // Internal link (absolute misionessim.org links rewritten to relative
        // paths by import-cms.ts rewriteInternalLinks)
        if (uri.startsWith("/") || uri.startsWith("./")) {
          return (
            <Link
              href={uri}
              className="text-brand underline hover:text-brand-dark transition-colors"
            >
              {children}
            </Link>
          );
        }

        return (
          <a
            href={uri}
            className="text-brand underline hover:text-brand-dark transition-colors"
            target="_blank"
            rel="noopener noreferrer"
          >
            {children}
          </a>
        );
      },
    },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const { post, isDraft } = await loadPost(slug);
  if (!post) notFound();

  // Navigation needs the whole catalogue (~12 calls); a draft view stays at one.
  const nav = isDraft ? null : await getPostNavigation(slug);

  const assetMap = new Map<string, { url: string; title?: string | null }>();
  for (const asset of post.body?.links?.assets?.block ?? []) {
    if (asset) assetMap.set(asset.sys.id, asset);
  }
  const richTextOptions = buildRichTextOptions(assetMap);

  // Only a draft can lack a publishDate (listings drop such posts).
  const displayDate = post.publishDate ? formatPostDate(post.publishDate) : "Sin fecha de publicación";

  const canonicalPath = isDraft
    ? draftPostPath({ slug: post.slug, publishDate: post.publishDate || null })
    : `/blog/${publishDateToSegment(post.publishDate)}/${post.slug}/`;
  const structuredData = jsonLdProps([
    articleGraph({
      path: canonicalPath,
      headline: post.title,
      description: post.description,
      image: post.heroImage,
      datePublished: post.publishDate,
      dateModified: post.sys?.publishedAt,
      categories: post.categories,
      tags: post.tags,
    }),
    // Mirrors the visible breadcrumb below, as Google expects.
    breadcrumbGraph(canonicalPath, [
      { name: "Inicio", path: "/" },
      { name: "Blog", path: "/blog/" },
      ...(post.revista
        ? [
            {
              name: post.revista.title,
              path: `/revistavamos/${normalizeRevistaSlug(post.revista.slug)}/`,
            },
          ]
        : []),
      { name: post.title },
    ]),
  ]);

  return (
    <main
      className="page-offset mx-auto max-w-3xl px-4 py-12"
      data-contentful-entry={post.sys?.id}
    >
      <EditorHeader entryId={post.sys?.id} />
      <PageAnalytics category={post.revista?.title} draft={isDraft} />
      <script type="application/ld+json" dangerouslySetInnerHTML={structuredData} />
      <nav className="mb-6 text-sm text-muted">
        <Link href="/" className="hover:text-ink transition-colors" prefetch={PREFETCH}>Inicio</Link>
        {" / "}
        <Link href="/blog/" className="hover:text-ink transition-colors" prefetch={PREFETCH}>Blog</Link>
        {post.revista && (
          <>
            {" / "}
            <Link
              href={`/revistavamos/${normalizeRevistaSlug(post.revista.slug)}/`}
              className="hover:text-ink transition-colors"
              prefetch={PREFETCH}
            >
              {post.revista.title}
            </Link>
          </>
        )}
      </nav>

      <header className="mb-8">
        {post.categories && post.categories.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {post.categories.map((cat) => (
              <Link
                key={cat}
                href={`/blog/category/${slugify(cat)}/`}
                className="text-xs font-semibold uppercase tracking-wide text-brand hover:text-brand-dark"
                prefetch={PREFETCH}
              >
                {cat}
              </Link>
            ))}
          </div>
        )}
        <h1 className="font-heading text-4xl font-bold leading-tight text-ink">{post.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted">
          <time dateTime={post.publishDate}>{displayDate}</time>
        </div>
      </header>

      {post.heroImage?.url && (
        <div className="mb-8 overflow-hidden rounded-lg relative aspect-[16/9]">
          <Image
            src={hintedSrc(post.heroImage.url, HERO_ASPECT, post.heroImage)}
            alt={post.heroImage.description || post.title}
            fill
            className="object-cover"
            // `priority` is deprecated in Next 16 and now only emits the
            // <link rel=preload> — it no longer carries a priority hint, which
            // is why Lighthouse's LCP-discovery audit was failing on this
            // image. `fetchPriority` propagates to both the preload and the
            // <img>, so the two props together restore the old behaviour.
            preload
            fetchPriority="high"
            sizes={HERO_SIZES}
          />
        </div>
      )}

      {post.body?.json && (
        <div className="prose-custom text-ink">
          {documentToReactComponents(post.body.json, richTextOptions)}
        </div>
      )}

      {post.tags && post.tags.length > 0 && (
        <div className="mt-10 pt-6 border-t border-hairline">
          <div className="flex flex-wrap gap-2">
            {post.tags.map((tag) => (
              <Link
                key={tag}
                href={`/blog/tag/${slugify(tag)}/`}
                className="rounded-full border border-hairline px-3 py-1 text-xs text-muted hover:border-brand hover:text-brand transition-colors"
                prefetch={PREFETCH}
              >
                #{tag}
              </Link>
            ))}
          </div>
        </div>
      )}

      {nav && <PostOnwardNav nav={nav} />}
      {isDraft && (
        <DraftBar
          entryId={post.sys?.id}
          path={canonicalPath}
          published={Boolean(post.sys?.publishedAt)}
        />
      )}
    </main>
  );
}
