/**
 * Whether content dated `date` may be listed yet. Editions and their articles
 * can be published in Contentful ahead of their month so their own pages are
 * reachable by direct URL, but they stay off listings, the sitemap, search and
 * prev/next links until `now` reaches the date. The site is a static export,
 * so `now` is the build time: held-back content appears with the first deploy
 * on or after its date. A missing or unreadable date never hides anything.
 */
export function isReleased(date: string, now: Date = new Date()): boolean {
  const at = Date.parse(date);
  return Number.isNaN(at) || at <= now.getTime();
}
