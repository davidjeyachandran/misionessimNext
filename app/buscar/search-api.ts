// Client for the shared search Worker (search-worker/, search.misionessim.org).
// Historias has a copy of this file: keep the request/response shape in step.

/** Overridable for local work (the production Worker only allows the live origins). */
export const SEARCH_API = (process.env.NEXT_PUBLIC_SEARCH_API ?? "https://search.misionessim.org").replace(/\/+$/, "");

/** This site's id in the shared index (the Worker logs where a search came from). */
export const THIS_SITE = "sim";

export type Scope = "all" | "sim" | "historias";

export interface SearchResult {
  url: string;
  title: string;
  image: string;
  site: "sim" | "historias";
  date: string;
  passage: { text: string; highlights: Array<[number, number]>; heading: string | null };
  tier: number;
  score: number;
}

export interface SearchResponse {
  searchId: string;
  /** Set when misspelled words were replaced: the normalised text actually searched. */
  corrected?: string | null;
  results: SearchResult[];
}

export class SearchError extends Error {
  constructor(readonly status: number) {
    super(`search failed: ${status}`);
  }
}

export async function search(q: string, scope: Scope, signal?: AbortSignal): Promise<SearchResponse> {
  let res: Response;
  try {
    res = await fetch(`${SEARCH_API}/api/search`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q, site: THIS_SITE, scope }),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === "AbortError") throw err;
    throw new SearchError(0);
  }
  if (!res.ok) throw new SearchError(res.status);
  return (await res.json()) as SearchResponse;
}

/**
 * Record which result was clicked. text/plain on purpose: a beacon with a JSON
 * content type needs a CORS preflight, which sendBeacon cannot do, so Chrome
 * would drop it. Fire-and-forget; navigation is never delayed.
 */
export function logClick(searchId: string, url: string, rank: number): void {
  try {
    const body = new Blob([JSON.stringify({ searchId, url, rank })], { type: "text/plain" });
    navigator.sendBeacon?.(`${SEARCH_API}/api/click`, body);
  } catch {
    // Analytics must never break a click.
  }
}
