"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { pageView, subscriberId } from "../../lib/analytics-client";
import { courseFromUrl, leadFromUrl, trackParams } from "../../lib/analytics-journey";
import { withMid } from "../../lib/analytics-subscriber";

/**
 * GA4 subscriber and journey tracking, with the same names as movilicemos.org
 * (the whole model: docs/analytics.md):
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
 * The queue, subscriber ID and page_view live in lib/analytics-client.ts.
 * Only gtag.js itself waits for the window load (Analytics.tsx): everything
 * here just queues onto dataLayer, which gtag.js drains whenever it arrives.
 */

let listening = false;
const observed = new WeakSet<Element>();

function event(name: string, params: Record<string, string> = {}) {
  window.gtag?.("event", name, params);
}

function sectionName(el: Element): string {
  return (el as HTMLElement).dataset.trackSection ?? "";
}

function observeSections() {
  if (!("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        // 20% of the section, as on movilicemos.org — or, for a section
        // taller than five screens (an edition's article grid), 20% of the
        // screen, since 20% of it could never be in view at once.
        const seen =
          entry.intersectionRatio >= 0.2 ||
          entry.intersectionRect.height >= 0.2 * (entry.rootBounds?.height ?? window.innerHeight);
        if (!entry.isIntersecting || !seen) continue;
        event("section_view", { section: sectionName(entry.target) });
        observer.unobserve(entry.target);
      }
    },
    { threshold: Array.from({ length: 21 }, (_, i) => i / 20) },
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
  const mid = subscriberId();
  if (!link || !mid) return;
  const href = withMid(link.href, mid);
  if (href !== link.href) link.href = href;
}

function onClick(e: MouseEvent) {
  const target = e.target as Element | null;
  carryMid(e);

  const tagged = target?.closest?.<HTMLElement>("[data-track]");
  const draft = document.querySelector("[data-analytics-page]")?.hasAttribute("data-analytics-draft");
  if (tagged?.dataset.track && !draft) {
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

export function SiteTracking() {
  const pathname = usePathname();

  useEffect(() => {
    pageView();
    if (listening) return;
    listening = true;
    document.addEventListener("click", onClick);
    // Middle-click, "open in new tab" and keyboard all start with one of these.
    document.addEventListener("pointerdown", carryMid);
    document.addEventListener("focusin", carryMid);
  }, []);

  useEffect(() => {
    pageView();
    observeSections();
  }, [pathname]);

  return null;
}
