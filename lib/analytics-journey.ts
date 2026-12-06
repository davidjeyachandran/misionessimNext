import type { PageParams } from "./analytics-page";

/**
 * The visitor's journey, in the same events and parameters as movilicemos.org.
 * From least to most committed: reading (0), mission content (1,
 * `mission_step`), course (2, `course_start`), contact (3, `generate_lead`).
 */

/** sessionStorage keys, the same as movilicemos.org's. */
export const JOURNEY_KEYS = { mission: "mov_mision", route: "mov_ruta" } as const;

export interface JourneyStep {
  /** Send `mission_step` with this `step_from`, or nothing when null. */
  missionStepFrom: string | null;
  /** What to store for the next page in this tab. */
  store: { mission: PageParams["mission_content"]; route: string };
}

/**
 * Arriving on mission content from a page that wasn't, in the same tab, is a
 * `mission_step`. The first page of a tab has no previous page, so it is not.
 */
export function journeyStep(
  previous: { mission: string | null; route: string | null },
  page: PageParams,
  pathname: string,
): JourneyStep {
  const step = page.mission_content === "si" && previous.mission === "no";
  return {
    missionStepFrom: step ? previous.route ?? "" : null,
    store: { mission: page.mission_content, route: pathname },
  };
}

/** `course_start` for a click through to the online courses. */
export function courseFromUrl(url: URL): string | null {
  return url.hostname.toLowerCase() === "cursos.movilicemos.org" ? "cursos-movilicemos" : null;
}

/**
 * `generate_lead` for a click through to SIM's giving page (both "dar"
 * buttons on /dar/ go there): `donar`.
 */
export function leadFromUrl(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  return (host === "simusa.org" || host === "www.simusa.org") && url.pathname.startsWith("/es-donar")
    ? "donar"
    : null;
}

/**
 * The form-thank-you pages a no-JavaScript form post lands on, with the lead
 * each stands for. With JavaScript the forms send `generate_lead` themselves:
 * Sirve con SIM thanks the reader in place, and Hermosos pies reaches its
 * /gracias/ by an in-app navigation, which this never looks at.
 */
const THANK_YOU_LEADS: Record<string, string> = {
  "/sirve-con-sim/gracias": "sirve_con_sim",
  "/hermosos-pies/gracias": "hermosos_pies",
};

/**
 * The lead to count on a full page load of a thank-you page, which only
 * happens when the form service redirected there: a referrer from this same
 * site means a reload or an ordinary link, and counts nothing.
 */
export function leadFromThankYou(pathname: string, referrer: string, host: string): string | null {
  const lead = THANK_YOU_LEADS[pathname.replace(/\/+$/, "")];
  if (!lead) return null;
  try {
    if (referrer && new URL(referrer).host === host) return null;
  } catch {
    // An unparseable referrer is not this site.
  }
  return lead;
}

/**
 * The event parameters an element declares as `data-track-<param>`
 * attributes: `data-track-lead-type="donar"` → `{ lead_type: "donar" }`.
 * (`dataset` hands them over camel-cased, as `trackLeadType`.)
 * `data-track-section` names a section (see SiteTracking) and is left out.
 */
export function trackParams(dataset: Record<string, string | undefined>): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(dataset)) {
    if (!key.startsWith("track") || key === "track" || key === "trackSection" || !value) continue;
    const name = key.slice(5);
    params[name.charAt(0).toLowerCase() + name.slice(1).replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)] = value;
  }
  return params;
}
