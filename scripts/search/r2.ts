// Minimal R2 client over its S3-compatible API (index build only; the Worker
// reads R2 through its binding). Signed with aws4fetch.

import { AwsClient } from "aws4fetch";

export const BUCKET = "misionessim-search";

/** The storage operations publish-index needs; R2 in production, a Map in tests. */
export interface ObjectStore {
  get(key: string): Promise<Uint8Array | null>;
  put(key: string, body: Uint8Array | string, contentType: string): Promise<void>;
  /** Every key under `prefix`. */
  list(prefix: string): Promise<string[]>;
  delete(key: string): Promise<void>;
}

export function r2FromEnv(bucket = BUCKET): ObjectStore {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY not set (see docs/search-plan.md P0)");
  }
  const aws = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto" });
  const base = `https://${accountId}.r2.cloudflarestorage.com/${bucket}`;
  const objectUrl = (key: string) => `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;

  const check = async (res: Response, what: string) => {
    if (!res.ok) throw new Error(`R2 ${what} failed: HTTP ${res.status} ${await res.text()}`);
  };

  return {
    async get(key) {
      const res = await aws.fetch(objectUrl(key));
      if (res.status === 404) return null;
      await check(res, `GET ${key}`);
      return new Uint8Array(await res.arrayBuffer());
    },
    async put(key, body, contentType) {
      const res = await aws.fetch(objectUrl(key), {
        method: "PUT",
        body: typeof body === "string" ? body : (body as Uint8Array<ArrayBuffer>),
        headers: { "Content-Type": contentType },
      });
      await check(res, `PUT ${key}`);
    },
    async list(prefix) {
      const keys: string[] = [];
      let token: string | undefined;
      do {
        const params = new URLSearchParams({ "list-type": "2", prefix });
        if (token) params.set("continuation-token", token);
        const res = await aws.fetch(`${base}?${params}`);
        await check(res, `LIST ${prefix}`);
        const xml = await res.text();
        for (const m of xml.matchAll(/<Key>([^<]*)<\/Key>/g)) keys.push(decodeXml(m[1]));
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml)
          ? decodeXml(/<NextContinuationToken>([^<]*)<\/NextContinuationToken>/.exec(xml)?.[1] ?? "")
          : undefined;
      } while (token);
      return keys;
    },
    async delete(key) {
      const res = await aws.fetch(objectUrl(key), { method: "DELETE" });
      if (res.status !== 404) await check(res, `DELETE ${key}`);
    },
  };
}

function decodeXml(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** In-memory store for tests and dry runs. */
export function memoryStore(initial: Record<string, Uint8Array | string> = {}): ObjectStore & {
  data: Map<string, Uint8Array>;
  puts: string[];
} {
  const enc = new TextEncoder();
  const data = new Map<string, Uint8Array>(
    Object.entries(initial).map(([k, v]) => [k, typeof v === "string" ? enc.encode(v) : v]),
  );
  const puts: string[] = [];
  return {
    data,
    puts,
    async get(key) {
      return data.get(key) ?? null;
    },
    async put(key, body) {
      puts.push(key);
      data.set(key, typeof body === "string" ? enc.encode(body) : body);
    },
    async list(prefix) {
      return [...data.keys()].filter((k) => k.startsWith(prefix));
    },
    async delete(key) {
      data.delete(key);
    },
  };
}
