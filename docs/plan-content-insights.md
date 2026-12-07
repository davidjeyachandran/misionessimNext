# Plan: content insights in the admin

Status: draft, 2026-12-05 (revised the same day after a grilling session).
Not started. **Waits on new GA events**, which David is adding first (see
"Before P1").

## Goal

Give the editors (3 people to start with) a private page that tells them, each
week:

1. **Which posts need work**: posts that show up in Google search but don't get
   clicks, posts losing traffic, and posts readers leave quickly.
2. **Which posts are doing well and could do more**: posts that already have
   traffic, and the related content (adjacent content) to add around them so
   that traffic goes further. That content can be a new section, a follow-up
   post, internal links, or links to Historias.

Every flagged post links to its Contentful entry, so an editor can go from
"this needs work" to the editor in one click.

### Who uses it and how

- **Product manager and content person:** they edit posts. They get a
  **Monday email with 3 picks** for the week.
- **Director:** reads only. Opens the dashboard when they want to; no email.
- **3 picks a week, weighted toward strengthening good posts:** normally 2
  "Para ampliar" picks and 1 "Para mejorar" pick. If there aren't enough strong
  candidates, the remaining slot goes to the next pick from the other tab.
- **"Adjacent content" means both:** expanding the strong post itself (a new
  section) and writing a new follow-up post that links to it.
- **Only SIM blog posts and revista pages are edited.** Historias stories are
  translations of other agencies' work, so they are never changed or flagged
  for edits. They appear only as link targets.
- **No AI-generated content in the first build.** Editors write the changes
  themselves from the pick's reasons and queries. AI drafts are a later phase
  (see "Later").
- **Results are checked at 4, 8 and 12 weeks** after an edit is marked done,
  because search changes are slow.

## Decisions

- **It goes on the search Worker's `/admin`**, not on the Next.js site. That
  Worker already has a server runtime, D1, R2, crons, Workers AI and the search
  index (embeddings for every SIM post and Historias story), and Cloudflare
  Access already protects it. The Next.js site keeps serving fixed pages built
  in advance ([ADR 0001](adr/0001-mostly-static-site-with-draft-mode.md)).
- **Login is passwordless, through Cloudflare Access with a one-time PIN.** An
  editor enters their email, Cloudflare sends them a code, and they're in. The
  allow list is the 3 editors' emails. Access is free for up to 50 users. No
  passwords, no login code of our own, and no tables for users or sessions. The
  Worker already checks the Access JWT and refuses entry when it's missing
  (`search-worker/src/access.ts`). Today the Access app accepts only the
  Cloudflare-account login and allows only David, so P0 changes that app.
- **This sits alongside [ADR 0002](adr/0002-edit-link-without-site-login.md),
  it doesn't replace it.** The public site still has no login, and `?edit`
  stays as it is. The admin is a separate, Access-protected tool on
  `search.misionessim.org`. Record that in a new ADR 0003.
- **Google data is pulled once a week by a cron, not on every page view.**
  Pages read only from D1, so they load quickly and Google API quotas don't
  matter.
- **Thresholds are relative, not fixed numbers.** Traffic per post is low, so
  "bottom 20% of CTR among posts with ≥ 100 impressions" works better than
  "CTR < 2%".
- **Exclude bot traffic from the GA rates.** About 25% of GA "direct" sessions
  come from one bot (Singapore/China, Windows Chrome, 1280×1200, 0%
  engagement). Filter it out in the GA query, or the engagement numbers are
  wrong.

## Data sources

