import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { parsePostgresEnv, parseTestDatabaseEnv } from "@site-compliance/shared";
import { createPostgresPool } from "./postgres-pool.js";
import { migrate } from "./migrations.js";

try {
  if (existsSync(".env")) loadEnvFile(".env");
  const config = process.argv.includes("--test")
    ? parseTestDatabaseEnv(process.env)
    : parsePostgresEnv(process.env);
  const pool = createPostgresPool(config);
  try {
    await migrate(pool);
    console.info("Database migrations applied");
  } finally {
    await pool.end();
  }
} catch {
  console.error("Database migration failed; verify configuration and migration history");
  process.exitCode = 1;
}
