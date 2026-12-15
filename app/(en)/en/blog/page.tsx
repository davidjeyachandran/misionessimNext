import type { Metadata } from "next";
import { EN } from "../../../../lib/i18n";
import { EnBlogIndex } from "./_components/EnBlogIndex";

export const metadata: Metadata = {
  title: EN.blog,
  description: EN.blogDescription,
  alternates: { canonical: "/en/blog/", languages: { es: "/blog/", en: "/en/blog/", "x-default": "/blog/" } },
};

export default function EnglishBlogIndexPage() {
  return <EnBlogIndex page={1} />;
}
