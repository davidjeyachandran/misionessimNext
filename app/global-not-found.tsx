import type { Metadata } from "next";
import { RootShell } from "./_components/RootShell";
import { NotFoundContent } from "./_components/NotFoundContent";
import { SITE_URL } from "../lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "Página no encontrada · SIM Latinoamérica",
  robots: { index: false, follow: true },
};

/**
 * The 404 for URLs that match no route. With one root layout per language
 * (app/(es), app/(en)) there's no single layout to wrap a plain not-found.tsx,
 * so Next needs this (experimental.globalNotFound in next.config.ts). Spanish,
 * like the rest of the site: most hits are old WordPress URLs.
 */
export default function GlobalNotFound() {
  return (
    <RootShell lang="es">
      <NotFoundContent />
    </RootShell>
  );
}
