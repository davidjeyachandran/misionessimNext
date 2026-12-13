/**
 * Blog posts → English (British spelling), stored as files in content-en/posts/.
 *
 *   yarn translate:posts extract <slug…>   write <work>/<slug>.es.json for translating
 *   yarn translate:posts apply <slug…>     read <work>/<slug>.en.json, write content-en/posts/<slug>.json
 *   yarn translate:posts stale             list posts whose Spanish changed since translation
 *
 *   --work=<dir>   work folder for segment files (default .translation-work/, gitignored)
 *
 * The segment file holds the translatable fields plus the body as tagged
 * segments (see lib/translation/segments.ts). A translator — person or model —
 * returns the same file with the strings translated; `apply` rebuilds the post
 * from the Spanish structure, so images, tables and link targets can't drift.
 *
 * Reads content-snapshot/ only: no Contentful calls.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CATEGORY_EN } from "../lib/translation/categories-en";
import { applySegments, extractSegments, type RichNode } from "../lib/translation/segments";

const SNAPSHOT = "content-snapshot/posts";
const OUT = "content-en/posts";

type Asset = { sys: { id: string }; description?: string; title?: string };
type Post = {
  sys: { id: string };
  slug: string;
  title: string;
  description?: string;
  categories?: string[] | null;
  heroImage?: { description?: string } | null;
  body?: { json: RichNode; links?: { assets?: { block?: Asset[] } } };
  [key: string]: unknown;
};

export type SegmentFile = {
  slug: string;
  sourceId: string;
  sourceHash: string;
  title: string;
  description: string;
  heroAlt: string;
  assetAlts: Record<string, string>;
  segments: string[];
};

const readPost = (slug: string): Post =>
  JSON.parse(readFileSync(path.join(SNAPSHOT, `${slug}.json`), "utf8")).post;

function toSegmentFile(post: Post): SegmentFile {
  const assetAlts: Record<string, string> = {};
  for (const a of post.body?.links?.assets?.block ?? []) {
    if (a.description?.trim()) assetAlts[a.sys.id] = a.description;
  }
  const file = {
    slug: post.slug,
    sourceId: post.sys.id,
    title: post.title,
    description: post.description ?? "",
    heroAlt: post.heroImage?.description ?? "",
    assetAlts,
    segments: post.body ? extractSegments(post.body.json) : [],
  };
  // Hash what gets translated, so a republish with no text change isn't "stale".
  const sourceHash = createHash("sha256").update(JSON.stringify(file)).digest("hex").slice(0, 16);
  return { ...file, sourceHash };
}

function translateCategories(categories: string[] | null | undefined): string[] | null {
  if (!categories) return null;
  return categories.map((c) => {
    const en = CATEGORY_EN[c];
    if (!en) throw new Error(`No English name for category "${c}" — add it to lib/translation/categories-en.ts`);
    return en;
  });
}

function apply(post: Post, en: SegmentFile) {
  const current = toSegmentFile(post);
  if (current.sourceHash !== en.sourceHash) {
    throw new Error(`${post.slug}: Spanish changed since extract (${en.sourceHash} → ${current.sourceHash}); re-extract`);
  }
  const body = post.body && {
    ...post.body,
    json: applySegments(post.body.json, en.segments),
    links: {
      ...post.body.links,
      assets: {
        ...post.body.links?.assets,
        block: (post.body.links?.assets?.block ?? []).map((a) =>
          en.assetAlts[a.sys.id] ? { ...a, description: en.assetAlts[a.sys.id] } : a,
        ),
      },
    },
  };
  return {
    sourceId: post.sys.id,
    sourceHash: current.sourceHash,
    post: {
      ...post,
      title: en.title,
      description: en.description,
      categories: translateCategories(post.categories),
      heroImage: post.heroImage && { ...post.heroImage, description: en.heroAlt },
      body,
    },
  };
}

function main() {
  const [command, ...rest] = process.argv.slice(2);
  const work = rest.find((a) => a.startsWith("--work="))?.slice(7) ?? ".translation-work";
  const slugs = rest.filter((a) => !a.startsWith("--"));

  if (command === "extract") {
    mkdirSync(work, { recursive: true });
    for (const slug of slugs) {
      writeFileSync(path.join(work, `${slug}.es.json`), JSON.stringify(toSegmentFile(readPost(slug)), null, 2) + "\n");
      console.log(`extracted ${slug}`);
    }
  } else if (command === "apply") {
    mkdirSync(OUT, { recursive: true });
    for (const slug of slugs) {
      const en: SegmentFile = JSON.parse(readFileSync(path.join(work, `${slug}.en.json`), "utf8"));
      writeFileSync(path.join(OUT, `${slug}.json`), JSON.stringify(apply(readPost(slug), en), null, 2) + "\n");
      console.log(`wrote ${OUT}/${slug}.json`);
    }
  } else if (command === "stale") {
    if (!existsSync(OUT)) return console.log("No translations yet.");
    for (const file of readdirSync(OUT)) {
      const slug = file.replace(/\.json$/, "");
      const { sourceHash } = JSON.parse(readFileSync(path.join(OUT, file), "utf8"));
      if (!existsSync(path.join(SNAPSHOT, file))) console.log(`orphan  ${slug} (Spanish post gone)`);
      else if (toSegmentFile(readPost(slug)).sourceHash !== sourceHash) console.log(`stale   ${slug}`);
    }
  } else {
    console.error("Usage: translate-posts extract|apply|stale <slug…> [--work=<dir>]");
    process.exit(1);
  }
}

main();
