import { formatPostDate } from "../../../lib/dates";
import type { SearchResult } from "./search-api";

const SITE_LABEL: Record<SearchResult["site"], string> = {
  sim: "SIM",
  historias: "Historias",
};

const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Many stories open with a heading that repeats their title: don't show it twice. */
function distinctHeading(heading: string | null, title: string): string | null {
  if (!heading) return null;
  const h = fold(heading);
  const t = fold(title);
  return h && !t.includes(h) && !h.includes(t) ? heading : null;
}

/**
 * How the result matched, in words a reader understands (tiers: Worker
 * rank.ts). Loose matches stay visible, but labelled as such.
 */
function relevance(tier: number): { label: string; title: string; strong: boolean } {
  if (tier <= 3) return { label: "Muy relevante", title: "Coincide con las palabras buscadas en el título o como frase exacta", strong: true };
  if (tier === 4) return { label: "Relevante", title: "Contiene todas las palabras buscadas", strong: true };
  return { label: "Relacionado", title: "Trata un tema parecido, aunque no use las mismas palabras", strong: false };
}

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
  const heading = distinctHeading(result.passage.heading, result.title);
  const rel = relevance(result.tier);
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
        className="block w-28 shrink-0 self-start overflow-hidden rounded-md bg-hairline/40 sm:w-40"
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
          <span
            title={rel.title}
            className={rel.strong ? "font-semibold text-brand" : "italic text-muted"}
          >
            · {rel.label}
          </span>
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
        {heading && <p className="mt-1 text-xs font-semibold text-muted">{heading}</p>}
        <p className="mt-1 line-clamp-3 text-sm text-muted">
          <Highlighted {...result.passage} />
        </p>
      </div>
    </article>
  );
}
