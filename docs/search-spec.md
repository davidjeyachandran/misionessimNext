# Site search V1: Misiones SIM + Historias

Revised 2026-11-26 from `SEARCH_SPEC.md`, using David's answers and what the two repos actually contain.

## Goal

One search covering **misionessim.org** and **historias.misionessim.org**, served by a Cloudflare Worker. Exact word matches rank first, and meaning-based matches fill the rest. Each result shows an image, the title, a short passage from the part of the page that matched, the date and a small site badge. Every search is logged with no personal data. A dashboard and a monthly export show what people search for.

## Scope

| In V1 | Out of V1 |
|---|---|
| misionessim.org: blog posts, revista editions | Movilicemos.org, mi-movilicemos |
| Historias: stories (`/<source>/<slug>/`) | Historias hub pages (`lugares`, `ministerios`, `temas`) |
| Spanish text only | Hand-coded pages (`nosotros`, `sirve-con-sim`, `recursos`, `ora`) |
| | PDF contents (revista PDFs, resources) |
| | RAG answers (but the index is built for it, see §9) |

**Language rule:** index Spanish only. Both corpora are Spanish today: a stopword check of all 1,444 Historias stories found none in English. The build still runs the check on every doc and skips any that aren't Spanish, logging what it skipped, so an untranslated story can't leak in.

## What it replaces

- **misionessim:** Pagefind. Remove the `pagefind` dependency, the `&& pagefind --site out` step in `build`, and the `data-pagefind-body` attributes. Rewrite `app/buscar/SearchBox.tsx`.
- **Historias:** the in-browser e5-small search. Rewrite `app/buscar/SearchClient.tsx` and remove the client search in `lib/search.ts`. `public/search/*`, `yarn embed` and `@huggingface/transformers` **stay**, because `build-related.mjs` and `build-graph.mjs` read that index (see docs/search-plan.md); the model just stops loading in the visitor's browser. **Keep** the PostHog `search_performed` and `search_result_clicked` events, re-pointed at the new results. D1 and the `/admin` dashboard are the source of truth for search data; PostHog is a secondary view of Historias only, and its counts won't match D1 exactly (ad blockers, consent).
- **No fallback.** If the Worker is down or over its daily cap, `/buscar/` shows the error message (§6). There is no second search engine to maintain.

## Architecture

```
Index build (developer machine, when content changes)
  misionessim: content-snapshot/ ─┐
  historias:   data/stories-index.json ─┴─> build-search-index
                     ├─ language filter, chunking
                     ├─ embed new/changed chunks only (Workers AI REST, @cf/baai/bge-m3)
                     ├─ upload {docs.json, chunks.json, vectors.bin} to R2  <site>/<version>/
                     ├─ then update the pointer  R2 <site>/current.json
                     └─ write search-index-manifest.json (committed, tiny)

Query time
  Browser /buscar/?q=… ──POST──> Worker  search.misionessim.org
                                   ├─ keyword match (in-memory BM25) + embed query (env.AI)
                                   ├─ rank in tiers, dedupe, top 10
                                   ├─ log to D1
                                   └─ return results with passages
  Browser ──sendBeacon──> search.misionessim.org/api/click
```

- **Hosting:** Workers **Paid** plan ($5/month) on David's Cloudflare account, as the custom domain `search.misionessim.org`.
- **Code:** in `search-worker/` in this repo (Wrangler, TypeScript), self-contained:
  - It has its own `package.json`, `wrangler.toml` and `tsconfig.json`.
  - It's excluded from the root `tsconfig.json` and ESLint config.
  - Vercel never builds it.
  - It's deployed with `npx wrangler deploy` from that folder.
  - The shared chunking and indexing module lives at `search-worker/shared/`. misionessim imports it directly; Historias gets a copy (§1).
- **Index storage:** an R2 bucket `misionessim-search` (§1).
- **Embedding model:** `@cf/baai/bge-m3` (1024 dims) for documents and queries. Never mix models: if it changes, rebuild both indexes.
- **No vector DB.** Both indexes fit in Worker memory (see §2).

