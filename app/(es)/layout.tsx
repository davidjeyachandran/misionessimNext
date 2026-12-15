import type { Metadata } from "next";
import { RootShell } from "../_components/RootShell";
import { SITE_URL } from "../../lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "SIM Latinoamérica",
    template: "%s · SIM Latinoamérica",
  },
  description:
    "SIM es una comunidad de creyentes comprometidos a servir a Dios y a las personas en Latinoamérica y el mundo.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: "SIM Latinoamérica",
    // Latin American Spanish: the audience is Latinoamérica, not Spain.
    locale: "es_419",
    images: [
      {
        url: "/home/banner-sim-home-2026-1200.webp",
        width: 1200,
        height: 675,
        alt: "SIM Latinoamérica",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    images: ["/home/banner-sim-home-2026-1200.webp"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <RootShell lang="es">{children}</RootShell>;
}
