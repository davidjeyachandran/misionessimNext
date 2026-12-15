import { PageHero } from "../../../../_components/PageHero";
import { PageAnalytics } from "../../../../_components/PageAnalytics";
import { EN } from "../../../../../lib/i18n";
import { getEnglishPosts } from "../../../../../lib/translation/en-posts";
import { EnPostCard } from "./EnPostCard";

/** Posts per page, as on the Spanish blog (app/(es)/blog/_lib/config.ts). */
export const EN_PER_PAGE = 12;

export async function enTotalPages(): Promise<number> {
  return Math.max(1, Math.ceil((await getEnglishPosts()).length / EN_PER_PAGE));
}

const pageHref = (n: number) => (n <= 1 ? "/en/blog/" : `/en/blog/page/${n}/`);

/** Body of /en/blog/ and /en/blog/page/N/. */
export async function EnBlogIndex({ page }: { page: number }) {
  const posts = await getEnglishPosts();
  const totalPages = Math.max(1, Math.ceil(posts.length / EN_PER_PAGE));
  const items = posts.slice((page - 1) * EN_PER_PAGE, page * EN_PER_PAGE);

  return (
    <main className="page-offset">
      <PageAnalytics />
      <PageHero title={EN.blogHeroTitle} image={{ src: "/heroes/blog.webp" }} />
      <div className="mx-auto max-w-6xl px-4 py-12">
        <p className="mb-8 max-w-2xl text-muted">{EN.blogDescription}</p>
        {items.length === 0 ? (
          <p className="text-muted">{EN.noPosts}</p>
        ) : (
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((post) => (
              <EnPostCard key={post.slug} post={post} />
            ))}
          </div>
        )}
        {totalPages > 1 && (
          <nav className="mt-12 flex items-center justify-center gap-4" aria-label="Pagination">
            {page > 1 && (
              <a href={pageHref(page - 1)} className="rounded-btn border border-hairline px-4 py-2 text-sm text-ink hover:bg-cream transition-colors">
                ← {EN.previous}
              </a>
            )}
            <span className="text-sm text-muted">{EN.pageOf(page, totalPages)}</span>
            {page < totalPages && (
              <a href={pageHref(page + 1)} className="rounded-btn border border-hairline px-4 py-2 text-sm text-ink hover:bg-cream transition-colors">
                {EN.next} →
              </a>
            )}
          </nav>
        )}
      </div>
    </main>
  );
}
