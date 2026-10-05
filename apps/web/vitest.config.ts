import { defineConfig } from "vitest/config";

export default defineConfig({
  // Compile JSX exactly as the app does: the automatic runtime, so a component under test
  // needs no React import of its own.
  esbuild: { jsx: "automatic" },
  test: {
    // The end-to-end smoke test requires a real PostgreSQL instance and is opt-in only.
    exclude: ["node_modules/**", ".next/**", "dist/**", "src/smoke/**", "browser-tests/**"],
  },
});
