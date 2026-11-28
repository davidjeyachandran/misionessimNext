// In-memory stand-ins for the search Worker's bindings, shared by the
// search-worker*.test.ts files.
import { readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { D1Like, D1Statement, R2Like } from "../../../search-worker/src/env";

/** node:sqlite behind the D1 statement API, with the real migration applied. */
export function fakeD1(): D1Like & { db: DatabaseSync } {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(path.join(process.cwd(), "search-worker/migrations/0001_init.sql"), "utf8"));
  const statement = (sql: string, values: unknown[] = []): D1Statement => ({
    bind: (...v) => statement(sql, v),
    first: async <T>() => (db.prepare(sql).get(...(values as never[])) as T) ?? null,
    all: async <T>() => ({ results: db.prepare(sql).all(...(values as never[])) as T[] }),
    run: async () => db.prepare(sql).run(...(values as never[])),
  });
  return { db, prepare: (sql) => statement(sql) };
}

/** R2 over a Map (strings or bytes). */
export function fakeR2(store: Map<string, Uint8Array | string> = new Map()): R2Like & {
  store: Map<string, Uint8Array | string>;
} {
  const bytes = (v: Uint8Array | string) => (typeof v === "string" ? new TextEncoder().encode(v) : v);
  return {
    store,
    get: async (key) => {
      const v = store.get(key);
      if (v === undefined) return null;
      const b = bytes(v);
      return {
        arrayBuffer: async () => b.slice().buffer as ArrayBuffer,
        text: async () => new TextDecoder().decode(b),
      };
    },
    put: async (key, value) => {
      store.set(key, value);
    },
    list: async ({ prefix }) => ({
      objects: [...store.keys()]
        .filter((k) => k.startsWith(prefix))
        .map((key) => ({ key, size: bytes(store.get(key)!).byteLength, uploaded: new Date(0) })),
    }),
  };
}
