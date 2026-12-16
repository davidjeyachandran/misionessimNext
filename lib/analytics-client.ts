import { ANALYTICS_ENABLED, GA_MEASUREMENT_ID } from "./analytics";
import { journeyStep, JOURNEY_KEYS, leadFromThankYou } from "./analytics-journey";
import { eventParams, pageParams, type ContentGroup, type PageParams } from "./analytics-page";
import { liveHosts, resolveMid } from "./analytics-subscriber";

/**
 * The browser side of GA4 (see SiteTracking for the whole model): the gtag
 * queue, the subscriber ID and each route's page_view. Shared by SiteTracking
 * and `track()`, so whichever runs first on a page — SiteTracking's effect or
 * a page component's own event on mount, whose effects run first — the
 * dataLayer always reads config → page_view → events, each event with its
 * route's page parameters.
 * Browser only: call from effects and event handlers.
 */

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

// Module state: Strict Mode runs effects twice in development, and a
// configured tag or a sent page_view must not be repeated.
let configured = false;
let mid: string | null = null;
let lastPath: string | null = null;
let lastHref = "";
// The current route's parameters, added to every event (see eventParams).
let page: PageParams | null = null;

function gtag(...args: unknown[]) {
  window.gtag?.(...args);
}

function event(name: string, params: Record<string, string> = {}) {
  gtag("event", name, eventParams(page, params));
}

function session(key: string, value?: string): string | null {
  try {
    if (value === undefined) return window.sessionStorage.getItem(key);
    window.sessionStorage.setItem(key, value);
  } catch {
    // Blocked storage: no journey across pages, nothing else lost.
  }
  return null;
}

function configure() {
  if (configured) return;
  configured = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag =
    window.gtag ||
    function () {
      // gtag.js reads the `arguments` object itself, not an array.
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };

  if (liveHosts().includes(window.location.hostname)) {
    mid = resolveMid(window.location.search, () => window.localStorage);
  }
  gtag("js", new Date());
  if (mid) gtag("set", { user_id: mid });
  gtag("set", "user_properties", { subscriber: mid ? "si" : "no" });
  gtag("config", GA_MEASUREMENT_ID, { send_page_view: false });
}

function marker(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-analytics-page]");
}

/** page_view for the current route, with its parameters; once per path. */
export function pageView(): void {
  if (!ANALYTICS_ENABLED) return;
  configure();
  const path = window.location.pathname;
  if (path === lastPath) return;
  const first = lastPath === null;
  lastPath = path;

  const own = marker()?.dataset;
  page = pageParams(path, {
    group: (own?.analyticsGroup as ContentGroup | undefined) || undefined,
    category: own?.analyticsCategory,
  });
  event("page_view", {
    page_location: window.location.href,
    page_title: document.title,
    ...(first ? {} : { page_referrer: lastHref }),
  });
  lastHref = window.location.href;

  const step = journeyStep(
    { mission: session(JOURNEY_KEYS.mission), route: session(JOURNEY_KEYS.route) },
    page,
    path,
  );
  if (step.missionStepFrom !== null) event("mission_step", { step_from: step.missionStepFrom });
  session(JOURNEY_KEYS.mission, step.store.mission);
  session(JOURNEY_KEYS.route, step.store.route);

  // A no-JavaScript form post comes back to its thank-you page.
  if (first) {
    const lead = leadFromThankYou(path, document.referrer, window.location.host);
    if (lead) event("generate_lead", { lead_type: lead });
  }
}

/** The newsletter subscriber ID for this visit, once configured. */
export function subscriberId(): string | null {
  return mid;
}

/**
 * Sends a GA4 event, after this route's page_view and with its page
 * parameters. A no-op where NEXT_PUBLIC_GA_ID is unset. Before gtag.js has
 * loaded, it is queued.
 */
export function track(name: string, params: Record<string, string> = {}): void {
  if (!ANALYTICS_ENABLED || typeof window === "undefined") return;
  pageView();
  event(name, params);
}
