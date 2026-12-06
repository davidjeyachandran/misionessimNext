import type { ContentGroup } from "../../lib/analytics-page";

/**
 * What a page tells GA4 about itself beyond what its path says: the edition an
 * article or edition page belongs to, or that a 404 is a 404. Every other page
 * is described from its path alone (lib/analytics-page.ts).
 *
 * A hidden marker rather than a client component: SiteTracking reads it from
 * the DOM after each route change, before it sends that page's page_view, so
 * the page itself stays a server component and nothing extra hydrates.
 */
export function PageAnalytics({
  group,
  category,
  draft,
}: {
  group?: ContentGroup;
  category?: string | null;
  /** A draft preview: editors' clicks stay out of GA. */
  draft?: boolean;
}) {
  return (
    <span
      hidden
      data-analytics-page=""
      data-analytics-group={group}
      data-analytics-category={category ?? undefined}
      data-analytics-draft={draft ? "" : undefined}
    />
  );
}
