"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const DISMISSED = "sim-english-banner-dismissed";

/**
 * On a Spanish post that has an English version, offers it to visitors whose
 * browser prefers English. A suggestion, never a redirect: shared links keep
 * their language and crawlers see the Spanish page. Dismissal is remembered.
 * Renders nothing on the server, so the static HTML is unchanged.
 */
export function EnglishAvailable({ href }: { href: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const prefersEnglish = (navigator.languages?.[0] ?? navigator.language ?? "").toLowerCase().startsWith("en");
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISSED) === "1";
    } catch {
      // storage blocked: just show it
    }
    // Reading the browser's language can only happen after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (prefersEnglish && !dismissed) setShow(true);
  }, []);

  if (!show) return null;

  const dismiss = () => {
    setShow(false);
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {}
  };

  return (
    <div lang="en" className="mb-6 flex items-center justify-between gap-4 rounded-lg border border-brand/30 bg-cream px-4 py-3 text-sm text-ink">
      <span>
        This article is available in English.{" "}
        <Link href={href} hrefLang="en" className="font-semibold text-brand underline hover:text-brand-dark" prefetch={false}>
          Read it in English →
        </Link>
      </span>
      <button type="button" onClick={dismiss} aria-label="Dismiss" className="text-muted hover:text-ink">
        ✕
      </button>
    </div>
  );
}
