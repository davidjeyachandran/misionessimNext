import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts", "search-worker/shared/**/*.test.ts"],
    environment: "node",
  },
});
