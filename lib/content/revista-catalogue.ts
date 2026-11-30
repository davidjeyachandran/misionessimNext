export interface RevistaCatalogueEntry {
  id: string;
  slug: string;
  fecha: string;
}

export interface PublishedRevista<T extends RevistaCatalogueEntry> {
  entry: T;
  slug: string;
}

export function normalizeRevistaSlug(storedSlug: string): string {
  return (storedSlug ?? "").trim().replace(/^\/+|\/+$/g, "");
}

/**
 * Assigns one public slug to each edition. When historical records share a
 * stored slug, the newest edition keeps the base path and older editions use
 * their publication year as a suffix.
 */
export function buildRevistaCatalogue<T extends RevistaCatalogueEntry>(
  entries: readonly T[],
): PublishedRevista<T>[] {
  const taken = new Set<string>();

  return [...entries]
    .sort((a, b) => b.fecha.localeCompare(a.fecha))
    .map((entry) => {
      const base = normalizeRevistaSlug(entry.slug) || entry.id;
      let slug = base;
      if (taken.has(slug)) {
        const year = new Date(entry.fecha).getUTCFullYear();
        slug = `${base}-${year}`;
        let suffix = 2;
        while (taken.has(slug)) slug = `${base}-${year}-${suffix++}`;
      }
      taken.add(slug);
      return { entry, slug };
    });
}

/**
 * Whether an edition has reached its Fecha and may be listed. An edition can
 * be published in Contentful ahead of its month so its own page is reachable
 * by direct URL, but it stays off the listing, sitemap, search and prev/next
 * links until `now` reaches its Fecha. The site is static, so `now` is the
 * build time: an upcoming edition appears with the first deploy on or after
 * its Fecha. A missing or unreadable Fecha never hides an edition.
 */
export function isRevistaReleased(fecha: string, now: Date = new Date()): boolean {
  const at = Date.parse(fecha);
  return Number.isNaN(at) || at <= now.getTime();
}
