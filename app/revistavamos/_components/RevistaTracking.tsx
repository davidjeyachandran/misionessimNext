"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Sends GA4 events for clicks on an edition page, so we can see whether
 * readers go to the online articles or download the PDF.
 *
 * Elements opt in with `data-track="<event name>"` plus any
 * `data-track-<param>` attributes, which become event parameters
 * (`data-track-location="header"` → `location: "header"`). One delegated
 * listener keeps the page itself a server component.
 *
 * Events, each carrying `edition` (the revista slug):
 * - `revista_pdf_click`: `location` = cover | header | footer
 * - `revista_articles_jump`: the «Leer los artículos» button
 * - `revista_article_click`: `article` = the post slug
 *
 * gtag.js loads lazily after the window load event (see Analytics.tsx) and
 * not at all where NEXT_PUBLIC_GA_ID is unset, so a click before then, or in
 * local dev, is simply not counted.
 */
export function RevistaTracking({ edition }: { edition: string }) {
  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (typeof window.gtag !== "function") return;
      const target = e.target as Element | null;

      // Article cards come from the shared PostCard, so they are matched by
      // where they sit rather than tagged: any post link (not a category
      // link) inside the articles section.
      const card = target?.closest<HTMLAnchorElement>("#articulos a[href^='/blog/']");
      if (card && !card.pathname.startsWith("/blog/category/")) {
        const article = card.pathname.split("/").filter(Boolean).pop() ?? "";
        window.gtag("event", "revista_article_click", { edition, article });
        return;
      }

      const el = target?.closest<HTMLElement>("[data-track]");
      if (!el) return;
      const params: Record<string, string> = { edition };
      for (const [key, value] of Object.entries(el.dataset)) {
        // dataset turns data-track-location into trackLocation.
        if (key.startsWith("track") && key !== "track" && value) {
          params[key.charAt(5).toLowerCase() + key.slice(6)] = value;
        }
      }
      window.gtag("event", el.dataset.track, params);
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [edition]);

  return null;
}
