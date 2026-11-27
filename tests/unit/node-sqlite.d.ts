// node:sqlite (Node 22.13+) as used by the D1 stand-in in search-worker.test.ts.
// The repo's @types/node is v20, which predates the module.
declare module "node:sqlite" {
  interface StatementSync {
    run(...params: unknown[]): unknown;
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  }
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
  }
}