| Source | What we take, per post URL | How |
|---|---|---|
| Search Console (`sc-domain:misionessim.org`) | impressions, clicks, CTR, average position; top queries per page (query × page) | Search Analytics API, weekly, last 28 days and the 28 days before. Data runs ~3 days behind. |
| GA4 (property 356627458) | views, users, engagement rate, average engagement time, sessions that start on the page, key events per page (once the new events exist) | Data API `runReport`, same windows, with the bot filtered out |
| Search index on R2 (`sim`, `historias`) | title, date, description, and passage embeddings for every post and story | Already loaded in the Worker (`indexes.ts`) |
| Site search log in D1 | searches with no results, and searches where nobody clicked a result | Already there (`searches`, `clicks`) |
| Content snapshot (`content-snapshot/posts`) | Contentful entry id, category, tags, word count, internal links out of the post | Exported to R2 when the index is built |

**Google credentials.** The Worker signs a JWT for a service account with
WebCrypto (RS256) and exchanges it for an access token. The key goes in a Worker
secret (`GOOGLE_SA_KEY`). Use the **existing service account** (the one
behind `.notes/ga-export.py` and `.notes/gsc-export.py`): it already has
Viewer on the GA property and access to Search Console. Only its read-only
scopes are requested.

## What the page shows

Spanish UI, in the same style as the search report. Three tabs and a page per
post.

### 1. Para mejorar (needs work)

Each post gets a reason and a suggested action:

| Signal | Rule (starting point, tune in P3) | Suggested action |
|---|---|---|
| Seen but not clicked | ≥ 100 impressions in 28 days, CTR in the bottom 20%, position ≤ 20 | Rewrite the title and meta description; show the top queries |
| Close to page one | Average position 8–20 on a query with ≥ 50 impressions | Strengthen the section that answers that query, and add internal links to the post |
| Losing traffic | Clicks or views down ≥ 40% compared with the previous 28 days (minimum volume applies) | Check what changed; refresh the date and the content |
| Readers leave | Engagement rate in the bottom 20% of posts with ≥ 50 views | Check the opening, images and length |
| Isolated | No internal links pointing to it, and few from it | Link it from 2–3 related posts (suggestions from the embeddings) |
| Thin | Under 300 words with impressions | Expand it, or merge it into a stronger post |

### 2. Para ampliar (doing well: adjacent content)

The top posts (top 20% by clicks + views, or rising), each with suggestions:

- **Queries it almost covers.** Search Console queries where the post shows up
  but the query's main words aren't in the post (title, headings, body), so the
  post ranks without really answering. → *Add a section* or *write a follow-up
  post*.
- **Related SIM posts it doesn't link to.** Closest neighbours by embedding that
  the post doesn't link to and that don't link to it. → *Add links both ways*.
- **Related Historias stories.** Stories with similarity ≥ 0.25 (the threshold
  from the September cross-link analysis). → *Add a "Historias relacionadas"
  link*. Flag the 5 posts that are duplicates of a story, rather than suggesting
  links for them.
- **Unmet searches on the same topic.** Site searches with no results or no
  clicks whose embedding is close to the post. → *A new post that readers are
  already looking for*.
- **Series candidates.** A cluster of 3 or more well-performing posts on one
  topic (e.g. budismo, Ébola/Liberia). → *A hub page or a series*.

### 3. Huecos de contenido (content gaps)

Topics people want that no post covers:
- Site searches with no results or no clicks, grouped by topic.
- Search Console queries where the site ranks only on page 2–3 and no post
  matches well.

Each topic gets a "Nuevo artículo" link (same target as the editor header).

### Esta semana (the 3 picks)

The dashboard's first screen: this week's 3 picks, the same ones as in the
email. Each shows why it was picked, what to do, and the queries behind it. Picks stay
until marked *Hecho* or *Descartar*; an untouched pick carries over to the
next week and takes one of its 3 slots.

Pick score: a strong post's score is its clicks × the size of the opportunity
(impressions on queries it almost covers, plus unmet site searches nearby). A
weak post's score is impressions lost to the problem. A post edited in the last
12 weeks isn't picked again.

### Results

When a pick is marked *Hecho*, store the date and the post's clicks and
impressions for the 4 weeks before. At 4, 8 and 12 weeks, compare the same
4-week window, and show the change on the post page and in a "Resultados" list
(also in the Monday email once a check is due). Search clicks are the measure
of success; GA views are shown alongside.

