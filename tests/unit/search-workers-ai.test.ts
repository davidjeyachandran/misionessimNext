import { describe, expect, it } from "vitest";
import { DIMS } from "../../search-worker/shared/index-format";
import { embedBatch } from "../../scripts/search/workers-ai";

const vec = (x: number) => Array.from({ length: DIMS }, (_, i) => (i === 0 ? x : 0));
const ok = (data: number[][]) =>
  new Response(JSON.stringify({ success: true, result: { shape: [data.length, DIMS], data } }), { status: 200 });

function fetchSequence(...responses: Array<Response | Error>) {
  const calls: RequestInit[] = [];
  const f = (async (_url: string, init: RequestInit) => {
    calls.push(init);
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next!;
  }) as unknown as typeof fetch;
  return { f, calls };
}

const config = (f: typeof fetch) => ({ accountId: "acc", token: "tok", fetch: f, backoffMs: 0 });

describe("embedBatch", () => {
  it("posts the texts and returns normalised vectors in order", async () => {
    const { f, calls } = fetchSequence(ok([vec(3), vec(-2)]));
    const out = await embedBatch(["uno", "dos"], config(f));
    expect(JSON.parse(String(calls[0].body))).toEqual({ text: ["uno", "dos"] });
    expect((calls[0].headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(out.map((v) => v[0])).toEqual([1, -1]);
  });

  it("retries 429, 5xx and network errors", async () => {
    const { f, calls } = fetchSequence(
      new Response("", { status: 429 }),
      new Response("", { status: 503 }),
      new Error("ECONNRESET"),
      ok([vec(1)]),
    );
    await expect(embedBatch(["uno"], config(f))).resolves.toHaveLength(1);
    expect(calls).toHaveLength(4);
  });

  it("does not retry an authentication error", async () => {
    const bad = new Response(JSON.stringify({ success: false, errors: [{ code: 10000, message: "Authentication error" }] }), {
      status: 401,
    });
    const { f, calls } = fetchSequence(bad);
    await expect(embedBatch(["uno"], config(f))).rejects.toThrow(/Authentication error/);
    expect(calls).toHaveLength(1);
  });

  it("rejects vectors of the wrong size or count", async () => {
    await expect(embedBatch(["uno"], config(fetchSequence(ok([[1, 2]])).f))).rejects.toThrow(/2 dims/);
    await expect(embedBatch(["uno", "dos"], config(fetchSequence(ok([vec(1)])).f))).rejects.toThrow(/1 vectors for 2/);
  });

  it("makes no request for an empty batch", async () => {
    const { f, calls } = fetchSequence();
    await expect(embedBatch([], config(f))).resolves.toEqual([]);
    expect(calls).toHaveLength(0);
  });
});
