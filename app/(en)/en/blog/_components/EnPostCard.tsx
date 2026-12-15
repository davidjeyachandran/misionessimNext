import Image from "next/image";
import Link from "next/link";
import type { BlogPost } from "../../../../../lib/contentful";
import { hintedSrc } from "../../../../../lib/contentful-image-loader";
import { formatPostDateEn } from "../../../../../lib/i18n";
import { englishPostPath } from "../../../../../lib/translation/en-posts";

// Same crop and no-prefetch reasoning as the Spanish PostCard. Categories are
// plain text here: there are no English category pages.
const CARD_ASPECT = [16, 9] as const;

export function EnPostCard({ post }: { post: BlogPost }) {
  const href = englishPostPath(post);
  return (
    <article className="group flex flex-col gap-3">
      {post.heroImage?.url && (
        <Link href={href} prefetch={false} className="block overflow-hidden rounded-md aspect-[16/9] relative">
          <Image
            src={hintedSrc(post.heroImage.url, CARD_ASPECT, post.heroImage)}
            alt={post.heroImage.description || post.title}
            fill
            className="object-cover transition-transform duration-300 group-hover:scale-105"
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
          />
        </Link>
      )}
      <div className="flex flex-col gap-2">
        {post.categories && post.categories.length > 0 && (
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">{post.categories.join(" · ")}</p>
        )}
        <h2 className="font-heading text-xl font-bold leading-snug text-ink">
          <Link href={href} prefetch={false} className="hover:text-brand transition-colors">
            {post.title}
          </Link>
        </h2>
        {post.description && <p className="text-sm text-muted line-clamp-3">{post.description}</p>}
        <time dateTime={post.publishDate} className="text-xs text-muted">
          {formatPostDateEn(post.publishDate)}
        </time>
      </div>
    </article>
  );
}
