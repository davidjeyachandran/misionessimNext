/**
 * Languages the site renders. Spanish is the whole site, unprefixed; English
 * covers translated blog posts only, under /en/blog/ (files in content-en/).
 */
export type Lang = "es" | "en";

/** UI strings for the English blog. Spanish strings stay inline in the Spanish pages. */
export const EN = {
  siteName: "SIM Latin America",
  home: "Home",
  blog: "Blog",
  blogHeroTitle: "Reflections and experiences from the field",
  blogDescription:
    "Articles on mission, faith and service from SIM Latin America, translated from Spanish.",
  translatedFrom: "Translated from Spanish.",
  readInSpanish: "Leer en español",
  spanishSite: "Spanish site",
  previous: "Previous",
  next: "Next",
  pageOf: (page: number, total: number) => `Page ${page} of ${total}`,
  noPosts: "No articles yet.",
  morePosts: "More articles",
};

/** "2021-10-28T..." → "28 October 2021" (British order, UTC-pinned like lib/dates.ts). */
export function formatPostDateEn(publishDate: string): string {
  return new Date(publishDate).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
