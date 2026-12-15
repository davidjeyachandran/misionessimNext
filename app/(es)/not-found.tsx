import type { Metadata } from "next";
import { NotFoundContent } from "../_components/NotFoundContent";

export const metadata: Metadata = {
  title: "Página no encontrada",
  robots: { index: false, follow: true },
};

/** 404 for notFound() inside the Spanish pages. Unmatched URLs get app/global-not-found.tsx. */
export default function NotFound() {
  return <NotFoundContent />;
}
