# search-worker: search.misionessim.org

One search across **misionessim.org** and **historias.misionessim.org**, as a Cloudflare Worker (Workers Paid). Design: [`docs/search-spec.md`](../docs/search-spec.md). Build log: [`docs/search-plan.md`](../docs/search-plan.md) and `docs/PROGRESS.md`.

| Route | What |
|---|---|
| `POST /api/search` | `{ q, site, scope? }` → up to 10 ranked results, logged to D1 (no IP) |
| `POST /api/click` | `{ searchId, url, rank }` as `text/plain` (sendBeacon); always 204 |
| `GET /health` | loaded index versions and sizes |
| `GET /admin` | monthly report, CSV exports. **Cloudflare Access only** |
| cron `17 3 * * *` | delete log rows older than 180 days |
| cron `0 6 1 * *` | write last month's CSV to R2 `exports/YYYY-MM.csv` |

Bindings: Workers AI (`@cf/baai/bge-m3`), D1 `misionessim-search`, R2 `misionessim-search` (indexes and exports), and a rate limit of 20/min per IP. Config is in `wrangler.toml`.

## How it works

1. **Index build (on David's machine).** Each site's script collects its pages (misionessim from the Contentful sync, Historias from its sitemap), splits them into chunks, and embeds new or changed chunks with Workers AI. It uploads `docs.json`, `chunks.json`, `vectors.bin` and `keyword.bin` to R2 under `<site>/<version>/`, then moves `<site>/current.json` to point at it.
2. **Worker load.** On a cold start the Worker reads each site's current index from R2 into memory and checks `current.json` again every 5 minutes.
3. **Query.** The Worker embeds the query (bge-m3) and scores every chunk by meaning and by keyword (BM25). It ranks pages by tier (`src/rank.ts`):
   1. the exact phrase in the title
   2. every word in the title
   3. the exact phrase in the body
   4. every word on the page (queries of up to 3 words)
   5. meaning only, semantic score ≥ `MIN_SCORE`

   Within a tier it sorts by 0.5 × keyword + 0.5 × meaning, newer first on near ties. It removes duplicates and returns 10 results.
4. **Log.** It logs each search and click to D1 with no IP. `/admin` reads the log, and the crons prune it and export it.

The sites only call `POST /api/search` and `/api/click`. They hold no secrets.

## Secrets and config

| Where | Name | Purpose |
|---|---|---|
| `.env.local` in both repos (never Vercel) | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN` | Embedding during the index build (Workers AI token) |
| `.env.local` in both repos (never Vercel) | `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Uploading the index. The R2 token is scoped to the `misionessim-search` bucket, read/write. |
| Vercel, both projects | `NEXT_PUBLIC_SEARCH_API` | Optional: `https://search.misionessim.org` is the default. Local dev uses the dev Worker via `.env.development.local`. |
| `wrangler.toml` `[vars]` | `SITES`, `ALLOWED_ORIGINS`, `MIN_SCORE` (0.55), `TIER4_MAX_TERMS` (3), `W_BM25`/`W_SEM` (0.5/0.5), `DUP_COS` (0.97), `MAX_RESULTS` (10), `DAILY_CAP` (1000), `LOG_SEARCHES` | Ranking and limits. None are secret. Change a value, then deploy. |
| `wrangler.toml` `[vars]` | `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` | Verifying Cloudflare Access tokens on `/admin` (not secret) |
| Cloudflare Access | Policy: David's email | Protects `/admin` and `/admin/*` |

The Worker has no secrets of its own: AI, D1 and R2 are bindings.

## First-time setup (P0, already done)

The Workers Paid plan, the D1 database `misionessim-search`, the R2 bucket `misionessim-search`, the custom domain `search.misionessim.org`, and the two tokens above in each repo's `.env.local`. For a fresh account, see `docs/search-plan.md` § P0.

## Deploying

```bash
cd search-worker
npx wrangler deploy              # production: search.misionessim.org
npx wrangler deploy --env dev    # dev copy, for local development of the sites
```

- **Production** answers only on `search.misionessim.org` (workers.dev is off). CORS allows the three live origins.
- **Dev** (`misionessim-search-dev.<account>.workers.dev`) uses the same indexes. It also allows `localhost:3000–3002`, writes **nothing** to the log (`LOG_SEARCHES = "false"`), runs no crons, and its `/admin` is closed. Point a site at it with `NEXT_PUBLIC_SEARCH_API=…` in that site's **`.env.development.local`**. Don't use `.env.local`: production builds read it.
- Roll back a bad deploy with `npx wrangler rollback`.

## Rebuilding the indexes

The Worker reads each site's index from R2 through `<site>/current.json` and picks up a new version within 5 minutes. No redeploy is needed.

| Site | Command | When |
|---|---|---|
| misionessim | `yarn sync:contentful`, then `yarn build:search-index` (repo root) | after publishing in Contentful |
| Historias | `yarn build:search-index:cf` (in `~/websites/historias.misionessim.org`) | after a crawl run |

- Only new or changed chunks are embedded.
- Commit `search-index-manifest.json` afterwards. Each site's `prebuild` warns when it's stale.
- **Rolling back an index:** `current.json` lists `previous` versions. Point `version` at one of them in R2 (dashboard or `wrangler r2 object put`).
- The shared code in `shared/` and `scripts/search/{workers-ai,r2,publish-index}.ts` is copied into Historias with `bash scripts/search/copy-to-historias.sh`. Edit it here, re-run the script, and commit both repos.

## Admin: Cloudflare Access setup (once)

`/admin` stays closed (403 «El panel aún no está configurado») until steps 1–3 are done. The Worker also verifies the Access token itself (`src/access.ts`), so `/admin` can't be reached around Access.

1. **Create the Access application.** Go to Cloudflare dashboard → **Zero Trust** → **Access** → **Applications** → **Add an application** → **Self-hosted**.
   - **Name:** `Búsquedas · admin`. **Session duration:** 24 hours.
   - **Public hostnames:** add two, both on domain `search.misionessim.org`: one with path `admin` and one with path `admin/*`.
   - **Policy:** Action **Allow**; Include → **Emails** → your email address.
   - **Login method:** **One-time PIN** (a code sent to that email).
   - Save.
2. **Copy two values:**
   - The application's **Application Audience (AUD) Tag**: open the application → **Overview**, or the "Basic information" panel.
   - Your **team domain**: Zero Trust → **Settings** → **Team name and domain**. It looks like `<team>.cloudflareaccess.com`.
3. **Put both in `wrangler.toml`** under `[vars]` as `ACCESS_TEAM_DOMAIN` and `ACCESS_AUD`, then run `npx wrangler deploy`. Neither value is secret.

Then open `https://search.misionessim.org/admin`, enter the emailed code, and the report loads.

## Migrations

The schema is in `migrations/` (`0001_init.sql`: `searches`, `clicks`). To add a change, write a new numbered file, then run:

```bash
npx wrangler d1 migrations apply misionessim-search --remote
```

Tests run every migration on a local SQLite copy, so a broken one fails `yarn test:unit`.

## Reading the dashboard

Open `https://search.misionessim.org/admin` (Access login). It shows one month at a time, with ← → to change month.

- **Totals:** searches, the share with a click, and searches per site. A low click share means people don't find what they want.
- **Búsquedas por día:** the daily volume.
- **Búsquedas más frecuentes:** what people look for. Check that the top result is right for the top 10.
- **Búsquedas sin resultados:** the most useful table. Each row is either a typo, an English word, or a topic the site doesn't cover yet. Add real ones to `eval/search-eval.json`.
- **Resultados más visitados:** the pages people open from search.
- **Mejor nivel de coincidencia:** the best tier of each search. Lots of «solo por significado» means queries rarely match words on the pages.
- **Filtro usado:** Todos, Misiones SIM or Historias.
- **Exportaciones mensuales:** the CSVs the monthly cron wrote to R2, plus a CSV for any month.

## Evaluation

`eval/search-eval.json` holds queries with the pages they should find. Run it after changing ranking settings:

```bash
npx tsx search-worker/eval/run.ts                                                     # live, dev Worker (not logged)
node --env-file=.env.local node_modules/.bin/tsx search-worker/eval/offline.ts      # offline, tries a grid of settings
```

Both run from the repo root. The offline run reads the local `.search-index/` copies, so rebuild the indexes first if they're old. Results from 2026-11-29: right page in the top 3 for every scored query, MRR 0.90.

## The search log (D1)

Each search logs: time, site searched from, filter, query, result count, best tier and top URL. Clicks log: search id, time, URL and rank. **No IP, user agent or identifier.** Rows are deleted after 180 days.

Handy console queries:

```bash
npx wrangler d1 execute misionessim-search --remote --command "<SQL>"
```

```sql
-- Top queries this month
SELECT lower(query) AS q, COUNT(*) AS n FROM searches
WHERE ts >= strftime('%s','now','start of month') * 1000 GROUP BY q ORDER BY n DESC LIMIT 50;

-- Recent zero-result queries
SELECT query, datetime(ts/1000,'unixepoch') AS utc FROM searches WHERE result_count = 0 ORDER BY ts DESC LIMIT 50;

-- Click-through rate, last 30 days
SELECT ROUND(100.0 * COUNT(DISTINCT c.search_id) / COUNT(DISTINCT s.id), 1) AS ctr_pct
FROM searches s LEFT JOIN clicks c ON c.search_id = s.id
WHERE s.ts >= (strftime('%s','now') - 30*86400) * 1000;
```

The dashboard's own queries are in `src/admin-queries.ts`.

## Tests

The Worker is tested from the repo root (`yarn test:unit`):
- `tests/unit/search-worker*.test.ts`, with in-memory R2/AI fakes and a `node:sqlite` D1 running `migrations/0001_init.sql` (`tests/unit/helpers/worker-bindings.ts`).
- Shared code: `search-worker/shared/*.test.ts`.
- Type-check the Worker on its own with `npx tsc --noEmit -p search-worker`.