## 1. Index build

`scripts/build-search-index.ts` (`yarn build:search-index`) in each repo, sharing the module in `search-worker/shared/`. Historias carries a copy of that module, because the two repos share no packages today; a header comment names the source file, so the copies can be kept in sync.

**Why it runs locally, not on Vercel:** misionessim deploys by hand, and its builds read a committed `content-snapshot/` to avoid spending Contentful quota. The search index follows the same pattern. You run it after `yarn sync:contentful` (misionessim) or after stories change (Historias). As a result:

- Vercel needs no Cloudflare secrets.
- A failed embedding run never breaks a deploy.
- Search updates when the index is uploaded, not when the site deploys.

**What gets indexed:** exactly what each site's sitemap lists. misionessim already collapses its duplicate post rows and marks noindexed or redirected posts (`lib/content/blog-catalogue.ts`, `lib/content/duplicate-posts.ts`), so the index gets canonical pages only, with no extra rules.

**Embedding cache:** the script downloads the current `chunks.json` and `vectors.bin` from R2 and reuses the vector of any chunk whose hash hasn't changed. Only new or changed chunks are embedded.

**Atomic publish:**

1. Upload the three files under `<site>/<version>/`.
2. **Then** overwrite `<site>/current.json` with `{ version, generatedAt, contentHash }`.

The Worker always reads through `current.json`, so it never sees a half-uploaded index. The script keeps the last 3 versions and deletes older ones, so a bad index can be rolled back by editing `current.json`.

**Staleness check:** the script also writes `search-index-manifest.json` (content hash + version, a few bytes) to the repo, and you commit it. A `prebuild` check compares it with the current snapshot or stories file. If they differ, it **warns** that search is stale; it doesn't fail the build.

### Sources

| Site | Reads | Docs |
|---|---|---|
| sim | `content-snapshot/` (posts with Rich Text `body.json`, revistas) | blog posts (~1,200) and revista editions. An edition is indexed by **its own text only** (title, description, intro). Its article list is left out, so a search lands on the article, not on the edition that lists it. |
| historias | `data/stories-index.json` (markdown `content`) | stories, 1,444 today; median 648 words, 90th percentile 1,163 |

### Per doc

- `url`: absolute, with a **trailing slash** (both sites use them).
- `canonical`: the page's canonical URL. Usually the same as `url`.
- `title`, `date` (ISO).
- `description`: SEO description, falling back to the first ~160 characters of the body.
- `image`, a 400 px thumbnail:
  - misionessim: hero image with `?w=400&h=225&fit=fill&fm=webp`, as an absolute `https://misionessim.org/cdn/img/…` URL. Historias pages showing SIM results then hit misionessim's edge cache instead of adding Contentful bandwidth.
  - Historias: the hero image's `-400` variant.
  - Fallback: the site's default OG image.
- `site`: `"sim"` | `"historias"`.

### Chunking

- Chunk 0 = `title + "\n" + description`.
- Body to plain text, keeping heading boundaries: Rich Text for misionessim, markdown for Historias.
- Split on headings, then pack paragraphs into chunks of **250–350 words** with **~40 words of overlap**. Never split mid-sentence.
- Each chunk keeps its `heading` (the nearest heading above it, if any).
- Embed `"{title}: {chunk text}"`. Store the chunk text **without** the prefix.
- Stable chunk id: `{site}:{slug}:{n}`.

### Embedding

- Workers AI REST API, using `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_AI_TOKEN` from `.env.local`. The token is scoped to Workers AI only.
- Batch the calls, stay within the model's per-request input limit, and retry on 429/5xx.
- L2-normalise the vectors.
- Log the total tokens embedded, so the cost of each run is visible.

### Output: R2 `misionessim-search/<site>/<version>/`

Nothing under `public/`, and nothing large in git.

