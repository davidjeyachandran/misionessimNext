"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import type { Lang } from "../../lib/i18n";

// Site chrome opts out of prefetching. Next's default (`prefetch="auto"`)
// prefetches the *full* route for static routes, and on a static export that
// is every link here — the whole nav, on every page. Lighthouse caught it
// pulling 11 routes at load: 45 requests and 101KB competing with the LCP
// image.
//
// This is the App Router's `false`, which disables hover prefetching too (the
// Pages Router's "still prefetches on hover" behaviour does not apply here).
// A nav click therefore costs one round trip for a few KB of RSC payload —
// the deliberate trade for not spending 101KB on every page load. Navigation
// stays client-side; only the fetch moves from load time to click time.
const PREFETCH = false;

const NAV_LINKS = [
  { label: "Nosotros", href: "/nosotros/", external: false },
  { label: "Recursos", href: "/recursos/", external: false },
  { label: "Revista VAMOS", href: "/revistavamos/", external: false },
  { label: "Blog", href: "/blog/", external: false },
  { label: "Historias", href: "https://historias.misionessim.org/", external: true },
  { label: "Ora", href: "/ora/", external: false },
  { label: "Dar", href: "/dar/", external: false },
];

// English covers the blog only (lib/i18n.ts), so its menu is the English blog
// plus a way back to the Spanish site. No search: the index is Spanish-only.
const EN_NAV_LINKS = [
  { label: "Blog", href: "/en/blog/", external: false },
  { label: "Stories", href: "https://historias.misionessim.org/", external: true },
  { label: "Español", href: "/", external: false },
];

const UI = {
  es: { home: "/", brand: "SIM Latinoamérica", nav: "Menú principal", external: " (sitio externo, se abre en una pestaña nueva)", open: "Abrir menú", close: "Cerrar menú" },
  en: { home: "/en/blog/", brand: "SIM Latin America", nav: "Main menu", external: " (external site, opens in a new tab)", open: "Open menu", close: "Close menu" },
};

export function SiteHeader({ lang = "es" }: { lang?: Lang }) {
  const [open, setOpen] = useState(false);
  const ui = UI[lang];
  const links = lang === "en" ? EN_NAV_LINKS : NAV_LINKS;

  return (
    <header className={`site-header${open ? " nav-open" : ""}`} id="siteHeader">
      <div className="header-inner">
        <Link href={ui.home} className="brand" aria-label={ui.brand} prefetch={PREFETCH}>
          <Image
            src="/home/SIM-Logotipo.png"
            alt={ui.brand}
            width={195}
            height={32}
            priority
            unoptimized
          />
        </Link>
        <nav className="main-nav" id="mainNav" aria-label={ui.nav}>
          <ul>
            {links.map((link) => (
              <li key={link.label}>
                {link.external ? (
                  // Opens in a new tab; the arrow flags that the destination
                  // is a separate site with its own menu.
                  <a
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="nav-external"
                    onClick={() => setOpen(false)}
                  >
                    {link.label}
                    <span aria-hidden="true">↗</span>
                    <span className="sr-only">{ui.external}</span>
                  </a>
                ) : (
                  <Link href={link.href} onClick={() => setOpen(false)} prefetch={PREFETCH}>
                    {link.label}
                  </Link>
                )}
              </li>
            ))}
            {lang === "es" && (
            <>
            <li>
              <Link
                href="/buscar/"
                className="nav-search"
                aria-label="Buscar en el sitio"
                onClick={() => setOpen(false)}
                prefetch={PREFETCH}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
                <span className="nav-search-label">Buscar</span>
              </Link>
            </li>
            <li>
              <Link
                href="/sirve-con-sim/"
                className="nav-cta"
                onClick={() => setOpen(false)}
                prefetch={PREFETCH}
              >
                Servir con SIM
              </Link>
            </li>
            </>
            )}
          </ul>
        </nav>
        <button
          className="nav-toggle"
          id="navToggle"
          aria-label={open ? ui.close : ui.open}
          aria-expanded={open}
          aria-controls="mainNav"
          onClick={() => setOpen((v) => !v)}
        >
          <span></span>
          <span></span>
          <span></span>
        </button>
      </div>
    </header>
  );
}
