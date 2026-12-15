"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { track } from "../../../lib/analytics-client";
import { ResultCard } from "./ResultCard";
import { SiteFilter } from "./SiteFilter";
import { SearchError, logClick, search, type Scope, type SearchResponse } from "./search-api";

const MIN_QUERY = 2;

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "done"; q: string; data: SearchResponse }
  | { kind: "error" };

/** What came back for one request (keyed by query + scope). */
type Answer = { key: string; q: string; data: SearchResponse | null };

const parseScope = (v: string | null): Scope => (v === "sim" || v === "historias" ? v : "all");

/** `/buscar/?q=…&sitio=…`: Todos is the default, so it is left out of the URL. */
function searchUrl(q: string, scope: Scope): string {
  const params = new URLSearchParams({ q });
  if (scope !== "all") params.set("sitio", scope);
  return `/buscar/?${params}`;
}

export function SearchBox() {
  const router = useRouter();
  const params = useSearchParams();
  // The URL is the source of truth: submitting or changing the filter writes
  // it, and this effect runs the search. A result page is therefore shareable.
  const urlQuery = (params.get("q") ?? "").replace(/\s+/g, " ").trim();
  const urlScope = parseScope(params.get("sitio"));

  const [input, setInput] = useState(params.get("q") ?? "");
  const [answer, setAnswer] = useState<Answer | null>(null);

  const key = `${urlScope}\n${urlQuery}`;
  const active = urlQuery.length >= MIN_QUERY;
  // Idle and loading are derived from the URL; only a finished request sets state.
  const state: State = !active
    ? { kind: "idle" }
    : answer?.key !== key
      ? { kind: "loading" }
      : answer.data
        ? { kind: "done", q: answer.q, data: answer.data }
        : { kind: "error" };

  // GA4's view_search_results, as on movilicemos.org: once per new term, not
  // again when only the Todos / SIM / Historias filter changes.
  useEffect(() => {
    if (active) track("view_search_results", { search_term: urlQuery });
  }, [active, urlQuery]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    search(urlQuery, urlScope, controller.signal)
      .then((data) => setAnswer({ key, q: urlQuery, data }))
      .catch((err: unknown) => {
        const aborted = !(err instanceof SearchError) && err instanceof Error && err.name === "AbortError";
        if (!aborted) setAnswer({ key, q: urlQuery, data: null });
      });
    return () => controller.abort();
  }, [active, key, urlQuery, urlScope]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.replace(/\s+/g, " ").trim();
    if (q.length < MIN_QUERY) return;
    router.replace(searchUrl(q, urlScope), { scroll: false });
  };

  const changeScope = (scope: Scope) => {
    const q = urlQuery || input.replace(/\s+/g, " ").trim();
    router.replace(q.length >= MIN_QUERY ? searchUrl(q, scope) : `/buscar/${scope === "all" ? "" : `?sitio=${scope}`}`, {
      scroll: false,
    });
  };

  const results = state.kind === "done" ? state.data.results : [];

  return (
    <div className="mt-8">
      <form role="search" onSubmit={submit} className="flex gap-2">
        <label htmlFor="site-search" className="sr-only">
          Buscar en el sitio
        </label>
        <input
          id="site-search"
          type="search"
          name="q"
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="¿Qué estás buscando?"
          maxLength={200}
          enterKeyHint="search"
          className="min-w-0 flex-1 rounded-lg border border-hairline bg-white px-4 py-3 text-lg text-ink focus:border-brand focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-lg bg-brand px-5 py-3 font-semibold text-white transition-colors hover:bg-brand-dark"
        >
          Buscar
        </button>
      </form>
      <SiteFilter value={urlScope} onChange={changeScope} />

      <div aria-live="polite" className="mt-8">
        {state.kind === "loading" && <p className="text-muted">Buscando…</p>}
        {state.kind === "error" && (
          <p className="text-muted">La búsqueda no está disponible en este momento. Inténtalo más tarde.</p>
        )}
        {state.kind === "done" && results.length === 0 && (
          <p className="text-muted">No se encontraron resultados para «{state.q}».</p>
        )}
        {state.kind === "done" && results.length > 0 && state.data.corrected && (
          <p className="text-muted">
            Mostrando resultados para <strong className="font-semibold text-ink">«{state.data.corrected}»</strong>
          </p>
        )}
        {state.kind === "done" && results.length > 0 && (
          <p className="sr-only">
            {results.length} {results.length === 1 ? "resultado" : "resultados"} para «
            {state.data.corrected ?? state.q}»
          </p>
        )}
      </div>

      {state.kind === "done" && results.length > 0 && (
        <ol aria-label="Resultados de búsqueda" className="mt-2 space-y-8">
          {results.map((r, i) => (
            <li key={r.url}>
              <ResultCard result={r} onOpen={() => logClick(state.data.searchId, r.url, i + 1)} />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