```
docs.json    { version, model, site, generatedAt, docs: [{ id, url, canonical, title, description, image, date, site }] }
chunks.json  { chunks: [{ id, doc, n, heading, text, hash }] }   // array index = row in vectors.bin
vectors.bin  float32 little-endian, chunks.length × 1024, row-major
keyword.bin  prebuilt keyword index: postings, term frequencies, chunk lengths (search-worker/shared/keyword-index.ts)
```

Estimated size: ~10–11k chunks, so `vectors.bin` is ~45 MB and `chunks.json` ~20 MB across both sites. With 3 versions kept, that's well under 1 GB in R2.

## 2. Worker

**Bindings:** `AI`, `DB` (D1), a Rate Limiting binding, `INDEX` (R2 bucket `misionessim-search`: indexes and monthly exports), and Cron Triggers.
**Vars:** `SITES=sim,historias`, `ALLOWED_ORIGINS`, `MIN_SCORE=0.55`, `TIER4_MAX_TERMS=3`, `W_BM25=0.5`, `W_SEM=0.5`, `DUP_COS=0.97`, `MAX_RESULTS=10`, `DAILY_CAP=1000`, `LOG_SEARCHES` (`"false"` on the dev Worker), `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`. The Worker has no secrets.
There is no `ADMIN_TOKEN`: the admin routes sit behind Cloudflare Access (§5).

### Loading the indexes

- For each site, read `<site>/current.json` from the R2 binding, then that version's three files. Reads go through the binding, not over HTTP, and don't touch Vercel.
- Wrap `vectors.bin` as a `Float32Array` over the `ArrayBuffer`, with no copy and no base64.
- Build the keyword index (below) once.
- Keep everything in module scope.
- At most once every 5 minutes, re-read `current.json`. If the version changed, reload that site. A newly uploaded index goes live within minutes, with no Worker redeploy.
- If one site's files fail to load, search the other site and log a warning.
- Memory budget: Workers allow 128 MB per instance on every plan. Vectors plus chunk text plus the keyword index come to roughly 75–85 MB. Measure this with real data in step 3 of the work order, before building on it. If it's tight, use float16 vectors or load chunk text only for the hits.

### Keyword index (exact matches)

- Normalise: lowercase, strip accents (`misión` → `mision`), and collapse punctuation.
- Build an inverted index of chunk tokens, for BM25 scoring, and of title tokens.
- A Spanish stopword list (`de`, `la`, `que`, `el`, `en`, `y`, …) is ignored when a tier requires all query words to match. Stopwords still count inside phrase matches.

### `POST /api/search`

Request: `{ q: string, site: "sim" | "historias", scope?: "all" | "sim" | "historias" }`.

- `site` is the site the search came from. It is logged but doesn't affect ranking.
- `scope` is the visitor's site filter; the default is `"all"`. A scoped search only scores that site's chunks, so it's also cheaper. Ranking within the scope follows the same rules.

1. **Validate:** trim and collapse whitespace; length must be 2–200 characters, otherwise return 400.
2. **Guardrails:**
   - Rate limit: 20 requests/min per IP via the Rate Limiting binding. The IP is never stored.
   - Daily cap: `SELECT COUNT(*) FROM searches WHERE ts >= <UTC midnight>`. At or above `DAILY_CAP`, return 503. D1 is used instead of KV because KV's free tier allows only 1,000 writes/day and KV counters aren't atomic.
   - CORS allowlist: `https://misionessim.org`, `https://www.misionessim.org`, `https://historias.misionessim.org`, plus `http://localhost:3000` in dev only.
3. **Parse the query:** text in `"double quotes"` is a phrase that must match. Other words are terms.
4. **Run keyword and semantic search together:**
   - BM25 over the chunks.
   - Embed the query with `env.AI.run('@cf/baai/bge-m3', { text: [q] })`, normalise it, and take the dot product against every chunk.
