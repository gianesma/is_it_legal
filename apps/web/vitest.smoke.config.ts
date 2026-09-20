import { defineConfig } from "vitest/config";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

// Local database credentials are never printed; the dedicated test database is required.
const databaseEnv = new URL("../../packages/database/.env", import.meta.url);
if (existsSync(databaseEnv)) loadEnvFile(databaseEnv);

export default defineConfig({
  test: {
    include: ["src/smoke/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 90_000,
    hookTimeout: 120_000,
  },
});
