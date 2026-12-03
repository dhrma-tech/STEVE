import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) }
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
    clearMocks: true,
    globalSetup: ["./tests/global-setup.ts"],
    setupFiles: ["./tests/setup-db.ts"],
    testTimeout: 30000,
    hookTimeout: 30000,
    // Every file clones its own Postgres database; more than a few at once starves a laptop-sized embedded cluster.
    maxWorkers: 4,
    // The worker sweep would otherwise start daily briefings in unrelated tests; briefing tests turn it on.
    env: { DAILY_BRIEFINGS: "off" }
  }
});