### Post page

`/admin/post?url=…` shows, for one post: a trend line for clicks, impressions
and views (12 weeks), its top queries with position and CTR, every flag that
applies, the suggestions, and links to *Editar en Contentful* and to the live
post.

## Storage (D1, migration `0002_insights.sql`)

```sql
-- One row per URL per weekly snapshot.
CREATE TABLE page_stats (
  week TEXT NOT NULL,          -- ISO week of the pull, e.g. 2026-W49
  url TEXT NOT NULL,           -- canonical, trailing slash
  gsc_clicks INTEGER, gsc_impressions INTEGER, gsc_position REAL,
  ga_views INTEGER, ga_users INTEGER, ga_engagement REAL, ga_engaged_secs REAL,
  prev_gsc_clicks INTEGER, prev_ga_views INTEGER,
  PRIMARY KEY (week, url)
);
CREATE TABLE page_queries (
  week TEXT NOT NULL, url TEXT NOT NULL, query TEXT NOT NULL,
  clicks INTEGER, impressions INTEGER, position REAL,
  PRIMARY KEY (week, url, query)
);
-- Computed after each pull; the page reads only this.
CREATE TABLE page_flags (
  week TEXT NOT NULL, url TEXT NOT NULL,
  kind TEXT NOT NULL,          -- 'low_ctr' | 'striking' | 'declining' | 'low_engagement' | 'orphan' | 'thin' | 'winner'
  score REAL, detail TEXT,     -- JSON: queries, neighbours, numbers behind the flag
  PRIMARY KEY (week, url, kind)
);
CREATE TABLE flag_status (     -- editors mark a suggestion done or dismissed
  url TEXT NOT NULL, kind TEXT NOT NULL,
  status TEXT NOT NULL,        -- 'done' | 'dismissed'
  by TEXT NOT NULL,            -- email from the Access JWT
  ts INTEGER NOT NULL,
  baseline TEXT,               -- JSON: clicks/impressions for the 4 weeks before 'done'
  PRIMARY KEY (url, kind)
);
CREATE TABLE picks (           -- the weekly 3
  week TEXT NOT NULL, slot INTEGER NOT NULL,
  url TEXT NOT NULL, kind TEXT NOT NULL,   -- 'expand' | 'follow_up' | 'fix'
  reason TEXT NOT NULL,        -- JSON: numbers and queries behind the pick
  PRIMARY KEY (week, slot)
);
CREATE TABLE result_checks (   -- 4, 8 and 12 weeks after 'done'
  url TEXT NOT NULL, kind TEXT NOT NULL, weeks INTEGER NOT NULL,
  clicks INTEGER, impressions INTEGER, views INTEGER,
  PRIMARY KEY (url, kind, weeks)
);
```

Keep 26 weeks of stats (picks and results are kept); the daily retention cron deletes older rows. Size: ~1,200 URLs ×
26 weeks, plus queries, which is well within D1 limits.

## Phases

Each phase ends in one commit on `main` (not pushed; David pushes).

**P0: Passwordless login for the 3 editors (dashboard work, no code)**
- In Cloudflare Zero Trust: add the **One-time PIN** login method. Change the
  `search.misionessim.org/admin*` app's policy to *Include → Emails* with the 3
  editors' emails. Keep the Cloudflare-account login for David if wanted.
- Set the session length (e.g. 30 days) so editors don't get a code on every
  visit.
- Write ADR 0003 (an admin behind Access is separate from the site, which has
  no login), and update the "Editor" entry in `CONTEXT.md`.
- Check: each editor gets a code, signs in, and sees the current search report.
  An email that isn't on the list gets no code.

**Before P1: new GA events (David)**
- David adds the new GA events and marks the important ones as key events.
  Then P1 pulls `keyEvents` per page alongside views, so a post that leads to
  contact, PDF downloads or shares counts as "doing well" even with modest
  clicks. Search clicks stay the main measure.
