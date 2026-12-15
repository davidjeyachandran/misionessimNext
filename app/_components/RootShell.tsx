import { Raleway, Work_Sans } from "next/font/google";
import "../globals.css";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";
import { Analytics } from "./Analytics";
import { EditModeSync } from "./EditorToolbar";
import { jsonLdProps, siteGraph } from "../../lib/structured-data";
import { ANALYTICS_ENABLED, GA_MEASUREMENT_ID } from "../../lib/analytics";
import type { Lang } from "../../lib/i18n";

const raleway = Raleway({
  variable: "--font-raleway",
  subsets: ["latin"],
  weight: ["600", "700", "800", "900"],
  display: "swap",
});

const workSans = Work_Sans({
  variable: "--font-work-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

/**
 * The <html> document shared by every root layout. The site has one root
 * layout per language — app/(es)/layout.tsx and app/(en)/layout.tsx — because
 * `<html lang>` must be right in the prerendered HTML and a static layout
 * can't read the URL. app/global-not-found.tsx uses it too.
 */
export function RootShell({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  return (
    <html lang={lang} data-scroll-behavior="smooth" className={`${raleway.variable} ${workSans.variable}`}>
      <body className="min-h-screen">
        {/* Organization + WebSite, referenced by @id from the per-page graphs. */}
        <script type="application/ld+json" dangerouslySetInnerHTML={jsonLdProps(siteGraph())} />
        <SiteHeader lang={lang} />
        {children}
        <SiteFooter lang={lang} />
        <EditModeSync />
      </body>
      {ANALYTICS_ENABLED && <Analytics gaId={GA_MEASUREMENT_ID} />}
    </html>
  );
}
