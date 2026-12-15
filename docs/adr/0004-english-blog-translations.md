# English blog: translated posts as files, one root layout per language, no redirects

Decided 2026-12-13/15. Audience: English speakers in English-speaking countries, possibly Africa.

## Decisions

- **Scope: blog posts only.** The magazine, its PDFs and every other page stay Spanish-only.
- **British spelling**, plain international English, single quotes. `hreflang="en"` (not en-US/en-GB) so one version serves every English-speaking country.
- **URLs:** Spanish stays unprefixed and unchanged. English posts live at `/en/blog/<yyyy-mm>/<same-slug>/`, so pairing an English post with its Spanish original needs no lookup table.
- **Storage: files, not Contentful.** `content-en/posts/<slug>.json`, written by `yarn translate:posts` (`scripts/translate-posts.ts`). Builds read them with no Contentful calls. A source hash lets `yarn translate:posts stale` list posts whose Spanish changed. An English post builds only while its Spanish original exists, and is listed only once it is released.
- **Rich text is translated as segments** (`lib/translation/segments.ts`): one per paragraph, heading or cell, with marks and links as tags. The English body is rebuilt from the Spanish structure, so images, tables and link targets can't drift.
- **One root layout per language:** `app/(es)/layout.tsx` and `app/(en)/layout.tsx`, both rendering `app/_components/RootShell.tsx`. `<html lang>` must be right in the prerendered HTML and a static layout can't read the URL. This needs `app/global-not-found.tsx` (`experimental.globalNotFound`) for unmatched URLs, which stays Spanish.
- **No automatic language redirects.** Google crawls mostly from the US without a language preference, redirects would need code on every request, and shared links would change language. Instead: hreflang pairs in page metadata and the sitemap, a "Read in English" link on translated Spanish posts, and a dismissible banner (`EnglishAvailable`) for visitors whose browser prefers English.

## Consequences

- Navigating between the Spanish site and the English blog is a full page load (different root layouts).
- English pages have no search, category or tag pages; links into Spanish pages carry `hreflang="es"`.
- A new route must go under `app/(es)/` (or `app/(en)/`), not straight under `app/`.
