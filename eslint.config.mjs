import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Cloudflare Worker code is linted/typed by search-worker/ itself; its
    // shared/ module stays covered here.
    "search-worker/src/**",
    "search-worker/test/**",
    "search-worker/node_modules/**",
  ]),
]);

export default eslintConfig;