5. **Assign each doc its best tier.** Lower tier numbers always rank first:

   | Tier | Rule |
   |---|---|
   | 1 | Exact phrase in the title |
   | 2 | All query terms in the title |
   | 3 | Exact phrase in the body |
   | 4 | All query terms in the body, for queries of up to `TIER4_MAX_TERMS` (3) content words |
   | 5 | Meaning only: semantic score ≥ `MIN_SCORE` (0.55) |

   - Longer questions skip tier 4. A page that merely contains all six words of «cómo recaudar fondos para ir a la misión» shouldn't outrank a better answer, so those pages compete in tier 5 on their combined score, with their keyword score still counting.
   - `MIN_SCORE` was tuned on the eval: 0.55 gave junk like "cats" no results, but it also dropped real matches for English words such as "disability", whose Spanish posts score 0.51–0.56. So it went back to 0.5. On 2026-12-19 David ruled English queries out of scope and asked for no results on junk, so it is 0.55 again (the offline eval showed no change for any scored query). Misspellings score about the same as junk and aren't corrected.

   - If the query has quotes, only tiers 1 and 3 qualify. No meaning-only results are added.
   - For a one-word query, "phrase" and "all terms" are the same thing.
6. **Order within a tier:** by a combined score, `0.5 × normalised BM25 + 0.5 × semantic` (tune the weights with the eval). Scores within `0.01` of each other count as a tie, and ties go to the **newer** doc.
7. **Dedupe** (within the scope: when the filter is on one site, a duplicate on the other site was never a candidate, so the in-scope copy is shown):
   - Two results are duplicates if they share a canonical URL, have the same normalised title, or their chunk-0 vectors have a cosine ≥ `0.97` (tune this).
   - Keep the doc whose `url` equals the canonical. Otherwise keep the **newer** one.
   - The five misionessim posts known to duplicate Historias stories (see `project-historias-crosslinks` in memory) are the test cases.
8. **Passage:**
   - For tiers 1–4, take the best keyword-matching chunk. For tier 5, take the best semantic chunk.
   - Cut a window of about 200 characters, starting at a sentence boundary and centred on the first matched term.
   - Return the matched-term offsets so the UI can highlight them. The UI escapes the text; the Worker never sends HTML.
9. **Return** at most 10 results:

```json
{ "searchId": "uuid", "results": [{
  "url": "", "title": "", "image": "", "site": "sim", "date": "2025-10-01",
  "passage": { "text": "…", "highlights": [[12, 19]], "heading": "…" },
  "tier": 2, "score": 0.71
}] }
```

10. **Log** the row (§3).

### `POST /api/click`

- Body: `{ searchId, url, rank }`, sent with `navigator.sendBeacon` as **`text/plain`**. JSON would need a CORS preflight, which beacons can't do.
- The Worker parses the body as JSON, checks the `searchId` exists and the `url` is on an allowed host, then inserts a row into `clicks`.

## 3. Logging (D1)

```sql
CREATE TABLE searches (
  id TEXT PRIMARY KEY,          -- uuid
  ts INTEGER NOT NULL,          -- unix ms
  site TEXT NOT NULL,           -- site searched from: 'sim' | 'historias'
  scope TEXT NOT NULL DEFAULT 'all', -- site filter: 'all' | 'sim' | 'historias'
  query TEXT NOT NULL,
  result_count INTEGER NOT NULL,
  top_tier INTEGER,             -- best tier returned (1–5); NULL when there are no results
  top_url TEXT
);
CREATE INDEX idx_searches_ts ON searches(ts);

CREATE TABLE clicks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  search_id TEXT NOT NULL REFERENCES searches(id),
  ts INTEGER NOT NULL,
  url TEXT NOT NULL,
  rank INTEGER NOT NULL
);
CREATE INDEX idx_clicks_search ON clicks(search_id);
```

No IP, user agent or user identifier is stored.

**Daily cron:** delete `clicks` and `searches` rows older than 180 days.

## 4. Frontend (both sites)

