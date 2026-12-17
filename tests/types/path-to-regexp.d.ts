// Next.js vendors path-to-regexp (v6) without type declarations. Only the
// tests import it, to check vercel.json patterns match the way Vercel does.
declare module "next/dist/compiled/path-to-regexp" {
  export interface Key {
    name: string | number;
    prefix: string;
    suffix: string;
    pattern: string;
    modifier: string;
  }
  export function pathToRegexp(
    path: string,
    keys?: Key[],
    options?: { strict?: boolean; sensitive?: boolean; end?: boolean },
  ): RegExp;
}
