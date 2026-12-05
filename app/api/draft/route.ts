import { draftMode } from "next/headers";
import { redirect } from "next/navigation";
import { getDraftBlogPostEntry, getDraftRevistaEntry } from "../../../lib/contentful";
import { draftPostPath, draftRevistaPath, isValidPreviewSecret } from "../../../lib/draft-preview";

// Called by Contentful's Preview button, one URL per content type:
//   Blog post: /api/draft/?secret=<CONTENTFUL_PREVIEW_SECRET>&id={entry.sys.id}
//   Revista:   /api/draft/?secret=<CONTENTFUL_PREVIEW_SECRET>&type=revista&id={entry.sys.id}
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  if (!isValidPreviewSecret(searchParams.get("secret"), process.env.CONTENTFUL_PREVIEW_SECRET)) {
    return new Response("Invalid token", { status: 401 });
  }

  if (!process.env.CONTENTFUL_PREVIEW_ACCESS_TOKEN) {
    return new Response("Draft preview is not configured: set CONTENTFUL_PREVIEW_ACCESS_TOKEN", {
      status: 503,
    });
  }

  const id = searchParams.get("id");
  const isRevista = searchParams.get("type") === "revista";
  let path: string | null = null;
  if (id && isRevista) {
    const entry = await getDraftRevistaEntry(id);
    path = entry && draftRevistaPath(entry);
  } else if (id) {
    const entry = await getDraftBlogPostEntry(id);
    path = entry && draftPostPath(entry);
  }
  if (!path) {
    return new Response("Entry not found", { status: 404 });
  }

  (await draftMode()).enable();
  redirect(path);
}
