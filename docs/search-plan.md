# Site search V1: implementation plan

Plan for building [search-spec.md](search-spec.md). Written 2026-11-26.

Repos:

- **sim**: `~/websites/misionessim-new` (this repo). The Worker lives here.
- **historias**: `~/websites/learn/sim-blog`.

Conventions: one commit per phase (or per numbered task where marked), on `main`, never pushed by Claude. Every phase ends with its acceptance checks passing and a `docs/PROGRESS.md` entry.

---

## Facts found while planning (they change the spec)

1. **Historias' e5 index can't be deleted.** `scripts/build-related.mjs` and `scripts/build-graph.mjs` read `public/search/vectors.bin` and `meta.json` to compute related stories and the story graph. In V1 the e5 index and `yarn embed` **stay** as build inputs for those features. Only the browser-side search (transformers.js loading in the visitor's browser) goes. `@huggingface/transformers` stays a dependency because `scripts/lib/embed.mjs` uses it at build time; it just leaves the client bundle.
2. **misionessim search probably doesn't work in production today.** The fix that made the Pagefind index ship on Vercel (`48b0817`) was reverted (`cf12ef2`) in favour of this project. This only affects launch-day risk: there's no working search to protect.
3. **misionessim already decides what is canonical.** `buildBlogCatalogue()` (lib/content/blog-catalogue.ts) collapses the 34 duplicate post rows. `lib/content/duplicate-posts.ts` marks posts as noindexed or redirected. **Rule for both sites: index exactly what the sitemap lists.** That gives canonical-only for free and matches the "canonical URL first" decision.
4. **Edition intros are mostly empty** (`RevistaCard.body` is "Empty for most editions"). Most editions will be indexed by title and description only, which is the intended outcome.
5. **Images:** misionessim serves Contentful images through its own `/cdn/img/` proxy, which Vercel's edge caches. Thumbnails use absolute `https://misionessim.org/cdn/img/…` URLs, so Historias pages showing SIM results also hit that cache and don't add Contentful bandwidth. Historias thumbnails use the existing `.w400.webp` variants.
6. **Snapshot prerequisite.** The misionessim index reads `content-snapshot/`. That snapshot doesn't exist in the working tree today, so the first real `yarn sync:contentful` must have run before Phase 2.

Phase 9 added these to the spec (2026-11-30).

---

## Phase map

```
P0 Cloudflare setup (David) ─┐
P1 Shared module ────────────┼─> P2 SIM index ─┐
                             └─> P3 Historias index ─┤
                                               P4 Worker core + MEMORY GATE
                                                     ├─> P5 SIM frontend ─┐
                                                     ├─> P6 Historias frontend ─┤
                                                     └─> P7 Clicks, cron, admin ─┤
                                                                           P8 Eval + tuning
                                                                           P9 Privacy, docs
                                                                           P10 Launch
```

P2/P3 can run in parallel, and so can P5/P6/P7. Rough size: P1 M, P2 M, P3 S, P4 L, P5 M, P6 M, P7 M, P8 M (plus David's query list), P9 S, P10 S.

---

## P0: Cloudflare setup (David does this; Claude can't create accounts or tokens)

| # | Step | Notes |
|---|---|---|
| 0.1 | Upgrade to **Workers Paid** in the dashboard. | $5/month. |
| 0.2 | Enable **R2** (needs a payment method on file) and create the bucket `misionessim-search`. | Free tier covers this use. |
| 0.3 | Create an **API token for Workers AI**: Account → Workers AI → Read. | Goes in both repos' `.env.local` as `CLOUDFLARE_AI_TOKEN`, with `CLOUDFLARE_ACCOUNT_ID`. |
| 0.4 | Create an **R2 API token** scoped to `misionessim-search`, Object Read & Write. | Both repos' `.env.local`: `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`. |
| 0.5 | Run `npx wrangler login` on your machine. | Lets Claude run `wrangler d1 create`, migrations, deploy and tail. |
| 0.6 | Confirm the `misionessim.org` **zone is on this Cloudflare account**. | Required for the `search.misionessim.org` custom domain. |
| 0.7 | Create a **Zero Trust** team (free plan) if you don't have one. | Needed in P7 for Cloudflare Access. |

**Done when:** `.env.local` in both repos has the four variables, and `npx wrangler whoami` shows the right account.

---

## P1: Shared module (sim repo)

**Folder:**

```
search-worker/
  package.json              # wrangler, @cloudflare/workers-types, @cloudflare/vitest-pool-workers, typescript
  tsconfig.json             # Worker types
  wrangler.toml             # filled in P4
  shared/                   # pure TS, no Worker or Node APIs; imported by the Worker and by scripts/
    normalize.ts            # lowercase, strip accents (NFD + remove combining marks), punctuation→space, tokenise
    stopwords-es.ts
    language.ts             # isSpanish(text): stopword ratio es vs en/fr/pt; returns {ok, ratio}
    sections.ts             # Section = {heading: string|null, paragraphs: string[]}
    chunk.ts                # chunkDoc(title, description, sections) -> Chunk[] (rules below)
    hash.ts                 # sha256 hex (Web Crypto: works in Node 20+ and Workers)
    index-format.ts         # types for docs.json/chunks.json/current.json; encode/decode vectors.bin
    query.ts                # parseQuery(q) -> {phrases: string[], terms: string[], quoted: boolean}
  src/                      # Worker (P4)
  test/                     # Worker tests (P4)
```

**Root config:**

- `tsconfig.json`: add `"search-worker/src"`, `"search-worker/test"` and `"search-worker/node_modules"` to `exclude`, so Next's type check never sees Worker types. `shared/` stays included because root scripts import it.
- `eslint.config.mjs`: add `search-worker/src/**`, `search-worker/test/**` and `search-worker/node_modules/**` to `globalIgnores`.
- `vitest.config.ts`: add `search-worker/shared/**/*.test.ts` to `include`.
- Vercel: nothing to do. Next never imports `search-worker/src`.

**Chunking rules (`chunk.ts`):**

- Chunk 0 is `title + "\n" + description`.
- Body chunks are packed per section, 250–350 words with ~40 words of overlap.
- Sentence-aware splitting on `.?!…` followed by a space and a capital letter or `¿`/`¡`. A paragraph over 350 words splits at a sentence boundary.
- A section under 60 words merges into the next section's chunk, keeping the first heading.
- Each chunk has `{n, heading, text, words}`. Embed text is `${title}: ${text}`. `hash = sha256(MODEL + "\n" + embedText)`, so changing the model invalidates every hash.

**Tests (`shared/*.test.ts`):**

- Accent folding (`Misión` → `mision`).
- `¿`/`¡` handling.
- Quoted query parsing, including unbalanced quotes, which are treated as plain terms.
- Chunk sizes stay within bounds, overlap is present, and no chunk ends mid-sentence.
- A short section merges forward.
- Spanish vs English detection on fixtures.
- `vectors.bin` encode/decode round-trips.
- Hash stability.

**Done when:** `yarn test:unit` is green, and `yarn lint` and `tsc --noEmit` pass at the root.
**Commit:** `feat(search): shared chunking and index-format module`.

---

## P2: misionessim index builder (sim repo)

**New files:**

- `scripts/search/richtext-to-sections.ts`: Contentful Rich Text JSON → `Section[]`.
  - `heading-1..6` start a new section.
  - Paragraphs, lists (each item as a paragraph), quotes and table cells (row text joined with ` · `) become text.
  - Embedded assets, entries and hyperlinks keep their text only.
- `scripts/search/collect-sim-docs.ts`: builds the doc list **from the same sources as `app/sitemap.ts`**:
  - Posts: snapshot catalogue → `buildBlogCatalogue()` → drop `isExcludedFromSitemap(slug)`. For each, `readPost()` gives the body.
    - URL: `https://misionessim.org/blog/${publishDateToSegment(publishDate)}/${slug}/`
    - date: `publishDate`
    - image: hero image as `/cdn/img/` 400×225 WebP (use `contentful-image-loader.ts`'s URL builder, made absolute), falling back to `/og-default` or whatever `lib/social-image.ts` uses.
  - Editions: `readRevistas()` → `buildRevistaCatalogue()`.
    - URL: `https://misionessim.org/revistavamos/${slug}/`
    - Sections: the intro `body` only, never the article list.
    - date: `fecha`.
  - Run `isSpanish()` over each doc's title, description and body. Skip failures and list them in the run summary.
  - Prefer refactoring `app/sitemap.ts` to call the same collector, so "index = sitemap" can't drift.
- `scripts/search/workers-ai.ts`: `embedBatch(texts)` → `POST https://api.cloudflare.com/client/v4/accounts/$ID/ai/run/@cf/baai/bge-m3` with `{ text: [...] }`.
  - Batches of 50 (check the model's documented maximum and raise it if allowed).
  - Retry 429/5xx with exponential backoff (3 tries).
  - Checks every vector has 1024 dims, then L2-normalises.
  - Counts input tokens: use the response's usage field if present, otherwise estimate at words × 1.4.
- `scripts/search/r2.ts`: a small S3 client built on **`aws4fetch`** (one small devDependency) against `https://$ACCOUNT_ID.r2.cloudflarestorage.com/misionessim-search`. Provides `get`, `put`, `list` and `delete`.
- `scripts/search/publish-index.ts` (shared with P3 by copy): cache, then embed, then upload.
  1. Read `<site>/current.json` from R2. If found, download that version's `chunks.json` and `vectors.bin`, and map hash → vector.
  2. Embed only chunks whose hash isn't in the map.
  3. Write `docs.json`, `chunks.json` and `vectors.bin` to `.search-index/<site>/` (gitignored), for inspection.
  4. Unless `--dry-run`: upload to `<site>/<version>/`, where `version` = the first 12 hex characters of sha256 over all chunk hashes and doc metadata. Then put `<site>/current.json`. Then delete versions beyond the newest 3.
  5. Write the committed `search-index-manifest.json`: `{ site, version, contentHash, docs, chunks, generatedAt }`.
  6. Print a summary: docs, chunks, embedded vs reused, tokens, skipped non-Spanish docs, bytes, elapsed time.
- `scripts/build-search-index.ts`: CLI with `--dry-run`, `--force` (ignore the cache) and `--limit=N` (for smoke runs).
- `scripts/check-search-index.ts`: recomputes `contentHash` from the snapshot (no embedding, under 2 s) and compares it with the manifest. It **warns** on mismatch ("search index is stale: run yarn build:search-index") and always exits 0.

**package.json:**

```json
"build:search-index": "node --env-file=.env.local node_modules/.bin/tsx scripts/build-search-index.ts",
"prebuild": "tsx scripts/check-revista-rewrites.ts && tsx scripts/check-search-index.ts"
```

`.gitignore`: add `.search-index/`.

**Tests:**

- `richtext-to-sections` on fixture documents: headings, lists, a table and an embedded asset.
- `collect-sim-docs` on a tiny fixture snapshot. Redirected and noindexed slugs are excluded, the edition article list is excluded, and URLs have trailing slashes.
- `publish-index` with fake embed and fake R2: a second run reuses every vector, and `current.json` is written last.

**Done when:**

- `yarn build:search-index --dry-run --limit=20` produces inspectable files.
- A full run uploads, and a second full run embeds 0 chunks.
- Every doc URL is in `out/sitemap.xml` after a build.
- `prebuild` warns after a fake content change.

**Commit:** `feat(search): build and publish the misionessim search index`.

---

## P3: Historias index builder (historias repo)

- Copy `search-worker/shared/` into `lib/search-shared/`. Add a header comment in each file: *Copied from misionessim-new/search-worker/shared/<file>. Edit there first.* Copy `workers-ai.ts`, `r2.ts` and `publish-index.ts` into `scripts/search-cf/`.
- Add `tsx` and `aws4fetch` as devDependencies. Historias scripts are `.mjs`, but the copied module is TS, and running it via `tsx` keeps it byte-identical to the original.
- `scripts/search-cf/collect-historias-docs.ts`:
  - Input: `data/stories-index.json` (run `node scripts/build-stories-index.mjs` first if it's missing).
  - Filter: only stories whose URL appears in `public/sitemap.xml` (this drops unpublished or pruned stories, as on SIM).
  - URL: `https://historias.misionessim.org/${source}/${slug}/`
  - title, excerpt (as description), date.
  - Image: `heroImage` → `.w400.webp` variant, made absolute; fall back to `/og-default.png`.
  - Body: markdown → `Section[]` (`#`–`######` headings; strip images, links→text, emphasis, HTML).
  - Run `isSpanish()` over each story and skip failures.
- `package.json`: `"build:search-index:cf": "tsx --env-file=.env.local scripts/search-cf/build.ts"`. The name avoids a clash with the existing `embed` / `build-search-index.mjs` (e5), which **stays** for related stories and the graph.
- Add `.search-index/` to `.gitignore`. Commit the manifest.
- Add the stale-index warning to `prebuild` (append a `tsx scripts/search-cf/check.ts` step).

**Tests:** markdown → sections on 3 real stories; the sitemap filter; image variant mapping.
**Done when:** a full run uploads ~1,4xx docs, a re-run embeds 0, and `next build` is unaffected.
**Commit (historias):** `feat(search): build and publish the Historias index for the shared search Worker`.

---

## P4: Worker core (sim repo, `search-worker/src`)

**`wrangler.toml`:**

```toml
name = "misionessim-search"
main = "src/index.ts"
compatibility_date = "2026-11-01"
routes = [{ pattern = "search.misionessim.org", custom_domain = true }]
[ai]
binding = "AI"
[[d1_databases]]
binding = "DB"; database_name = "misionessim-search"; database_id = "<from wrangler d1 create>"
[[r2_buckets]]
binding = "INDEX"; bucket_name = "misionessim-search"
[[ratelimits]]          # check the current config syntax for the Rate Limiting binding
name = "RL"; namespace_id = "1001"; simple = { limit = 20, period = 60 }
[triggers]
crons = ["17 3 * * *", "0 6 1 * *"]   # daily retention, monthly export
[vars]
SITES = "sim,historias"
ALLOWED_ORIGINS = "https://misionessim.org,https://www.misionessim.org,https://historias.misionessim.org"
MIN_SCORE = "0.45"; MAX_RESULTS = "10"; DAILY_CAP = "1000"
```

Add `[env.dev]` with `http://localhost:3000` in `ALLOWED_ORIGINS`.

**Modules:**

| File | Responsibility |
|---|---|
| `index.ts` | Router: `POST /api/search`, `POST /api/click`, `GET /admin*` (P7), `GET /health`, `OPTIONS` preflight; `scheduled()` for the crons. |
| `cors.ts` | Echo `Origin` only if it's allowlisted. Same headers on errors. |
| `guards.ts` | `RL.limit({key: ip})` → 429. Daily cap via `SELECT COUNT(*)` → 503. Input validation → 400. |
| `indexes.ts` | Per-site state `{version, docs, chunks, vectors: Float32Array, keyword}`. `ensureLoaded()`: on first use and at most every 5 minutes, read `current.json`; if the version changed, `INDEX.get()` the three files, wrap the `ArrayBuffer` as `Float32Array`, and build the keyword index. A failure keeps the previous version (or skips that site) and logs a warning. Concurrent requests share one in-flight load promise. |
| `keyword.ts` | Build: for each chunk, tokens → postings (`Map<token, Uint32Array of chunk ids>`), plus chunk lengths and per-doc title token sets. BM25 with k1=1.2, b=0.75. Phrase check: a normalised substring test on the normalised chunk/title text, computed once at load and stored. |
| `semantic.ts` | `env.AI.run('@cf/baai/bge-m3', {text:[q]})`, normalise, dot product over every row. Returns the top 200 chunk scores via a partial sort. |
| `scope.ts` | `scope` param (`all`/`sim`/`historias`, default `all`; anything else → 400). Selects which sites' indexes are scored. |
| `rank.ts` | Per doc: best tier (1–5, or excluded), best BM25 and best semantic score, and the best chunk for the passage. Quoted queries allow tiers 1 and 3 only. Order by tier, then `wBm25·bm25norm + wSem·sem`, then newer `date` within 0.01. |
| `dedupe.ts` | Walk the ranked list. A doc is a duplicate of an earlier kept doc if the canonical URL, the normalised title, or a chunk-0 cosine ≥ `DUP_COS` (0.97) match. Keep the one whose `url === canonical`, otherwise the newer. Stop at `MAX_RESULTS`. |
| `passage.ts` | Pick the window: about 200 characters around the first hit, expanded to sentence boundaries, with `…` at cut ends. Map highlight offsets back from normalised to original text with a per-character index map built during normalisation. For tier 5, use the first 200 characters of the best semantic chunk, with no highlights. |
| `log.ts` | `INSERT INTO searches` through `ctx.waitUntil`, so logging never delays the response. |

**Migrations:** `migrations/0001_init.sql` as in the spec's §3. Apply with `wrangler d1 migrations apply misionessim-search --remote`.

**Tests** (`@cloudflare/vitest-pool-workers`, with a fixture index of ~30 docs and synthetic 8-dim vectors, with `EMBED_DIM` injectable):

- CORS allowlist and preflight.
- 400 for 1-character and 201-character queries.
- The cap returns 503 once the count reaches `DAILY_CAP`.
- Tier order: exact title phrase beats a semantic-only doc with a higher cosine.
- Quotes exclude semantic-only results.
- Accent-insensitive matching.
- Tie → newer first.
- `scope: "historias"` returns only Historias docs, and a cross-site duplicate shows its in-scope copy; an invalid scope → 400.
- Dedupe keeps the canonical copy, and otherwise the newer.
- Passage highlights land on the original accented characters.
- One site's index missing → the other site's results still come back.
- `current.json` version change triggers a reload.

### Memory gate (must pass before P5–P7 build on this)

1. Deploy to `misionessim-search.<subdomain>.workers.dev` with both real indexes in R2.
2. `GET /health` returns, per site: the version, the doc and chunk counts, and the byte sizes of the vectors, chunk text and postings.
3. Fire 300 varied queries (the eval list plus random title words) while running `wrangler tail`. Require no `Exceeded Memory` errors and no restarts, warm p95 latency under 400 ms, and cold load under 5 s.
4. **If the gate fails**, try in order, re-running the gate after each:
   - **(a)** float16 `vectors.bin`, decoded per row during scoring.
   - **(b)** keep chunk text out of memory and fetch it with ranged `INDEX.get(range)` for the ~10 shown passages, using a stored offset table.
   - **(c)** int8 vectors with a per-row scale.

Then point the custom domain at the Worker.

**Commit(s):** `feat(search-worker): search API with hybrid ranking` and `chore(search-worker): D1 schema`.

---

## P5: misionessim frontend (sim repo)

- **`app/buscar/SearchBox.tsx`:** rewrite.
  - A `<form role="search">` with a labelled `<input type="search">`.
  - Submit only: fetch on submit, and on first load if `?q=` is present. Update the URL with `router.replace('/buscar/?q=…')`, so the result page can be shared.
  - Remove the debounce, the Pagefind loader and `dangerouslySetInnerHTML`.
  - `AbortController` cancels an in-flight search if a new one is submitted.
- **New `app/buscar/ResultCard.tsx`:**
  - Plain `<img loading="lazy" width=400 height=225>`. The URL is already sized, so don't pass it through the custom loader.
  - Title link.
  - Heading line (small).
  - Passage rendered from `{text, highlights}` as text spans and `<mark>`, with no HTML injection.
  - Date formatted with `lib/dates.ts`.
  - Site badge: tiny, uppercase, muted ("SIM" / "Historias").
- **`app/buscar/search-api.ts`:** `search(q)` and `logClick(searchId, url, rank)`, using `sendBeacon` with a `text/plain` Blob.
- **Site filter:** `app/buscar/SiteFilter.tsx`, a radio group «Todos · Misiones SIM · Historias» bound to `?sitio=`; changing it re-runs the query (spec §4).
- **States:** the spec's Spanish copy, with the count announced in an `aria-live="polite"` region. Results go in a `<ol>`.
- **Page copy** in `page.tsx`: «Artículos del blog, ediciones de la revista VAMOS e historias de misioneros.»
- **Remove Pagefind:**
  - the `pagefind` devDependency
  - `&& pagefind --site out` in `build`
  - both `data-pagefind-body` attributes
  - mentions in `app/rebuild-vs-wordpress/` if it describes search
- **Env:** add `NEXT_PUBLIC_SEARCH_API` to `.env.example` (if present) and to Vercel production (David).
- **Tests:** a Playwright e2e test (`tests/e2e/buscar.spec.ts`) that intercepts `**/api/search` with fixture JSON. It checks the form submit, the URL update, the site filter (sends `scope`, updates `?sitio=`, re-runs the query), the result cards, the highlights, the empty state, the 503 error state, and that a beacon fires on click (via `page.route` on `/api/click`).

**Done when:** e2e is green, `yarn build` succeeds without Pagefind, Lighthouse accessibility on `/buscar/` is ≥ the current score, and the page works against the deployed Worker from `localhost:3000` using `env.dev`.
**Commit:** `feat(buscar): search via the shared Worker; retire Pagefind`.

---

## P6: Historias frontend (historias repo)

- **`app/buscar/SearchClient.tsx`:** rewrite.
  - Same behaviour as P5: submit only, `?q=`, the `?sitio=` site filter, states and beacon.
  - Keep the existing **suggestion chips** and the `RememberListing` / `SEARCH_QUERY_KEY` session behaviour if it still applies.
  - Drop the model-loading phases and progress UI.
- **Result card:** add a `ResultCard` with the same fields as SIM, styled with Historias' tokens. `StoryCard` needs fields the Worker doesn't return (country, prayer points) and doesn't fit.
- **`lib/search.ts`:** delete the client search: the model loader, `search`, `substringSearch` and `warmup`. Check nothing else imports it.
- **Keep** `public/search/*`, `yarn embed` and `scripts/lib/embed.mjs`, because related stories and the graph still read them. After `next build`, check that `@huggingface/transformers` is in no client chunk: grep `.next/static` / `out/_next` for `onnxruntime`.
- **PostHog:**
  - `search_performed`: `{ query, result_count, search_mode: "worker", top_tier, scope }`.
  - `search_result_clicked`: `{ title, site, query, rank, url }`.
  - `search_suggestion_clicked` is unchanged.
  - Add `search_failed`: `{ status }`.
- **Env:** `NEXT_PUBLIC_SEARCH_API` in Vercel production (David).
- **Tests:** update or replace the existing smoke spec for `/buscar/` with an intercepted-API version. Data-invariants tests still pass.

**Done when:** smoke tests and `next build` are green, no transformers code ships to the client, and related stories are unchanged (diff `data/related-index.json` before and after).
**Commit (historias):** `feat(buscar): use the shared search Worker; drop in-browser model`.

---

## P7: Clicks, retention, dashboard, monthly export (sim repo)

- **`POST /api/click`:**
  - Parse the `text/plain` body as JSON.
  - Validate the `searchId` format and that it exists (one indexed lookup), that the `url` host is in the allowlist, and that `rank` is between 1 and 10.
  - Insert the row and always return 204, so beacons never retry.
- **Daily cron (`17 3 * * *`):** delete rows older than 180 days, `clicks` first, then `searches`.
- **Monthly cron (`0 6 1 * *`):** build last month's CSV (searches left-joined with their first click) and `INDEX.put('exports/YYYY-MM.csv')`.
- **`GET /admin`:** a server-rendered HTML page with no framework and inline CSS.
  - Month picker; default is the current month.
  - Totals by site, top 50 queries, zero-result queries (with count), click-through rate, top clicked URLs, distribution by top tier, and searches per day as a simple bar row.
  - Each is a D1 query; put them in `admin-queries.ts` so the README can reuse them.
- **`GET /admin/export.csv?from&to`:** on-demand CSV. **`GET /admin/exports`:** list and download the monthly R2 files.
- **Cloudflare Access (David, about 5 minutes, steps in the README):**
  - Self-hosted application on `search.misionessim.org/admin*`.
  - Policy: include your email; login method: one-time PIN.
  - In the Worker, also verify the `Cf-Access-Jwt-Assertion` JWT against the team's certs (team domain and audience tag as vars), so `/admin` can't be reached through `workers.dev` or a misconfigured route. Disable the `workers.dev` route after the memory gate.
- **Tests:**
  - Click validation: bad host → no insert.
  - Retention deletes only old rows.
  - The monthly CSV has the expected header and rows.
  - `/admin` returns 403 without a valid Access JWT.

**Commit:** `feat(search-worker): click logging, retention, admin dashboard and monthly export`.

---

## P8: Evaluation and tuning (sim repo)

- **`search-worker/eval/search-eval.json`:**
  - Start with 3 placeholders. David replaces them with 15–20 real queries plus expected URLs.
  - Cover at least 3 names or people groups, 3 places, 1 quoted phrase, 2 vague themes ("cómo saber si Dios me llama") and 1 known duplicate pair.
- **`search-worker/eval/run.ts`** (`yarn --cwd search-worker eval [--base=URL]`):
  - Reports hit@1, hit@3 and MRR overall and per category, and duplicates in the top 10.
  - Prints a per-query table (query, expected, got@1..3, tier) and writes `eval/results/<timestamp>.json`.
- **Tuning knobs** read from request headers, honoured **only** with an `X-Eval-Key` secret (so production values can't be changed by visitors): `MIN_SCORE`, `W_BM25`/`W_SEM`, `DUP_COS`, plus the light plural stemming toggle below. Chunk size needs a re-index, so try at most two sizes (250 and 350 words).
- **Light plural stemming:** strip trailing `-es`/`-s` from tokens of 5 or more characters (so "misiones" matches "mision"). It's behind the toggle; keep it only if the eval improves.
- Commit the chosen values to `wrangler.toml` `[vars]` and record them in PROGRESS.

**As built (2026-11-29):** no header knobs. Tuning ran offline instead (`eval/offline.ts`, the Worker's own ranking over local index copies), so production never accepts settings from requests. Plural stemming made things worse and was dropped. Chosen: `MIN_SCORE` 0.5, `TIER4_MAX_TERMS` 3, weights 0.5/0.5, `DUP_COS` 0.97. See `docs/search-spec.md` §2 and §7.

**Done when:** the numbers are recorded and the chosen config is committed.
**Commit:** `feat(search-worker): eval harness` (plus `chore(search-worker): tuned ranking params`).

---

## P9: Privacy, docs, spec sync

- `app/privacidad/` (sim): add the spec's §6 paragraph.
- Historias `app/privacidad/page.tsx`: add the same paragraph, plus one sentence saying search queries and clicks are also sent to PostHog.
- `search-worker/README.md`:
  - Architecture in 10 lines.
  - Secrets table.
  - The P0 setup.
  - Rebuilding each index.
  - Rolling back an index (edit `current.json`).
  - Deploying.
  - Migrations.
  - Cloudflare Access setup.
  - Handy D1 queries (`wrangler d1 execute … --command`).
  - Reading the dashboard.
- Update `docs/search-spec.md` with the facts from the top of this plan (the e5 index stays for related/graph; index = sitemap; `/cdn/img/` thumbnails) and the tuned values.
- `docs/PROGRESS.md`: one entry per phase as it lands. Update the "Search" line in the phase table.
- Workflow notes: misionessim is publish → `yarn sync:contentful` → `yarn build:search-index` → commit → deploy. Historias is crawl/translate → `yarn build:search-index:cf` → commit → deploy.

**Commit(s):** `docs(search): privacy notice, Worker README, spec sync` (one per repo).

---

## P10: Launch

1. Run both index builds from a clean state, confirm the versions in `/health`, and run the eval against production.
2. The Worker is live on `search.misionessim.org`. `workers.dev` is disabled and Access is enforced on `/admin`.
3. David sets `NEXT_PUBLIC_SEARCH_API` in both Vercel projects, pushes, and deploys **misionessim** (manual), then **Historias**.
4. Smoke test both sites in production:
   - 5 queries each, a click, and a row present in D1 (`/admin`).
   - An error state, by temporarily setting `DAILY_CAP=0` with `wrangler secret`/vars on a test deploy, or by trusting the e2e coverage.
5. **Rollback:**
   - Frontend: `git revert` the P5/P6 commits and redeploy. There's no working fallback search on SIM, and Historias goes back to its e5 search.
   - Ranking or index: point `current.json` at the previous version.
   - Worker: `wrangler rollback`.
6. Week 1: check the dashboard for zero-result queries and the tier distribution. Feed findings into new eval cases.

---

## Separate housekeeping (not part of these commits; needs David's go-ahead)

**Retire Algolia:**

1. Delete the two failing Algolia webhooks in Contentful (Settings → Webhooks).
2. Delete the Algolia application.
3. Remove any `ALGOLIA_*` env vars from mi-movilicemos.

mi-movilicemos' `src/` doesn't reference Algolia.

---

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Worker memory (128 MB) exceeded | The memory gate in P4, with three ordered fallbacks. |
| Keyword index too large or slow to build at cold start | `Uint32Array` postings, built once per version. Measured in the gate. If slow, build the postings at index time and ship them as `postings.bin`. |
| bge-m3 batch or input limits differ from assumptions | Check the model docs in P2 before the first full run. The batcher size is a config value. |
| Spanish morphology hurts keyword recall | Semantic tier 5 covers meaning. Light stemming is evaluated in P8. |
| Stale index after a content deploy | The prebuild warning in both repos, plus the workflow notes in the README and PROGRESS. |
| Rate Limiting binding is per-location and approximate | It only needs to be a guardrail. The daily cap is the hard stop. |
| Two copies of the shared module drift | Header comments, and the P3 tests import the copy. Revisit a shared package if it changes often. |
| Content snapshot not yet synced (prerequisite) | Run the first `yarn sync:contentful` before P2. |
