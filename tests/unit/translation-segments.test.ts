import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applySegments, extractSegments, type RichNode } from "../../lib/translation/segments";

/** Merge adjacent text nodes with identical marks: equivalent rich text. */
function normalise(node: RichNode): unknown {
  if (node.nodeType === "text") return node;
  const content: RichNode[] = [];
  for (const child of node.content ?? []) {
    const prev = content.at(-1);
    const sameMarks = (a?: RichNode, b?: RichNode) =>
      JSON.stringify((a?.marks ?? []).map((m) => m.type)) === JSON.stringify((b?.marks ?? []).map((m) => m.type));
    if (child.nodeType === "text" && prev?.nodeType === "text" && sameMarks(prev, child)) {
      content[content.length - 1] = { ...prev, value: (prev.value ?? "") + (child.value ?? "") };
    } else content.push(child);
  }
  return {
    ...node,
    content: content
      .filter((c) => !(c.nodeType === "text" && c.value === "" && content.length > 1))
      .map((c) => (c.nodeType === "text" ? { v: c.value, m: (c.marks ?? []).map((m) => m.type) } : normalise(c))),
  };
}

const dir = path.join(__dirname, "../../content-snapshot/posts");

describe("translation segments", () => {
  it("encodes marks and links as tags", () => {
    const doc: RichNode = {
      nodeType: "document",
      content: [
        {
          nodeType: "paragraph",
          content: [
            { nodeType: "text", value: "Lee ", marks: [] },
            {
              nodeType: "hyperlink",
              data: { uri: "/revistavamos/x/" },
              content: [{ nodeType: "text", value: "esto & <eso>", marks: [{ type: "bold" }, { type: "italic" }] }],
            },
          ],
        },
      ],
    };
    const [seg] = extractSegments(doc);
    expect(seg).toBe('Lee <a n="0"><b><i>esto &amp; &lt;eso&gt;</i></b></a>');
    const out = applySegments(doc, ['Read <a n="0"><b><i>this &amp; &lt;that&gt;</i></b></a>']);
    const link = out.content![0].content![1];
    expect(link.data).toEqual({ uri: "/revistavamos/x/" });
    expect(link.content![0]).toMatchObject({ value: "this & <that>", marks: [{ type: "bold" }, { type: "italic" }] });
  });

  it("rejects segments with broken tags or a wrong count", () => {
    const doc: RichNode = { nodeType: "document", content: [{ nodeType: "paragraph", content: [{ nodeType: "text", value: "a", marks: [] }] }] };
    expect(() => applySegments(doc, ["<b>a"])).toThrow(/Unclosed/);
    expect(() => applySegments(doc, ["a", "b"])).toThrow(/Expected 1/);
  });

  it("round-trips every post body in the snapshot unchanged", () => {
    for (const file of readdirSync(dir)) {
      const body = JSON.parse(readFileSync(path.join(dir, file), "utf8")).post.body?.json as RichNode | undefined;
      if (!body) continue;
      const rebuilt = applySegments(body, extractSegments(body));
      expect(normalise(rebuilt), file).toEqual(normalise(body));
    }
  });
});
