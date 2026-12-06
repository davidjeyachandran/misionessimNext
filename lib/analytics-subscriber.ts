/**
 * The newsletter subscriber ID, shared with movilicemos.org.
 *
 * Our VerticalResponse newsletter links carry `?mid=<subscriber ID>`: a random
 * code held in a custom field of the list, never an email or anything
 * personal. It is the same list and the same code movilicemos.org reads, so
 * the same subscriber is recognised on both sites. It goes to GA4 as
 * `user_id`, with the user property `subscriber` = 'si' / 'no'.
 */

/** Where the ID is read and sent. Anywhere else, visits stay anonymous. */
const DEFAULT_LIVE_HOSTS = ["misionessim.org", "www.misionessim.org"];

/**
 * `NEXT_PUBLIC_ANALYTICS_HOSTS` (comma-separated) replaces the list, for
 * testing locally with `localhost`. Unset in production.
 */
export function liveHosts(env = process.env.NEXT_PUBLIC_ANALYTICS_HOSTS): string[] {
  const list = (env ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  return list.length ? list : DEFAULT_LIVE_HOSTS;
}

export const STORAGE_KEY = "mid";

/** Anything shaped like localStorage; `null` when the browser refuses it. */
type GetStorage = () => Pick<Storage, "getItem" | "setItem"> | null;

/**
 * The ID from the URL (saved for later visits), else the saved one. Storage
 * can be blocked, and merely touching `window.localStorage` can throw: then
 * the URL's ID still counts for this page, and nothing is remembered.
 */
export function resolveMid(search: string, getStorage: GetStorage): string | null {
  let fromUrl: string | null = null;
  try {
    fromUrl = new URLSearchParams(search).get("mid")?.trim() || null;
  } catch {
    // An unparseable query string: as if there were no ID.
  }
  try {
    const storage = getStorage();
    if (!storage) return fromUrl;
    if (fromUrl) {
      storage.setItem(STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    return storage.getItem(STORAGE_KEY) || null;
  } catch {
    return fromUrl;
  }
}

/** The sister sites whose links carry the ID across (each has its own storage). */
const MID_HOSTS = ["movilicemos.org", "www.movilicemos.org", "cursos.movilicemos.org"];

/**
 * `href` with `mid` added, for links to movilicemos.org and
 * cursos.movilicemos.org; any other link, or one that already has a `mid`,
 * comes back unchanged.
 */
export function withMid(href: string, mid: string | null): string {
  if (!mid) return href;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return href;
  }
  if (!MID_HOSTS.includes(url.hostname.toLowerCase())) return href;
  if (url.searchParams.has("mid")) return href;
  url.searchParams.set("mid", mid);
  return url.toString();
}

/** A page URL as shared through a share button, tagged so the visits it brings are counted as shares. */
export function shareUrl(url: string, method: string): string {
  const shared = new URL(url);
  shared.searchParams.set("utm_source", method);
  shared.searchParams.set("utm_medium", "share");
  return shared.toString();
}
