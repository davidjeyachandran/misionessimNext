import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { draftMode } from "next/headers";
import { notFound } from "next/navigation";
import { documentToReactComponents } from "@contentful/rich-text-react-renderer";
import {
  getAllRevistas,
  getDraftRevistaBySlug,
  getRevistaBySlug,
  getRevistaNeighbours,
} from "../../../../lib/contentful";
import { draftRevistaPath } from "../../../../lib/draft-preview";
import { DraftBar } from "../../../_components/DraftBar";
import { socialImage } from "../../../../lib/social-image";
import { fechaToEdicion } from "../../../../lib/dates";
import { PostCard } from "../../blog/_components/PostCard";
import { EditionNav } from "../_components/EditionNav";
import { PageAnalytics } from "../../../_components/PageAnalytics";
import { RevistaTracking } from "../_components/RevistaTracking";
import { EditorHeader } from "../../../_components/EditorHeader";
import { WhatsAppShare } from "../../../_components/WhatsAppShare";

function DownloadIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      <path d="M12 3v12m0 0l-5-5m5 5l5-5M5 21h14" />
    </svg>
  );
}

const BTN = "inline-flex items-center justify-center gap-2 rounded-btn px-8 py-3 text-sm font-semibold transition-colors";
const BTN_SOLID = `${BTN} bg-brand text-white hover:bg-brand-dark`;
const BTN_OUTLINE = `${BTN} border-2 border-brand text-brand hover:bg-brand hover:text-white`;

// Unknown params 404 without calling Contentful; Draft Mode still renders
// them, which is how never-published editions are previewed (docs/adr/0001).
export const dynamicParams = false;

// Metadata and page share one set of fetches per request via React cache().
async function loadRevista(slug: string) {
  const { isEnabled: isDraft } = await draftMode();
  if (!isDraft) return { revista: await getRevistaBySlug(slug), draft: null };
  const revista = await getDraftRevistaBySlug(slug);
  return { revista, draft: revista && { published: revista.published } };
}

