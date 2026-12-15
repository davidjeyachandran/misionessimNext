/**
 * English blog posts, read from content-en/posts/ (written by
 * `yarn translate:posts apply`). Build-time only: no Contentful calls.
 *
 * An English post is published only while its Spanish original is: the
 * Spanish catalogue decides which slugs exist (held-back posts still build,
 * like the Spanish pages) and which are listed (released only).
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { cache } from "react";
import { getAllBlogPostSlugs, getReleasedBlogPostSlugs, type BlogPost } from "../contentful";

const DIR = path.join(process.cwd(), "content-en/posts");

type EnFile = { sourceId: string; sourceHash: string; post: BlogPost };

const readAll = cache((): Map<string, BlogPost> => {
  const posts = new Map<string, BlogPost>();
  let files: string[] = [];
  try {
    files = readdirSync(DIR).filter((f) => f.endsWith(".json"));
  } catch {
    return posts; // no translations yet
  }
  for (const file of files) {
    const { post } = JSON.parse(readFileSync(path.join(DIR, file), "utf8")) as EnFile;
    posts.set(post.slug, post);
  }
  return posts;
});

/** Slugs with an English version whose Spanish post exists (for generateStaticParams). */
export const getEnglishPostSlugs = cache(async () => {
  const english = readAll();
  return (await getAllBlogPostSlugs()).filter((p) => english.has(p.slug));
});

/** Released English posts, newest first — the /en/blog/ listing and sitemap. */
export const getEnglishPosts = cache(async (): Promise<BlogPost[]> => {
  const english = readAll();
  return (await getReleasedBlogPostSlugs())
    .filter((p) => english.has(p.slug))
    .map((p) => english.get(p.slug)!)
    .sort((a, b) => (b.publishDate ?? "").localeCompare(a.publishDate ?? ""));
});

export const getEnglishPost = cache(async (slug: string): Promise<BlogPost | null> => {
  const known = (await getEnglishPostSlugs()).some((p) => p.slug === slug);
  return known ? (readAll().get(slug) ?? null) : null;
});

/** Whether a Spanish post has an English version: drives hreflang and the "Read in English" link. */
export function hasEnglishPost(slug: string): boolean {
  return readAll().has(slug);
}

export function englishPostPath(post: { slug: string; publishDate: string }): string {
  return `/en/blog/${post.publishDate.slice(0, 7)}/${post.slug}/`;
}
