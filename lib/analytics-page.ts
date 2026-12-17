import { MISSION_PATHS } from "./analytics-mission";

/**
 * GA4 page parameters, named as on movilicemos.org so the two properties can
 * be compared report for report. Every event on a page carries them: they are
 * added to each event's own parameters (eventParams), page_view included.
 * gtag('set', …) would not do: gtag.js no longer sends custom parameters
 * given to it that way.
 *
 * movilicemos's groups are inicio, recurso, curso, pagina, categoria, listado
 * and otro; here an edition of Revista VAMOS is `revista` and one of its
 * articles `articulo`. There are no courses, so `course` is never sent, and no
 * resource formats, so `resource_format` stays '' (sent for parity only).
 */
export type ContentGroup =
  | "inicio"
  | "revista"
  | "articulo"
  | "categoria"
  | "listado"
  | "pagina"
  | "otro";

export interface PageParams {
  content_group: ContentGroup;
  /** The edition's title on an edition or one of its articles, else ''. */
  content_category: string;
  resource_format: "";
  mission_content: "si" | "no";
}

/** What a page can say about itself (see PageAnalytics), over the path's defaults. */
export interface PageOverrides {
  group?: ContentGroup;
  category?: string;
}

/** Fixed pages with no content behind them: Sirve con SIM, Ora, Dar… */
const PAGES = [
  "/sirve-con-sim",
  "/ora",
  "/dar",
  "/hermosos-pies",
  "/nosotros",
  "/recursos",
  "/declaracion-de-fe-de-sim",
  "/privacidad",
];

function startsWithSegment(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** The path without its trailing slash, '/' for the home page. */
function normalize(pathname: string): string {
  const path = pathname.replace(/\/+$/, "");
  return path === "" ? "/" : path;
}

/**
 * GA4 `content_group` for a path: which kind of page it is (home, listing,
 * category, article, revista, fixed page, or other). Listings include their
 * paginated pages; anything unrecognised is "otro".
 */
export function contentGroup(pathname: string): ContentGroup {
  // The English blog (/en/blog/…) mirrors the Spanish one, so it groups the same.
  const path = normalize(pathname).replace(/^\/en(?=\/)/, "");
  if (path === "/") return "inicio";

  if (path === "/blog" || /^\/blog\/page\/\d+$/.test(path)) return "listado";
  if (/^\/blog\/(category|tag)\/[^/]+(\/page\/\d+)?$/.test(path)) return "categoria";
  // Articles live at /blog/<yyyy-mm>/<slug>/ (publishDateToSegment).
  if (/^\/blog\/\d{4}-\d{2}\/[^/]+$/.test(path)) return "articulo";

  if (path === "/revistavamos" || /^\/revistavamos\/page\/\d+$/.test(path)) return "listado";
  if (/^\/revistavamos\/[^/]+$/.test(path)) return "revista";

  if (path === "/buscar") return "listado";
  if (PAGES.some((p) => startsWithSegment(path, p))) return "pagina";
  return "otro";
}

export function isMissionContent(pathname: string): boolean {
  const path = normalize(pathname);
  return MISSION_PATHS.some((p) => startsWithSegment(path, p));
}

export function pageParams(pathname: string, overrides: PageOverrides = {}): PageParams {
  const group = overrides.group ?? contentGroup(pathname);
  // A 404 says so through `group: 'otro'`, and is never mission content even
  // under a mission path.
  const mission = group !== "otro" && isMissionContent(pathname);
  return {
    content_group: group,
    content_category: overrides.category ?? "",
    resource_format: "",
    mission_content: mission ? "si" : "no",
  };
}

/** An event's parameters with its page's in front; the event's own win. */
export function eventParams(
  page: PageParams | null,
  params: Record<string, string> = {},
): Record<string, string> {
  return { ...(page ?? {}), ...params };
}