export async function generateStaticParams() {
  const revistas = await getAllRevistas();
  return revistas.map((r) => ({ slug: r.slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { revista } = await loadRevista(slug);
  if (!revista) return {};
  const card = socialImage(revista.coverImage);
  return {
    title: `${revista.title} · Revista VAMOS`,
    description: `Edición ${fechaToEdicion(revista.fecha)} de la Revista VAMOS: ${revista.title}. Lectura digital gratuita.`,
    alternates: { canonical: `/revistavamos/${slug}/` },
    openGraph: {
      title: `${revista.title} · Revista VAMOS`,
      images: card ? [card] : [],
    },
    // Without this the card falls back to the root layout's homepage banner —
    // `twitter:*` is never derived from `openGraph`.
    ...(card
      ? {
          twitter: {
            card: "summary_large_image" as const,
            title: `${revista.title} · Revista VAMOS`,
            images: [card.url],
          },
        }
      : {}),
  };
}

// Breadcrumb links opt out of prefetching — see SiteHeader.
const PREFETCH = false;

export default async function RevistaPage({ params }: Props) {
  const { slug } = await params;
  const { revista, draft } = await loadRevista(slug);
  const isDraft = draft !== null;
  if (!revista) notFound();
  // Neighbours need the published catalogue; a draft view skips them.
  const neighbours = isDraft ? null : await getRevistaNeighbours(slug);
  // Readers are steered to the online articles first; the PDF stays visible
  // but secondary. With no articles linked, the PDF is the way to read it.
  const postCount = revista.posts.length;
  const hasPosts = postCount > 0;

  return (
    <main className="page-offset mx-auto max-w-6xl px-4 py-12" data-contentful-entry={revista.id}>
      <EditorHeader entryId={revista.id} />
      <nav className="mb-6 text-sm text-muted">
        <Link href="/" prefetch={PREFETCH} className="transition-colors hover:text-ink">Inicio</Link>
        {" / "}
        <Link href="/revistavamos/" prefetch={PREFETCH} className="transition-colors hover:text-ink">
          Revista VAMOS
        </Link>
      </nav>

      {/* Editors' clicks in a draft view stay out of GA. */}
      <PageAnalytics category={revista.title} draft={isDraft} />
      {!isDraft && <RevistaTracking edition={slug} />}

      <header className="mb-12 flex flex-col gap-8 sm:flex-row">
        {revista.coverImage?.url && (
          // The cover keeps its own proportions: editions vary slightly around
          // 543x768, so a fixed ratio with object-cover would crop the artwork.
          // The link carries its own name: the alt text describes the artwork,
          // not what following the link does. It leads down to the articles;
          // only when there are none does it open the PDF.
          <a
            {...(hasPosts
              ? {
                  href: "#articulos",
                  "aria-label": `Ir a los artículos: ${revista.title}`,
                  "data-track": "revista_articles_jump",
                  "data-track-location": "cover",
                  "data-track-edition": slug,
                }
              : {
                  href: revista.pdfUrl ?? undefined,
                  target: "_blank",
                  rel: "noopener noreferrer",
                  "aria-label": `Descargar PDF: ${revista.title}`,
                  "data-track": "revista_pdf_click",
                  "data-track-location": "cover",
                  "data-track-edition": slug,
                })}
            className="block w-full shrink-0 sm:w-[460px]"
          >
            <Image
              src={revista.coverImage.url}
              alt={revista.coverImage.description || `Portada: ${revista.title}`}
              width={revista.coverImage.width ?? 543}
              height={revista.coverImage.height ?? 768}
              className="h-auto w-full rounded-md shadow-md"
              // Measured as the LCP element on edition pages. `priority` is
              // deprecated in Next 16 and now only emits the preload — it no
              // longer carries a priority hint, which is why Lighthouse's
              // LCP-discovery audit failed here. Chrome's own heuristic was
              // already ranking it High; this makes that explicit rather than
              // dependent on the heuristic holding.
              preload
              fetchPriority="high"
              sizes="(max-width: 640px) 100vw, 460px"
            />
          </a>
        )}
        <div className="flex flex-col justify-center gap-3">
          <p className="text-sm font-semibold uppercase tracking-wide text-brand">
            Revista VAMOS
          </p>
          <h1 className="font-heading text-4xl font-bold leading-tight text-brand md:text-5xl">
            {revista.title}
          </h1>
          {revista.body && (
            <div className="text-lg leading-relaxed text-ink">
              {documentToReactComponents(revista.body)}
            </div>
          )}
          <div className="border-y border-hairline py-4 flex gap-4">
            <span className="font-semibold text-ink w-1/3">Fecha</span>
            <time dateTime={revista.fecha} className="capitalize text-muted w-2/3">
              {fechaToEdicion(revista.fecha)}
            </time>
          </div>
          <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {hasPosts && (
              <a
                href="#articulos"
                data-track="revista_articles_jump"
                data-track-location="header"
                data-track-edition={slug}
                className={BTN_SOLID}
              >
                {postCount === 1 ? "Leer el artículo" : `Leer los ${postCount} artículos`}
                <span aria-hidden="true">↓</span>
              </a>
            )}
            {revista.pdfUrl && (
              <a
                href={revista.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-track="revista_pdf_click"
                data-track-location="header"
                data-track-edition={slug}
                className={hasPosts ? BTN_OUTLINE : BTN_SOLID}
              >
                <DownloadIcon />
                Descarga revista (PDF)
              </a>
            )}
          </div>
          {!isDraft && (
            <div className="mt-1">
              <WhatsAppShare
                path={`/revistavamos/${slug}/`}
                text={`Revista VAMOS: ${revista.title}`}
                label="Compartir esta edición"
                contentType="revista"
              />
            </div>
          )}
        </div>
      </header>

      {hasPosts && (
        // scroll-mt clears the fixed site header when jumping to #articulos.
        <section id="articulos" data-track-section="articulos" className="scroll-mt-[calc(var(--header-h)+1.5rem)]">
          <h2 className="font-heading mb-6 text-2xl font-bold text-ink">
            Artículos de esta edición
            <span className="ml-2 text-base font-normal text-muted">({postCount})</span>
          </h2>
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {revista.posts.map((post) => (
              <PostCard key={post.slug} post={post} />
            ))}
          </div>
          {revista.pdfUrl && (
            // For readers who still want the whole magazine: offered again
            // once they have seen what is online.
            <div className="mt-12 flex flex-col items-start gap-4 rounded-md bg-cream p-6 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-ink">
                ¿Prefieres leer la revista completa, tal como se imprimió?
              </p>
              <a
                href={revista.pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-track="revista_pdf_click"
                data-track-location="footer"
                data-track-edition={slug}
                className={`${BTN_OUTLINE} shrink-0`}
              >
                <DownloadIcon />
                Descarga revista (PDF)
              </a>
            </div>
          )}
        </section>
      )}

      {neighbours && <EditionNav {...neighbours} />}
      {draft && (
        <DraftBar
          kind="revista"
          entryId={revista.id}
          path={draftRevistaPath(revista)}
          published={draft.published}
        />
      )}
    </main>
  );
}
