"use client";

import Script from "next/script";
import { SiteTracking } from "./SiteTracking";

/**
 * gtag.js, deferred until after the window `load` event.
 *
 * `@next/third-parties`' <GoogleAnalytics> gives next/script no `strategy`, so
 * it takes the `afterInteractive` default — and that emits a
 * `<link rel="preload" as="script">`. Chrome honours the preload as a *High*
 * priority fetch, so 188KB of gtag.js was being pulled down ahead of the 40KB
 * LCP hero image (which, lacking a priority hint, Chrome had ranked Low). On
 * an article page that was the single largest item on the network.
 *
 * `lazyOnload` is the one strategy next/script never preloads — its
 * `ReactDOM.preload` calls cover only `beforeInteractive` and
 * `afterInteractive` — and it waits for idle after load, which puts gtag.js
 * wholly outside the LCP window.
 *
 * SiteTracking defines `gtag`, queues `js`/`config` (with the subscriber ID)
 * and sends each page_view itself, including on SPA route changes, so that
 * every page_view carries its own page's parameters. gtag.js drains that
 * queue whenever it arrives. Enhanced measurement's "page changes based on
 * browser history events" must therefore be OFF in the property, or every
 * route change counts twice.
 */
export function Analytics({ gaId }: { gaId: string }) {
  return (
    <>
      <SiteTracking gaId={gaId} />
      <Script
        id="ga-loader"
        strategy="lazyOnload"
        src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`}
      />
    </>
  );
}
