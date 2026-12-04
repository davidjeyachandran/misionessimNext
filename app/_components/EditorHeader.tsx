import { EditorToolbar } from "./EditorToolbar";

// Add to any page whose content lives in Contentful. Hidden from visitors;
// editors turn it on with `?edit` (docs/adr/0002). Pass the page's entry id
// to get an Editar button; listings leave it out and only offer "create".
export function EditorHeader({ entryId }: { entryId?: string | null }) {
  return <EditorToolbar spaceId={process.env.CONTENTFUL_SPACE_ID ?? ""} entryId={entryId ?? undefined} />;
}
