"use client";

import { useEffect } from "react";
import { track } from "../../lib/analytics-client";

/**
 * Sends a GA4 `page_not_found` event from the 404 page, carrying the path that
 * was requested and where the visitor came from. Without it a 404 is just a
 * `page_view` whose only distinguishing mark is the title, so broken inbound
 * links can't be listed or traced to the page that sends people to them.
 *
 * The 404 page is served at whatever URL was asked for, so
 * `location.pathname` is the missing path. `track` queues it after the
 * page's page_view, with its page parameters (content_group `otro`), for
 * gtag.js to send when it loads. Nothing is sent where NEXT_PUBLIC_GA_ID is
 * unset.
 */
export function NotFoundTracking() {
  useEffect(() => {
    track("page_not_found", {
      page_path: location.pathname + location.search,
      page_referrer: document.referrer,
    });
  }, []);

  return null;
}
