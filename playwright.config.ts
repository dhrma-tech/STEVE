import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a running app (pnpm db:local, pnpm dev, pnpm worker, seeded with pnpm db:seed).
 * E2E_BASE_URL defaults to http://localhost:3000. Screenshots go to E2E_SHOTS (default test-results/shots).
 */
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1360, height: 900 } } }]
});
