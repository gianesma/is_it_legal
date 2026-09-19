import { randomUUID } from "node:crypto";
import { parsePostgresEnv } from "@site-compliance/shared";
import {
  createPostgresPool,
  createPostgresScanRepository,
} from "@site-compliance/database/postgres";
import { createScanApplication } from "@site-compliance/scanner-core/application";
import { createOfflineFixtureExecutor } from "./run-once.js";

/** Explicit persistent queue, one acquisition only. Never seeds jobs or runs migrations. */
export async function runPostgresOnce(input: unknown) {
  const config = parsePostgresEnv(input);
  const pool = createPostgresPool(config);
  try {
    const clock = () => new Date().toISOString();
    const application = createScanApplication({
      repository: createPostgresScanRepository(pool, { leaseMs: config.SCAN_LEASE_MS }),
      executor: createOfflineFixtureExecutor(clock),
      clock,
      id: randomUUID,
      claimToken: randomUUID,
    });
    const result = await application.runNext();
    if (!result.ok) throw new Error("Worker operation failed");
    return result.value;
  } finally {
    await pool.end();
  }
}
