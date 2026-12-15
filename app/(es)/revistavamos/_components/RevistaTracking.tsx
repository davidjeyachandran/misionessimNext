"use client";

import { useEffect } from "react";
import { track } from "../../../../lib/analytics-client";

/**
 * Sends `revista_article_click` (`edition`, `article` = the post slug) for
 * clicks on the article cards of an edition page, so we can see whether
 * readers go to the online articles or download the PDF.
 *
 * The page's other events are plain `data-track` attributes, sent by the
 * site-wide SiteTracking, each with `data-track-edition`:
 * - `revista_pdf_click`: `location` = cover | header | footer
 * - `revista_articles_jump`: the «Leer los artículos» button
 *
 * Nothing is sent where NEXT_PUBLIC_GA_ID is unset. Before gtag.js has
 * loaded, the event is queued (see SiteTracking).
 */
export function RevistaTracking({ edition }: { edition: string }) {
  useEffect(() => {
    function onClick(e: MouseEvent) {
      const target = e.target as Element | null;

      // Article cards come from the shared PostCard, so they are matched by
      // where they sit rather than tagged: any post link (not a category
      // link) inside the articles section.
      const card = target?.closest<HTMLAnchorElement>("#articulos a[href^='/blog/']");
      if (card && !card.pathname.startsWith("/blog/category/")) {
        const article = card.pathname.split("/").filter(Boolean).pop() ?? "";
        track("revista_article_click", { edition, article });
      }
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [edition]);

  return null;
}
