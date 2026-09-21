import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Unit suites only: the real PostgreSQL suites in integration/ need a dedicated database and
    // an explicit destructive authorization, and are opt-in through vitest.database.config.ts.
    // The separation is by configuration, never by a shell glob and never by skipping on env.
    include: ["src/**/*.test.ts"],
    exclude: ["node_modules/**", "dist/**", "integration/**"],
  },
});
