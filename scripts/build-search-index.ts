/**
 * Build the misionessim.org search index and publish it to R2.
 *
 *   yarn build:search-index              embed changed chunks, upload, update manifest
 *   yarn build:search-index --dry-run    embed + write .search-index/sim/ only; no upload
 *   yarn build:search-index --force      ignore the live vectors and embed everything
 *   yarn build:search-index --limit=20   first N posts and N editions (smoke runs)
 *
 * Run after `yarn sync:contentful`, then commit search-index-manifest.json.
 * Reads the committed content snapshot, so it makes no Contentful calls.
 * Needs CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_AI_TOKEN, R2_ACCESS_KEY_ID and
 * R2_SECRET_ACCESS_KEY in .env.local (docs/search-plan.md P0).
 */
import path from "node:path";
import { collectSimDocs } from "./search/collect-sim-docs";
import { publishIndex } from "./search/publish-index";
import { memoryStore, r2FromEnv } from "./search/r2";
import { embedBatch, estimateTokens, workersAiFromEnv } from "./search/workers-ai";

export const MANIFEST_PATH = path.join(process.cwd(), "search-index-manifest.json");

const flag = (name: string) => process.argv.includes(`--${name}`);
const value = (name: string) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];

async function main() {
  const dryRun = flag("dry-run");
  const force = flag("force");
  const limitArg = value("limit");
  const limit = limitArg ? Number(limitArg) : undefined;
  if (limit !== undefined && !(limit > 0)) throw new Error(`--limit must be a positive number`);
  // A partial index must never replace the live one.
  if (limit && !dryRun) throw new Error("--limit only makes sense with --dry-run");

  const started = Date.now();
  console.log("Collecting misionessim pages from the content snapshot ...");
  const { docs, skipped } = await collectSimDocs({ limit });
  console.log(`  ${docs.length} pages (${skipped.length} skipped as not Spanish)`);
  for (const s of skipped) console.log(`  skipped [${s.lang}] ${s.url}`);

  const ai = workersAiFromEnv();
  // A dry run still reads the live index (for reused vectors) but never writes to R2.
  const store = r2FromEnv();
  let words = 0;
  const result = await publishIndex(docs, {
    site: "sim",
    store: dryRun ? readOnly(store) : store,
    embed: async (texts) => {
      words += estimateTokens(texts);
      return embedBatch(texts, ai);
    },
    outDir: path.join(process.cwd(), ".search-index", "sim"),
    manifestPath: dryRun ? undefined : MANIFEST_PATH,
    dryRun,
    force,
    log: (m) => console.log(m),
  });

  const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;
  console.log(
    [
      "",
      result.upToDate && !dryRun
        ? `Search index already up to date (version ${result.version}); nothing uploaded.`
        : `${dryRun ? "Dry run" : "Published"} version ${result.version}.`,
      `  docs ${result.docs}, chunks ${result.chunks}: ${result.embedded} embedded, ${result.reused} reused`,
      `  ~${words.toLocaleString()} tokens embedded`,
      `  files: docs ${mb(result.bytes.docs)}, chunks ${mb(result.bytes.chunks)}, vectors ${mb(result.bytes.vectors)}`,
      result.deletedVersions.length ? `  pruned old versions: ${result.deletedVersions.join(", ")}` : "",
      dryRun ? "  local copy: .search-index/sim/" : "  next: commit search-index-manifest.json",
      `  ${((Date.now() - started) / 1000).toFixed(1)}s`,
    ]
      .filter(Boolean)
      .join("\n"),
  );
}

/** Wraps a store so writes fail loudly: a dry run must not touch R2. */
function readOnly(store: ReturnType<typeof r2FromEnv>) {
  const refuse = async () => {
    throw new Error("dry run tried to write to R2");
  };
  return { ...memoryStore(), get: store.get, list: store.list, put: refuse, delete: refuse };
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
