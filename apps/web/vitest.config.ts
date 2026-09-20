import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // The end-to-end smoke test requires a real PostgreSQL instance and is opt-in only.
    exclude: ["node_modules/**", ".next/**", "dist/**", "src/smoke/**"],
  },
});
