import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineConfig } from "vitest/config";

// The real-PostgreSQL suite is opt-in and reuses the local database credentials of the database
// package. Nothing is printed, and every test refuses to run when the variable is absent.
const databaseEnv = new URL("../../packages/database/.env", import.meta.url);
if (existsSync(databaseEnv)) loadEnvFile(databaseEnv);

export default defineConfig({
  test: {
    include: ["src/integration/**/*.test.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
