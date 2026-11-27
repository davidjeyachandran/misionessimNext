// Embeddings through the Workers AI REST API (index build only; the Worker
// uses its AI binding at query time). Same model on both sides.

import { DIMS, MODEL, l2normalize } from "../../search-worker/shared/index-format";

export interface WorkersAiConfig {
  accountId: string;
  token: string;
  /** Injectable for tests. */
  fetch?: typeof fetch;
  /** Retries after the first attempt, for 429/5xx/network errors. */
  retries?: number;
  /** Base backoff in ms (doubles per retry). */
  backoffMs?: number;
}

export function workersAiFromEnv(): WorkersAiConfig {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_AI_TOKEN;
  if (!accountId || !token) {
    throw new Error("CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_AI_TOKEN not set (see docs/search-plan.md P0)");
  }
  return { accountId, token };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Embed a batch of texts; returns L2-normalised vectors in input order. */
export async function embedBatch(texts: string[], config: WorkersAiConfig): Promise<Float32Array[]> {
  if (texts.length === 0) return [];
  const doFetch = config.fetch ?? fetch;
  const retries = config.retries ?? 3;
  const backoff = config.backoffMs ?? 2000;
  const url = `https://api.cloudflare.com/client/v4/accounts/${config.accountId}/ai/run/${MODEL}`;

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(backoff * 2 ** (attempt - 1));
    let res: Response;
    try {
      res = await doFetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ text: texts }),
      });
    } catch (err) {
      lastError = err;
      continue;
    }
    if (res.status === 429 || res.status >= 500) {
      lastError = new Error(`Workers AI HTTP ${res.status}`);
      continue;
    }
    const json = (await res.json()) as {
      success?: boolean;
      errors?: unknown;
      result?: { data?: number[][] };
    };
    if (!res.ok || !json.success || !json.result?.data) {
      // 4xx other than 429 won't improve on retry (bad token, bad input).
      throw new Error(`Workers AI HTTP ${res.status}: ${JSON.stringify(json.errors ?? json)}`);
    }
    const data = json.result.data;
    if (data.length !== texts.length) {
      throw new Error(`Workers AI returned ${data.length} vectors for ${texts.length} texts`);
    }
    return data.map((v, i) => {
      if (v.length !== DIMS) throw new Error(`vector ${i} has ${v.length} dims, expected ${DIMS}`);
      return l2normalize(v);
    });
  }
  throw new Error(`Workers AI failed after ${retries + 1} attempts: ${String(lastError)}`);
}

/** Rough token estimate for the run summary (the API doesn't report usage). */
export function estimateTokens(texts: string[]): number {
  return Math.round(texts.reduce((sum, t) => sum + t.split(/\s+/).length, 0) * 1.4);
}
