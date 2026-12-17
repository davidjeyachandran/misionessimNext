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
    // The search Worker's own dependencies (wrangler); its code is linted here.
    "search-worker/node_modules/**",
    "search-worker/.wrangler/**",
    // Third-party scripts captured with the WordPress mirror, not our code.
    "reference/mirror/**",
    // Gitignored scratch: translation tooling and per-edition VAMOS work.
    ".translation-work/**",
    "export/vamos-*/**",
  ]),
  {
    // Each issue file default-exports its article declaration as plain data;
    // naming the object first would only add noise.
    files: ["scripts/vamos/issues/**"],
    rules: { "import/no-anonymous-default-export": "off" },
  },
]);

export default eslintConfig;
