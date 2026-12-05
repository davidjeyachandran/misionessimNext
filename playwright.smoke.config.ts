import { defineConfig, devices } from "@playwright/test";

/**
 * Read-only smoke test for a deployed site (tests/smoke/). Starts no server
 * and submits no forms, so it is safe against production:
 *
 *   yarn test:smoke                                       # https://misionessim.org
 *   SMOKE_BASE_URL=https://<preview>.vercel.app yarn test:smoke
 *   SMOKE_BASE_URL=http://localhost:3000 yarn test:smoke  # a local `yarn start`
 */
export default defineConfig({
  testDir: "./tests/smoke",
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: 4,
  retries: 1,
  reporter: [["list"]],
  use: {
    ...devices["Desktop Chrome"],
    // Wide enough that the header shows the menu rather than the hamburger.
    viewport: { width: 1440, height: 900 },
    baseURL: process.env.SMOKE_BASE_URL ?? "https://misionessim.org",
  },
});
