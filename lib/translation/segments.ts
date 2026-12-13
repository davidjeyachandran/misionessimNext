/**
 * Turns a Contentful rich-text document into translatable segments and back.
 *
 * One segment per text-bearing block (paragraph, heading, table cell…), so a
 * translator sees whole sentences instead of fragments split by bold/italic.
 * Inline formatting travels as a few HTML-like tags the translator must keep:
 *
 *   <b> <i> <u> <code> <sup> <sub>   marks
 *   <a n="0">…</a>                   hyperlink; n indexes the original link
 *
 * applySegments() rebuilds the document from the original's structure: block
 * nodes, embedded assets, tables and link targets come from the Spanish
 * document, only the inline text comes from the translation.
 */

type Mark = { type: string };
export type RichNode = {
  nodeType: string;
  data?: Record<string, unknown>;
  content?: RichNode[];
  value?: string;
  marks?: Mark[];
};

const MARK_TAG: Record<string, string> = {
  bold: "b",
  italic: "i",
  underline: "u",
  code: "code",
  superscript: "sup",
  subscript: "sub",
};
const TAG_MARK = Object.fromEntries(Object.entries(MARK_TAG).map(([m, t]) => [t, m]));

const INLINE = new Set(["text", "hyperlink", "entry-hyperlink", "asset-hyperlink", "inline-embedded-entry"]);

/** A block whose children are inline nodes: the unit we translate. */
function isLeafBlock(node: RichNode): boolean {
  return !!node.content?.length && node.content.every((c) => INLINE.has(c.nodeType));
}

function walkLeaves(node: RichNode, visit: (leaf: RichNode) => void) {
  if (isLeafBlock(node)) return visit(node);
  for (const child of node.content ?? []) walkLeaves(child, visit);
}

const escapeText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const unescapeText = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

function encodeText(node: RichNode): string {
  // Wrap in mark order so nesting is stable: <b><i>x</i></b>
  let out = escapeText(node.value ?? "");
  for (const mark of [...(node.marks ?? [])].reverse()) {
    const tag = MARK_TAG[mark.type];
    if (tag) out = `<${tag}>${out}</${tag}>`;
  }
  return out;
}

function encodeLeaf(leaf: RichNode, links: RichNode[]): string {
  return (leaf.content ?? [])
    .map((child) => {
      if (child.nodeType === "text") return encodeText(child);
      const n = links.push(child) - 1;
      const inner = (child.content ?? []).map(encodeText).join("");
      return `<a n="${n}">${inner}</a>`;
    })
    .join("");
}

/** Segments in document order. Empty blocks are kept so indexes line up. */
export function extractSegments(doc: RichNode): string[] {
  const segments: string[] = [];
  const links: RichNode[] = [];
  walkLeaves(doc, (leaf) => segments.push(encodeLeaf(leaf, links)));
  return segments;
}

/** The hyperlink nodes in document order, matching <a n="…"> indexes. */
export function extractLinks(doc: RichNode): RichNode[] {
  const links: RichNode[] = [];
  walkLeaves(doc, (leaf) => encodeLeaf(leaf, links));
  return links;
}

/** Parse a tagged segment back into inline rich-text nodes. */
export function decodeSegment(segment: string, links: RichNode[]): RichNode[] {
  const out: RichNode[] = [];
  const marks: string[] = [];
  let link: { node: RichNode; children: RichNode[] } | null = null;
  const re = /<(\/?)(b|i|u|code|sup|sub|a)(?:\s+n="(\d+)")?>/g;
  let last = 0;

  const pushText = (raw: string) => {
    if (!raw) return;
    const node: RichNode = {
      nodeType: "text",
      value: unescapeText(raw),
      marks: marks.map((m) => ({ type: TAG_MARK[m] })),
      data: {},
    };
    (link ? link.children : out).push(node);
  };

  for (let m = re.exec(segment); m; m = re.exec(segment)) {
    pushText(segment.slice(last, m.index));
    last = re.lastIndex;
    const [, closing, tag, n] = m;
    if (tag === "a") {
      if (!closing) {
        const original = links[Number(n)];
        if (!original) throw new Error(`Segment refers to unknown link n="${n}": ${segment}`);
        link = { node: original, children: [] };
      } else if (link) {
        out.push({ ...link.node, content: link.children.length ? link.children : [{ nodeType: "text", value: "", marks: [], data: {} }] });
        link = null;
      }
    } else if (!closing) {
      marks.push(tag);
    } else {
      const at = marks.lastIndexOf(tag);
      if (at === -1) throw new Error(`Unbalanced </${tag}> in segment: ${segment}`);
      marks.splice(at, 1);
    }
  }
  pushText(segment.slice(last));
  if (marks.length || link) throw new Error(`Unclosed tag in segment: ${segment}`);
  // Contentful requires at least one text node per block.
  return out.length ? out : [{ nodeType: "text", value: "", marks: [], data: {} }];
}

/** Rebuild `doc` with each leaf block's inline content replaced by its translated segment. */
export function applySegments(doc: RichNode, translated: string[]): RichNode {
  const links = extractLinks(doc);
  const expected = extractSegments(doc).length;
  if (translated.length !== expected) {
    throw new Error(`Expected ${expected} segments, got ${translated.length}`);
  }
  let i = 0;
  const rebuild = (node: RichNode): RichNode => {
    if (isLeafBlock(node)) return { ...node, content: decodeSegment(translated[i++], links) };
    if (!node.content) return node;
    return { ...node, content: node.content.map(rebuild) };
  };
  return rebuild(doc);
}
