"use client";

import { useEffect } from "react";

/**
 * Sends a GA4 `page_not_found` event from the 404 page, carrying the path that
 * was requested and where the visitor came from. Without it a 404 is just a
 * `page_view` whose only distinguishing mark is the title, so broken inbound
 * links can't be listed or traced to the page that sends people to them.
 *
 * Static export serves out/404.html at whatever URL was asked for, so
 * `location.pathname` is the missing path. gtag.js loads lazily after the
 * window load event (see Analytics.tsx), so this waits for `gtag` to exist
 * rather than firing on mount, when it would be lost. Nothing is sent where
 * NEXT_PUBLIC_GA_ID is unset.
 */
export function NotFoundTracking() {
  useEffect(() => {
    let tries = 0;
    const timer = window.setInterval(() => {
      if (typeof window.gtag === "function") {
        window.clearInterval(timer);
        window.gtag("event", "page_not_found", {
          page_path: location.pathname + location.search,
          page_referrer: document.referrer,
        });
      } else if (++tries > 60) {
        window.clearInterval(timer); // ~15s: analytics is off or blocked
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, []);

  return null;
}