- Same component in both repos: `/buscar/` page plus the existing header entry point.
- Reads `?q=` and `?sitio=` and updates the URL on submit. `noindex`, and not in the sitemap.
- **Site filter:** a small three-way control under the input: «Todos · Misiones SIM · Historias».
  - Default «Todos» on both sites.
  - Kept in the URL as `?sitio=sim` or `?sitio=historias`; omitted for Todos, so shared links keep the filter.
  - Changing it re-runs the current query, which is logged as a new search with its scope.
  - A radio group (`role="radiogroup"`), keyboard-operable.
- **Search on submit only**, not as you type. Each query costs a model call.
- **Result card:**
  - Lazy-loaded 16:9 thumbnail with `width`/`height` set.
  - Title as the link.
  - Passage with the matched terms in `<mark>`, clamped to 3 lines.
  - Heading of the matched section, if any, in small text above the passage.
  - Date.
  - **Very small** site badge ("SIM" / "Historias").
- **States (Spanish):**
  - Loading: «Buscando…»
  - No results: «No se encontraron resultados para «{q}».»
  - Error or over the cap: «La búsqueda no está disponible en este momento. Inténtalo más tarde.»
- **On click:** `navigator.sendBeacon(`${NEXT_PUBLIC_SEARCH_API}/api/click`, new Blob([json], { type: "text/plain" }))`, then let the browser navigate normally.
- **Accessibility:** labelled input, results in a list, and the result count announced through `aria-live`.
- No new runtime dependencies. Removing transformers.js makes the Historias bundle smaller.

## 5. Dashboard and monthly log

- **`/admin` on the Worker:** a small server-rendered HTML page, no framework. It shows for a chosen month:
  - total searches, broken down by site searched from and by filter (scope)
  - top 50 queries
  - zero-result queries
  - click-through rate
  - most-clicked results
  - share of searches by top tier
- **`GET /admin/export.csv?from=&to=`:** searches left-joined with their first click.
- **Access:** protected by **Cloudflare Access**, limited to David's email (one-time PIN login; free for up to 50 users). Nothing admin-related is reachable without it.
- **Monthly log:** a cron on the 1st of each month writes the previous month's CSV to R2 as `exports/YYYY-MM.csv`. The dashboard lists the files for download.

## 6. Privacy policy

Add this to `/privacidad/` on both sites, adjusting to each policy's tone. On Historias, keep (or add) a sentence saying search queries and clicks also go to PostHog, its existing analytics tool.

> **Búsquedas en el sitio.** Cuando usas el buscador guardamos el texto de la búsqueda, la fecha y hora, el sitio desde el que buscaste, el número de resultados y el resultado en el que hiciste clic. No guardamos tu dirección IP ni otros datos de tu dispositivo. Te pedimos no escribir datos personales en el buscador. Usamos esta información solo para mejorar el contenido y el buscador, y la eliminamos automáticamente después de 6 meses.

## 7. Evaluation

- **`search-eval.json`:** 15–20 real Spanish queries with 1–3 expected URLs each. David supplies these.
  - Include **names and places** (a person, a people group such as "fulani", a country).
  - Include at least one **quoted phrase**.
  - Include one known **duplicate** pair, to check dedupe.
  - Start the file with 3 placeholders.
- **`search-worker/eval/run.ts`:** runs the queries against the dev Worker (not logged) or production and reports hit@1, hit@3, hit@10 and MRR, plus a per-query table.
- **`search-worker/eval/offline.ts`:** runs the Worker's own ranking over local copies of the indexes across a grid of settings, with no requests to the Worker.
- **Result (2026-11-29, 25 queries):** the right page is in the top 3 for every scored query, it's first for 83%, and MRR is 0.90. Light plural stemming was tried and dropped: it lowered MRR and made "cats" match "cat".

## 8. Order of work

