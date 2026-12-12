# Stay on Contentful for now, with a written fallback for when limits get close

Decided 2026-12-12. Compressing the VAMOS PDFs, together with the `CDN-Cache-Control` fixes from November, should keep the site inside Contentful's free-tier limits for months, possibly a year. Because the site is in active development, we are **not** making a large platform change now. This record is the plan for when the limits get close again, so that it does not turn into a scramble.

## Why we keep Contentful today

- Visitors make no Contentful API calls (ADR 0001), and builds stay well under the 100K monthly limit.
- The limit we keep hitting is **asset bandwidth** (50 GB a month), from PDFs and images proxied through Vercel. Vercel's edge cache is emptied on every deploy (see `docs/plan-contentful-usage.md` and PROGRESS 2026-11-09 and 2026-11-16).
- Editors (about 3, used to WordPress) create a VAMOS edition and upload its PDF on the same Contentful entry. Any replacement must keep that one-screen flow.

## Triggers to act

Do something when **either** of these happens:

- Asset bandwidth is over about 40 GB (80%) in a month, or Contentful sends its 85% warning.
- API calls go over about 80K in a month.

Also act if Contentful changes its free-tier terms or pricing.

## Step 1 when triggered: move files off Contentful, keep the CMS

This is the smallest change, and it fixes the meter that actually binds.

- Editors keep uploading PDFs, and the images inside posts, to Contentful exactly as now.
- A Contentful publish webhook calls a small Cloudflare Worker, which copies the asset into **Cloudflare R2**. R2 does not charge for downloads, and the files there survive Vercel deploys.
- The site builds PDF links (and the `/cdn/img` loader source) from the R2 copy rather than `ctfassets.net`. The generated `vercel.json` PDF rewrites point at R2.
- Each visitor download then reaches Contentful zero times, not once per deploy per region.

This also makes a later CMS move easier, because the files would already be off Contentful.

## Step 2 if Contentful itself has to go

| Option | For | Against |
|---|---|---|
| **Sanity** (preferred hosted) | Free tier larger than Contentful's (250K API, 1M CDN requests, 100 GB). The paid plan is about $15 per editor per month, and extra use is billed in small amounts with no plan-sized jump. | Content migration, a new editor UI to learn, and a rewrite of the data layer. |
| **Headless Drupal** (preferred self-run) | The team knows Drupal, and misionessim.org used to be Drupal. JSON:API is in core, and image styles handle resizing. No usage caps. | Hosting, security updates and core upgrades, which are the main thing we wanted to avoid. A managed host such as Pantheon reduces this but costs money. |

## Considered and rejected

- **Storyblok**: its free tier has a hard cap like Contentful's (100K requests, 100 GB) with no way to buy more, and the next plan is about $99 a month.
- **Markdown in the repo with a visual editor (TinaCMS and similar)**: no API limits, but too big a change for editors used to WordPress.
- **Headless WordPress**: familiar to editors, but we are shutting WordPress down, and it has the same upkeep cost as Drupal with less team experience.
- **Doing Step 1 now**: it is cheap, but we want to limit changes during active development. `docs/plan-contentful-usage.md` §3 shelved the same R2 mirror in August, when bandwidth was 3.88 GB. Bandwidth grew after WordPress stopped serving PDFs, so revisit it when a trigger fires.

## Consequences

- Someone needs to glance at Contentful usage (Settings → Usage) each month, or rely on Contentful's 85% email.
- Pricing figures above come from third-party write-ups in December 2026. Re-check the official pages before acting.
