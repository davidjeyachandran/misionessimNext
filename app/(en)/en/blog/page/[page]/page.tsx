import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EN } from "../../../../../../lib/i18n";
import { EnBlogIndex, enTotalPages } from "../../_components/EnBlogIndex";

export const dynamicParams = false;

export async function generateStaticParams() {
  const total = await enTotalPages();
  return Array.from({ length: Math.max(0, total - 1) }, (_, i) => ({ page: String(i + 2) }));
}

type Props = { params: Promise<{ page: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { page } = await params;
  return {
    title: `${EN.blog} — Page ${page}`,
    description: EN.blogDescription,
    alternates: { canonical: `/en/blog/page/${page}/` },
  };
}

export default async function EnglishBlogIndexPaged({ params }: Props) {
  const n = Number((await params).page);
  // dev ignores dynamicParams for an empty param list, so check the range too.
  if (!Number.isInteger(n) || n < 2 || n > (await enTotalPages())) notFound();
  return <EnBlogIndex page={n} />;
}
