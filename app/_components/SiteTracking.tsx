"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { journeyStep, JOURNEY_KEYS, courseFromUrl, leadFromThankYou, leadFromUrl, trackParams } from "../../lib/analytics-journey";
import { pageParams, type ContentGroup } from "../../lib/analytics-page";
import { liveHosts, resolveMid, withMid } from "../../lib/analytics-subscriber";

/**
 * GA4 subscriber and journey tracking, with the same names as movilicemos.org
 * (see docs/analytics.md for the whole model):
 *
 * - On mount: the newsletter subscriber ID (`?mid=`, remembered in
 *   localStorage) as `user_id`, the user property `subscriber` = si / no, and
 *   `config` with `send_page_view: false`.
 * - On every route change: the page parameters (`content_group`,
 *   `content_category`, `resource_format`, `mission_content`) set for every
 *   later event, then `page_view` — sent here rather than by enhanced
 *   measurement, which would fire before the new page's parameters were set —
 *   then `mission_step` when this tab steps onto mission content.
 * - Delegated clicks: `[data-track]` elements (their `data-track-*`
 *   attributes are the parameters), `mailto:` links (`generate_lead`), the
 *   online courses (`course_start`), the giving page (`generate_lead`
 *   donar), and `[data-track-section]` sections
 *   (`section_view` at 20% visible, once; `section_click`).
 * - Links to movilicemos.org carry the subscriber ID across.
 *
 * Only gtag.js itself waits for the window load (Analytics.tsx): everything
 * here just queues onto dataLayer, which gtag.js drains whenever it arrives.
 */

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

// Module state, not refs: Strict Mode runs effects twice in development, and
// a configured tag or a sent page_view must not be repeated.
let configured = false;
let mid: string | null = null;
let lastPath: string | null = null;
let lastHref = "";
let listening = false;
const observed = new WeakSet<Element>();

function gtag(...args: unknown[]) {
  window.gtag?.(...args);
}

function event(name: string, params: Record<string, string> = {}) {
  gtag("event", name, params);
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

function configure(gaId: string) {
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
  gtag("config", gaId, { send_page_view: false });
}

function marker(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-analytics-page]");
}

function pageView() {
  const path = window.location.pathname;
  if (path === lastPath) return;
  const first = lastPath === null;
  lastPath = path;

  const own = marker()?.dataset;
  const page = pageParams(path, {
    group: (own?.analyticsGroup as ContentGroup | undefined) || undefined,
    category: own?.analyticsCategory,
  });
  gtag("set", page);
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

function sectionName(el: Element): string {
  return (el as HTMLElement).dataset.trackSection ?? "";
}

function observeSections() {
  if (!("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        event("section_view", { section: sectionName(entry.target) });
        observer.unobserve(entry.target);
      }
    },
    { threshold: 0.2 },
  );
  document.querySelectorAll("[data-track-section]").forEach((el) => {
    if (observed.has(el)) return;
    observed.add(el);
    observer.observe(el);
  });
}

function linkFrom(e: Event): HTMLAnchorElement | null {
  const target = e.target as Element | null;
  return target?.closest?.<HTMLAnchorElement>("a[href]") ?? null;
}

/** Puts the subscriber ID on a movilicemos link before the browser follows it, by any means. */
function carryMid(e: Event) {
  const link = linkFrom(e);
  if (!link || !mid) return;
  const href = withMid(link.href, mid);
  if (href !== link.href) link.href = href;
}

function onClick(e: MouseEvent) {
  const target = e.target as Element | null;
  carryMid(e);

  const tagged = target?.closest?.<HTMLElement>("[data-track]");
  if (tagged?.dataset.track && !marker()?.hasAttribute("data-analytics-draft")) {
    event(tagged.dataset.track, trackParams(tagged.dataset));
  }

  const link = linkFrom(e);
  if (!link) return;

  const section = link.closest("[data-track-section]");
  if (section) {
    // A card's image link has no text of its own: name it by the card's headline.
    const title =
      link.querySelector("h2, h3") ?? (link.textContent?.trim() ? link : link.closest("article")?.querySelector("h2, h3")) ?? link;
    event("section_click", {
      section: sectionName(section),
      link_url: link.href,
      link_text: (title.textContent ?? "").replace(/\s+/g, " ").trim(),
    });
  }

  if (/^mailto:/i.test(link.getAttribute("href") ?? "")) {
    event("generate_lead", { lead_type: "email" });
    return;
  }
  try {
    const url = new URL(link.href);
    const course = courseFromUrl(url);
    if (course) event("course_start", { course });
    const lead = leadFromUrl(url);
    if (lead) event("generate_lead", { lead_type: lead });
  } catch {
    // Not a URL GA needs to hear about.
  }
}

export function SiteTracking({ gaId }: { gaId: string }) {
  const pathname = usePathname();

  useEffect(() => {
    configure(gaId);
    if (listening) return;
    listening = true;
    document.addEventListener("click", onClick);
    // Middle-click, "open in new tab" and keyboard all start with one of these.
    document.addEventListener("pointerdown", carryMid);
    document.addEventListener("focusin", carryMid);
  }, [gaId]);

  useEffect(() => {
    pageView();
    observeSections();
  }, [pathname]);

  return null;
}
