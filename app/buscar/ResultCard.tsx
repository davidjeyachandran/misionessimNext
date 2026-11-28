import { formatPostDate } from "../../lib/dates";
import type { SearchResult } from "./search-api";

const SITE_LABEL: Record<SearchResult["site"], string> = {
  sim: "SIM",
  historias: "Historias",
};

/** Passage text with the Worker's highlight ranges as <mark>. No HTML is injected. */
function Highlighted({ text, highlights }: SearchResult["passage"]) {
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const [start, end] of highlights) {
    if (start < at || end > text.length || start >= end) continue;
    if (start > at) parts.push(text.slice(at, start));
    parts.push(
      <mark key={start} className="rounded-sm bg-brand/10 px-0.5 text-ink">
        {text.slice(start, end)}
      </mark>,
    );
    at = end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return <>{parts}</>;
}

export function ResultCard({ result, onOpen }: { result: SearchResult; onOpen: () => void }) {
  // Historias opens in a new tab, like the header's Historias link.
  const external = result.site === "historias";
  return (
    <article className="flex gap-4 sm:gap-5">
      <a
        href={result.url}
        onClick={onOpen}
        tabIndex={-1}
        aria-hidden="true"
        {...(external ? { target: "_blank", rel: "noopener" } : {})}
        className="block w-28 shrink-0 overflow-hidden rounded-md bg-hairline/40 sm:w-40"
      >
        {/* Plain <img>: the Worker returns an already-sized 400×225 thumbnail
            (Contentful via /cdn/img, or a Historias .w400 variant), so the
            site's next/image loader has nothing to add. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={result.image}
          alt=""
          width={400}
          height={225}
          loading="lazy"
          decoding="async"
          className="block aspect-[16/9] h-auto w-full object-cover"
        />
      </a>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-[11px] text-muted">
          <span className="rounded border border-hairline px-1.5 py-px font-semibold uppercase tracking-wide">
            {SITE_LABEL[result.site]}
          </span>
          <time dateTime={result.date}>{formatPostDate(result.date)}</time>
        </div>
        <h2 className="mt-1 font-heading text-lg font-bold leading-snug text-ink sm:text-xl">
          <a
            href={result.url}
            onClick={onOpen}
            {...(external ? { target: "_blank", rel: "noopener" } : {})}
            className="transition-colors hover:text-brand"
          >
            {result.title}
            {external && <span className="sr-only"> (se abre en una pestaña nueva)</span>}
          </a>
        </h2>
        {result.passage.heading && (
          <p className="mt-1 text-xs font-semibold text-muted">{result.passage.heading}</p>
        )}
        <p className="mt-1 line-clamp-3 text-sm text-muted">
          <Highlighted {...result.passage} />
        </p>
      </div>
    </article>
  );
}
