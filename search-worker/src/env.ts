// The binding shapes this Worker uses, declared structurally instead of via
// @cloudflare/workers-types. The real bindings satisfy them, and so do the
// small fakes in tests/unit/search-worker-*.test.ts, which keeps the Worker
// testable under the repo's normal vitest + tsc.

export interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface D1Like {
  prepare(sql: string): D1Statement;
}

export interface R2ObjectLike {
  arrayBuffer(): Promise<ArrayBuffer>;
  text(): Promise<string>;
}

export interface R2Like {
  get(key: string): Promise<R2ObjectLike | null>;
  put(key: string, value: string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  list(options: { prefix: string }): Promise<{ objects: Array<{ key: string; size: number; uploaded: Date }> }>;
}

export interface AiLike {
  run(model: string, input: { text: string[] }): Promise<unknown>;
}

export interface RateLimitLike {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  AI: AiLike;
  DB: D1Like;
  INDEX: R2Like;
  RL: RateLimitLike;
  /** Comma-separated sites to load: "sim,historias". */
  SITES: string;
  ALLOWED_ORIGINS: string;
  MIN_SCORE: string;
  MAX_RESULTS: string;
  DAILY_CAP: string;
  W_BM25: string;
  W_SEM: string;
  DUP_COS: string;
  /** Strict tier 4 only for queries of at most this many content words (rank.ts). */
  TIER4_MAX_TERMS?: string;
  /** "false" turns off the D1 search log (the dev Worker, so local testing stays out of the stats). */
  LOG_SEARCHES?: string;
  /** Cloudflare Access team domain, e.g. "misionessim.cloudflareaccess.com". Unset: /admin is closed. */
  ACCESS_TEAM_DOMAIN?: string;
  /** Access application audience (AUD) tag. Unset: /admin is closed. */
  ACCESS_AUD?: string;
}

export interface ScheduledControllerLike {
  cron: string;
  scheduledTime: number;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}
