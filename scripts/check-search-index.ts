/**
 * Prebuild warning: is the search index in R2 built from the content this
 * build will render?
 *
 * Compares search-index-manifest.json (written by `yarn build:search-index`)
 * with a content hash computed from the snapshot right now (no embedding, no
 * network). Never fails the build: a stale index means search shows yesterday's
 * pages, not a broken site. Always exits 0.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { collectSimDocs } from "./search/collect-sim-docs";
import { contentHashOf, type Manifest } from "./search/publish-index";

const MANIFEST_PATH = path.join(process.cwd(), "search-index-manifest.json");

async function main() {
  if (!existsSync(MANIFEST_PATH)) {
    console.warn("⚠ search index: no search-index-manifest.json yet. Run `yarn build:search-index`.");
    return;
  }
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as Manifest;
  const { docs } = await collectSimDocs();
  const hash = await contentHashOf(docs);
  if (hash === manifest.contentHash) {
    console.log(`✓ search index up to date (version ${manifest.version}, ${manifest.docs} pages)`);
  } else {
    console.warn(
      `⚠ search index is stale: content changed since version ${manifest.version} ` +
        `(${manifest.generatedAt}). Run \`yarn build:search-index\` and commit the manifest.`,
    );
  }
}

main().catch((err) => {
  console.warn(`⚠ search index check skipped: ${err instanceof Error ? err.message : String(err)}`);
});
