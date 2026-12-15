import { documentToReactComponents } from "@contentful/rich-text-react-renderer";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buildRichTextOptions, type InternalLink } from "../../../../../_components/blog-rich-text";
import { PageAnalytics } from "../../../../../_components/PageAnalytics";
import { normalizeRevistaSlug, publishDateToSegment } from "../../../../../../lib/contentful";
import { hintedSrc } from "../../../../../../lib/contentful-image-loader";
import { EN, formatPostDateEn } from "../../../../../../lib/i18n";
import { socialImage } from "../../../../../../lib/social-image";
import { SITE_URL } from "../../../../../../lib/site";
import { articleGraph, breadcrumbGraph, jsonLdProps } from "../../../../../../lib/structured-data";
import {
  englishPostPath,
  getEnglishPost,
  getEnglishPostSlugs,
  getEnglishPosts,
  hasEnglishPost,
} from "../../../../../../lib/translation/en-posts";
import { EnPostCard } from "../../_components/EnPostCard";

// Only posts with a translation build; anything else 404s (docs/adr/0001).
export const dynamicParams = false;

export async function generateStaticParams() {
  return (await getEnglishPostSlugs()).map(({ slug, publishDate }) => ({
    date: publishDateToSegment(publishDate),
    slug,
  }));
}

type Props = { params: Promise<{ date: string; slug: string }> };

const spanishPath = (p: { slug: string; publishDate: string }) =>
  `/blog/${publishDateToSegment(p.publishDate)}/${p.slug}/`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = await getEnglishPost(slug);
  if (!post) return {};
  const card = socialImage(post.heroImage);
  const es = spanishPath(post);
  const en = englishPostPath(post);
  return {
    title: post.title,
    description: post.description ?? undefined,
    // Each version names the other; Spanish stays the default for everyone else.
    alternates: { canonical: en, languages: { es, en, "x-default": es } },
    openGraph: {
      type: "article",
      locale: "en_GB",
      alternateLocale: ["es_419"],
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

// Same hero sizing as the Spanish post page.
const HERO_ASPECT = [16, 9] as const;
const HERO_SIZES = "(min-width: 768px) 736px, 100vw";

/** Links to other blog posts go to their English version when there is one. */
function englishLink(uri: string): InternalLink {
  const m = uri.match(/^\/blog\/(\d{4}-\d{2})\/([^/?#]+)\/?/);
  if (m && hasEnglishPost(m[2])) return { href: `/en/blog/${m[1]}/${m[2]}/` };
  return { href: uri, hrefLang: "es" };
}

export default async function EnglishBlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = await getEnglishPost(slug);
  if (!post) notFound();

  // Alt text: the translated description, falling back to the asset title.
  const assetMap = new Map<string, { url: string; title?: string | null }>();
  for (const asset of post.body?.links?.assets?.block ?? []) {
    if (asset) assetMap.set(asset.sys.id, { url: asset.url, title: asset.description || asset.title });
  }
  const options = buildRichTextOptions(assetMap, englishLink);

  const path = englishPostPath(post);
  const es = spanishPath(post);
  const more = (await getEnglishPosts()).filter((p) => p.slug !== post.slug).slice(0, 3);

  const structuredData = jsonLdProps([
    {
      ...articleGraph({
        path,
        headline: post.title,
        description: post.description,
        image: post.heroImage,
        datePublished: post.publishDate,
        dateModified: post.sys?.publishedAt,
        categories: post.categories,
        inLanguage: "en-GB",
      }),
      translationOfWork: { "@id": `${new URL(es, SITE_URL).href}#article` },
    },
    breadcrumbGraph(path, [
      { name: EN.blog, path: "/en/blog/" },
      { name: post.title },
    ]),
  ]);

  return (
    <main className="page-offset mx-auto max-w-3xl px-4 py-12">
      <PageAnalytics category={post.revista?.title} />
      <script type="application/ld+json" dangerouslySetInnerHTML={structuredData} />
      <nav className="mb-6 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>
          <Link href="/en/blog/" className="hover:text-ink transition-colors" prefetch={false}>
            {EN.blog}
          </Link>
        </span>
        <Link href={es} hrefLang="es" lang="es" className="font-semibold text-brand hover:text-brand-dark" prefetch={false}>
          {EN.readInSpanish} →
        </Link>
      </nav>

      <header className="mb-8">
        {post.categories && post.categories.length > 0 && (
          <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-brand">{post.categories.join(" · ")}</p>
        )}
        <h1 className="font-heading text-4xl font-bold leading-tight text-ink">{post.title}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted">
          <time dateTime={post.publishDate}>{formatPostDateEn(post.publishDate)}</time>
          <span aria-hidden="true">·</span>
          <span>{EN.translatedFrom}</span>
        </div>
      </header>

      {post.heroImage?.url && (
        <div className="mb-8 overflow-hidden rounded-lg relative aspect-[16/9]">
          <Image
            src={hintedSrc(post.heroImage.url, HERO_ASPECT, post.heroImage)}
            alt={post.heroImage.description || post.title}
            fill
            className="object-cover"
            preload
            fetchPriority="high"
            sizes={HERO_SIZES}
          />
        </div>
      )}

      {post.body?.json && <div className="prose-custom text-ink">{documentToReactComponents(post.body.json, options)}</div>}

      {post.revista && (
        <p className="mt-10 border-t border-hairline pt-6 text-sm text-muted">
          Published in VAMOS magazine:{" "}
          <Link
            href={`/revistavamos/${normalizeRevistaSlug(post.revista.slug)}/`}
            hrefLang="es"
            className="text-brand underline hover:text-brand-dark"
            prefetch={false}
          >
            <span lang="es">{post.revista.title}</span>
          </Link>{" "}
          (in Spanish)
        </p>
      )}

      {more.length > 0 && (
        <section className="mt-12 border-t border-hairline pt-8">
          <h2 className="font-heading mb-6 text-2xl font-bold text-ink">{EN.morePosts}</h2>
          <div className="grid gap-8 sm:grid-cols-3">
            {more.map((p) => (
              <EnPostCard key={p.slug} post={p} />
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
