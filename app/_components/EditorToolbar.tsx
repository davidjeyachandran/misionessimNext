"use client";

import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";
import {
  contentfulEntryUrl,
  contentfulNewEntryUrl,
  EDIT_STORAGE_KEY,
  resolveEditPreference,
} from "../../lib/edit-link";

const CHANGE_EVENT = "misionessim:edit-mode";

function readStored(): string | null {
  try {
    return window.localStorage.getItem(EDIT_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStored(value: string) {
  try {
    if (readStored() === value) return;
    window.localStorage.setItem(EDIT_STORAGE_KEY, value);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Storage blocked (private mode): `?edit` still works for this page view.
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("popstate", onChange);
  };
}

function isEditMode() {
  return resolveEditPreference(window.location.search, readStored()).show;
}

// Remembers `?edit` / `?edit=off` from any page, editable or not
// (docs/adr/0002). Lives in the root layout and renders nothing.
export function EditModeSync() {
  const pathname = usePathname();
  useEffect(() => {
    const { store } = resolveEditPreference(window.location.search, readStored());
    if (store) writeStored(store);
  }, [pathname]);
  return null;
}

interface Props {
  spaceId: string;
  entryId?: string;
}

// Only links to Contentful, which asks for its own login; it never turns on
// draft content (docs/adr/0002).
export function EditorToolbar({ spaceId, entryId }: Props) {
  const show = useSyncExternalStore(subscribe, isEditMode, () => false);

  // Pushes the page down by the toolbar's height (see .editor-mode in home.css).
  useEffect(() => {
    if (!show) return;
    document.documentElement.classList.add("editor-mode");
    return () => document.documentElement.classList.remove("editor-mode");
  }, [show]);

  if (!show || !spaceId) return null;

  return (
    <div
      role="toolbar"
      aria-label="Herramientas de edición"
      data-editor-toolbar
      className="editor-toolbar fixed inset-x-0 z-[90] border-b border-white/10 bg-ink text-sm text-white shadow-md"
    >
      <div className="mx-auto flex h-full max-w-6xl items-center justify-end gap-1.5 px-4 sm:gap-2">
        <span className="mr-auto hidden font-semibold text-white/70 sm:inline">Modo edición</span>

        {entryId && (
          <ToolbarLink href={contentfulEntryUrl(spaceId, entryId)} variant="primary" icon={<PencilIcon />}>
            Editar
          </ToolbarLink>
        )}
        <ToolbarLink
          href={contentfulNewEntryUrl(spaceId, "blogPost")}
          variant={entryId ? "secondary" : "primary"}
          icon={<PlusIcon />}
        >
          <span className="sm:hidden">Artículo</span>
          <span className="hidden sm:inline">Nuevo artículo</span>
        </ToolbarLink>
        <ToolbarLink href={contentfulNewEntryUrl(spaceId, "revista")} variant="ghost" icon={<PlusIcon />}>
          <span className="sm:hidden">Revista</span>
          <span className="hidden sm:inline">Nueva revista</span>
        </ToolbarLink>
      </div>
    </div>
  );
}

const VARIANTS = {
  primary: "bg-brand text-white hover:bg-brand-dark",
  secondary: "border border-white/60 text-white hover:bg-white hover:text-ink",
  ghost: "text-white/70 hover:bg-white/10 hover:text-white",
} as const;

function ToolbarLink({
  href,
  variant,
  icon,
  children,
}: {
  href: string;
  variant: keyof typeof VARIANTS;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 sm:px-3 font-semibold transition-colors ${VARIANTS[variant]}`}
    >
      {icon}
      {children}
      <span className="sr-only"> (abre Contentful en una pestaña nueva)</span>
    </a>
  );
}

function PencilIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
