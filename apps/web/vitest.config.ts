import { defineConfig } from "vitest/config";

export default defineConfig({
  // Compile JSX exactly as the app does: the automatic runtime, so a component under test
  // needs no React import of its own.
  esbuild: { jsx: "automatic" },
  test: {
    // Well above the five-second default: the authentication suite builds the pinned library over
    // the shared entry, and the parallel monorepo check compiles every package at the same time, so
    // a correct test can take several seconds of wall clock. A real hang still fails the run.
    testTimeout: 20_000,
    // The end-to-end smoke test and the integration suite require a real PostgreSQL instance and
    // are opt-in only; they run from their own configurations.
    exclude: [
      "node_modules/**",
      ".next/**",
      "dist/**",
      "src/smoke/**",
      "src/integration/**",
      "browser-tests/**",
    ],
  },
});