- Check: the events show in GA4 for at least a week, so P1's first pull has
  data.

**P1: Weekly Google pull**
- `src/google.ts`: service-account JWT → token, plus GSC `searchAnalytics.query`
  and GA4 `runReport` with paging and the bot filter. Unit tests with fake
  `fetch`.
- `src/insights-pull.ts` on a new cron (`0 5 * * 1`, Mondays) writes
  `page_stats` and `page_queries`. Normalise URLs to canonical with a trailing
  slash. Keep only `/blog/…` and `/revistavamos/…` pages.
- Check: run it once by hand (`wrangler dev --test-scheduled`, then a deploy and
  a manual trigger); row counts are close to the `.notes/ga` and `.notes/gsc`
  exports for the same window.

**P2: Post facts in R2**
- In the index build (`yarn` script that uploads the `sim` index), also write
  `sim/post-facts.json`: url → entry id, category, tags, word count, internal
  links out. Compute links in to each post from that.
- Check: `post-facts.json` covers every URL in the sim `docs.json`.

**P3: Flags**
- `src/insights-flags.ts` turns the week's stats, facts and embeddings into
  `page_flags`. Pure functions, fully unit tested with small fixtures. Write
  `winner` suggestions (missing queries, unlinked neighbours, Historias matches,
  unmet searches) into `detail`.
- Tune thresholds on real data: target about 15–30 posts per tab, not 300.
- Check: spot-check 10 flags by hand against GSC/GA; record what was tuned in
  PROGRESS.

**P4: Admin pages and weekly picks**
- Pick the weekly 3 (2 expand, 1 fix by default) into `picks` after the flags.
- Add "Esta semana", "Para mejorar", "Para ampliar", "Huecos" and "Resultados"
  to `/admin`, plus the post page: server-rendered HTML in the same style as
  the search report. Link every post to `app.contentful.com/…/entries/<id>`.
- *Hecho* / *Descartar* buttons (a POST to `/admin/flag`, which records the
  editor's email from the JWT and, for *Hecho*, the 4-week baseline). Dismissed
  flags stay hidden until the rule fires again 8 weeks later.
- Check: Vitest for picking, rendering and the POST; open each tab signed in,
  and confirm the page returns 403 without a JWT.

**P5: Monday email**
- After the Monday pull and picks, email the product manager and the content
  person: the 3 picks (title, why, what to do, link to the dashboard) and any
  results checks that came due. The director gets no email.
- Sender: Resend (the key slot is already in `.env.example`) with a verified
  `misionessim.org` sending domain.
- Check: a test send to David first; then the two editors.

**P6: Results checks**
- Daily cron step: for each done pick, when 4, 8 or 12 weeks have passed, write
  `result_checks` from `page_stats`.
- Check: unit tests with fixture weeks; the post page shows the before/after.

## Later (not in the first build)

**AI drafts and Crear en Contentful.** Once the picks are in use:
- Draft the 3 picks after each pull: a new section for a strong post, an
  outline and first draft for a follow-up post, or a new title and meta
  description for a weak one. Match the voice of the 3 most recent blog posts.
  Spanish only.
- Drafts stay in the dashboard; editors use, edit or ignore them.
- *Crear en Contentful* creates an unpublished Blog post entry for a follow-up
  (Management API). For an expansion it copies the text and opens the entry,
  so a draft never overwrites a colleague's edits.
- Needs a Claude API key with a spending cap, a `drafts` table, and a
  Contentful Management token for the Worker.

## Open questions

1. **Emails:** the content editor's and product manager's are recorded in
   `.notes/content-insights-editors.md` (kept out of git; this repo is
   public). The director's is still to come (Access only, no email).
2. **Which GA events become key events**, once David has added them. They
   decide what "doing well" counts beyond search clicks.
