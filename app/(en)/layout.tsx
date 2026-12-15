import type { Metadata } from "next";
import { RootShell } from "../_components/RootShell";
import { SITE_URL } from "../../lib/site";
import { EN } from "../../lib/i18n";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${EN.blog} · ${EN.siteName}`,
    template: `%s · ${EN.siteName}`,
  },
  description: EN.blogDescription,
  openGraph: {
    type: "website",
    siteName: EN.siteName,
    // British English: the audience is English-speaking countries, incl. Africa.
    locale: "en_GB",
    images: [
      {
        url: "/home/banner-sim-home-2026-1200.webp",
        width: 1200,
        height: 675,
        alt: EN.siteName,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/home/banner-sim-home-2026-1200.webp"],
  },
};

/** Root layout for the English blog (/en/blog/…). See RootShell. */
export default function EnglishRootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <RootShell lang="en">{children}</RootShell>;
}
