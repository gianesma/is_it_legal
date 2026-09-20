import { randomUUID } from "node:crypto";
import { parsePostgresEnv, parseWorkerEnv } from "@site-compliance/shared";
import {
  createPostgresPool,
  createPostgresScanRepository,
} from "@site-compliance/database/postgres";
import { createScanExecutor } from "./executor.js";
import { abortableSleep, runWorkerLoop } from "./loop.js";
import type { WorkerLogger } from "./loop.js";

export interface WorkerDaemonDependencies {
  env: unknown;
  logger: WorkerLogger;
  onShutdown(handler: () => void): void;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

/** PostgreSQL-only persistent loop. Opt-ins are validated before any connection is opened. */
export async function runWorkerDaemon(deps: WorkerDaemonDependencies): Promise<void> {
  const env = parseWorkerEnv(deps.env);
  if (env.SCAN_REPOSITORY !== "postgresql")
    throw new Error("Worker daemon requires SCAN_REPOSITORY=postgresql");
  if (!env.WORKER_RUN_DAEMON) throw new Error("Worker daemon requires WORKER_RUN_DAEMON=true");
  if (!env.SCAN_NETWORK_ENABLED)
    throw new Error("Worker daemon requires SCAN_NETWORK_ENABLED=true");
  const config = parsePostgresEnv(deps.env);
  const pool = createPostgresPool(config);
  const controller = new AbortController();
  deps.onShutdown(() => controller.abort());
  const clock = () => new Date().toISOString();
  try {
    const repository = createPostgresScanRepository(pool, { leaseMs: env.SCAN_LEASE_MS });
    await runWorkerLoop({
      repository,
      executor: createScanExecutor(clock),
      clock,
      claimToken: randomUUID,
      sleep: deps.sleep ?? abortableSleep,
      logger: deps.logger,
      signal: controller.signal,
    });
  } finally {
    // Shutdown: stop claiming, abort the active scan, close the pool; the job
    // stays running in PostgreSQL and becomes claimable again at lease expiry.
    await pool.end();
    deps.logger.info("worker_stopped");
  }
}