1. Scaffold `search-worker/`: create the R2 bucket and D1 database, and exclude the folder from the root TS/ESLint config. Write the shared chunking and language-filter module in `search-worker/shared/`, with unit tests.
2. Build the misionessim index from `content-snapshot/`, upload it to R2 and inspect the output.
3. Build the Historias index with the copied module and upload it. **Load both into a local Worker (`wrangler dev`) and measure memory.**
4. Worker: D1 migrations, `/api/search` (tiers, dedupe, passages), guardrails, CORS. Deploy to `search.misionessim.org`.
5. misionessim `/buscar/` rewrite; remove Pagefind.
6. Historias `/buscar/` rewrite; remove the e5 search, and re-point the PostHog search events at the new results.
7. `/api/click`, the retention cron, `/admin` with Cloudflare Access, and the monthly R2 export.
8. Eval script, then tune.
9. Privacy text on both sites, and a README in `search-worker/` covering setup, secrets, rebuilding an index and querying D1.

## 9. Ready for RAG later

- Chunk text, headings and stable chunk ids are already in `chunks.json`.
- A future `POST /api/ask` can reuse the retrieval steps, send the top 5–8 passages to a model, stream the answer and cite the URLs.
- It would need its own daily cap and its own privacy text. Nothing else in V1 needs to change.

## Secrets and config

| Where | Name | Purpose |
|---|---|---|
| `.env.local` (both repos, not Vercel) | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN` | Embedding at index build |
| `.env.local` (both repos, not Vercel) | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Upload the index. The R2 API token is scoped to the `misionessim-search` bucket, read/write. |
| Vercel (both) | `NEXT_PUBLIC_SEARCH_API` | `https://search.misionessim.org` |
| Worker vars | `SITES`, `ALLOWED_ORIGINS`, `MIN_SCORE`, `TIER4_MAX_TERMS`, `W_BM25`/`W_SEM`, `DUP_COS`, `MAX_RESULTS`, `DAILY_CAP`, `LOG_SEARCHES`, `ACCESS_*` | Config (see `search-worker/README.md`) |
| Cloudflare Access | Policy: David's email | Protects `/admin*` |

## Cost

- Workers Paid: $5/month.
- At ~100 searches/month, query embeddings stay inside Workers AI's free daily allowance.
- On Paid, usage **beyond** the allowance is billed, not refused. `DAILY_CAP` bounds query costs. A full re-index is the largest single expense, and the build logs its token count.
- **R2** is billed separately from Workers Paid, but this use fits its free tier: 10 GB stored, 1M writes and 10M reads a month, and no egress fees. The indexes plus 3 kept versions come to well under 1 GB. Index uploads are a handful of writes per run. Worker reads happen only on a cold start or a version change.
- D1, Access and request volumes are far inside their included allowances.
- Check current R2, D1 and Workers AI pricing when setting up the account.

## Separate housekeeping (not V1 code)

**Retire Algolia.** The two Algolia webhooks in the Contentful space belong to mi-movilicemos. Both have been failing (HTTP 500) since at least September, and mi-movilicemos' `src/` doesn't use Algolia. To retire it:

1. Delete the two webhooks in Contentful.
2. Delete the Algolia application.
3. Remove any `ALGOLIA_*` variables.

Confirm before deleting anything.

## Decisions log

- **2026-11-26:** scope is Misiones SIM + Historias, Spanish only, blog posts/stories and revista editions (editions by their own text only). Ranking is pure relevance, newer first on ties, fixed 10 results; duplicates keep the canonical URL, then the newer doc. Pagefind and the e5 search are retired, with no fallback. Workers Paid.
- **2026-11-27:** visitors can filter results by site (Todos / Misiones SIM / Historias), defaulting to Todos.
- **2026-11-26:** the Worker lives in `search-worker/` in this repo. Indexes are stored on R2, not in git. D1 and `/admin` are the source of truth for search data; Historias also keeps its PostHog search events.

- **2026-11-29:** ranking tuned with the eval (§2, §7). Results show how they matched: «Muy relevante» (tiers 1–3), «Relevante» (tier 4) or «Relacionado» (tier 5, lighter). Loosely related results may show, and so may near-duplicates such as the two «¿Quiénes son los fulani?» pages. English queries are out of scope, though single English words often find related posts by meaning.

## Open questions

None blocking. David to confirm the five eval expectations marked `addedAfterReview` in `search-worker/eval/search-eval.json`.
