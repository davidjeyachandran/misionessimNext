// Contentful Rich Text → Section[] for the search index.
//
// Headings start a new section. Paragraphs, list items, quotes and table rows
// become paragraphs. Embedded assets and entries carry no text and are
// dropped; hyperlinks keep their text.

import type { Section } from "../../search-worker/shared/sections";

/** The subset of a Contentful Rich Text node this converter reads. */
export interface RichNode {
  nodeType: string;
  value?: string;
  content?: RichNode[];
}

const HEADING = /^heading-[1-6]$/;

/** Concatenated text of a node and its descendants. */
export function textOf(node: RichNode): string {
  if (node.nodeType === "text") return node.value ?? "";
  const parts = (node.content ?? []).map(textOf);
  // Block children (paragraphs inside a list item or cell) need a separator;
  // inline children (text, hyperlinks) are already contiguous.
  const sep = (node.content ?? []).some((c) => c.nodeType === "paragraph") ? " " : "";
  return parts.join(sep).replace(/\s+/g, " ").trim();
}

export function richTextToSections(doc: RichNode | null | undefined): Section[] {
  const sections: Section[] = [{ heading: null, paragraphs: [] }];
  const push = (text: string) => {
    if (text) sections[sections.length - 1].paragraphs.push(text);
  };

  const visit = (node: RichNode) => {
    const type = node.nodeType;
    if (HEADING.test(type)) {
      const heading = textOf(node);
      if (heading) sections.push({ heading, paragraphs: [] });
      return;
    }
    switch (type) {
      case "paragraph":
        push(textOf(node));
        return;
      case "unordered-list":
      case "ordered-list":
        for (const item of node.content ?? []) push(textOf(item));
        return;
      case "table":
        for (const row of node.content ?? []) {
          push((row.content ?? []).map(textOf).filter(Boolean).join(" · "));
        }
        return;
      case "hr":
      case "embedded-asset-block":
      case "embedded-entry-block":
        return;
      default:
        // document, blockquote and anything new: descend into its blocks.
        for (const child of node.content ?? []) visit(child);
    }
  };

  if (doc) visit(doc);
  return sections.filter((s) => s.paragraphs.length > 0);
}

/** First ~`max` characters of the body, cut at a word boundary. */
export function excerpt(sections: Section[], max = 160): string {
  const text = sections.flatMap((s) => s.paragraphs).join(" ");
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}
