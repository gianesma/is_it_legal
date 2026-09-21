import { randomUUID } from "node:crypto";
import { parsePostgresEnv, parseWorkerEnv } from "@site-compliance/shared";
import {
  createPostgresPool,
  createPostgresScanRepository,
} from "@site-compliance/database/postgres";
import { createScanExecutor } from "./executor.js";
import { createOfflineFixtureExecutor } from "./run-once.js";
import { abortableSleep, runWorkerLoop } from "./loop.js";
import type { WorkerLogger } from "./loop.js";
import type { WorkerHealthController } from "./health.js";

export type ParsedWorkerEnv = ReturnType<typeof parseWorkerEnv>;

/** Fixture: local/test opt-in only, refused in production. Network: explicit opt-in only. */
export function resolveWorkerExecutorMode(env: ParsedWorkerEnv): "fixture" | "network" {
  if (env.WORKER_FIXTURE_EXECUTOR) {
    if (env.NODE_ENV === "production")
      throw new Error("WORKER_FIXTURE_EXECUTOR is not allowed in production");
    return "fixture";
  }
  if (!env.SCAN_NETWORK_ENABLED)
    throw new Error("Worker daemon requires SCAN_NETWORK_ENABLED=true");
  return "network";
}

export interface WorkerDaemonDependencies {
  env: unknown;
  logger: WorkerLogger;
  onShutdown(handler: () => void): void;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  /** Optional health controller: readiness follows the daemon lifecycle exactly. */
  health?: WorkerHealthController;
}

/** PostgreSQL-only persistent loop. Opt-ins are validated before any connection is opened. */
export async function runWorkerDaemon(deps: WorkerDaemonDependencies): Promise<void> {
  const env = parseWorkerEnv(deps.env);
  if (env.SCAN_REPOSITORY !== "postgresql")
    throw new Error("Worker daemon requires SCAN_REPOSITORY=postgresql");
  if (!env.WORKER_RUN_DAEMON) throw new Error("Worker daemon requires WORKER_RUN_DAEMON=true");
  const mode = resolveWorkerExecutorMode(env);
  const config = parsePostgresEnv(deps.env);
  const pool = createPostgresPool(config);
  const controller = new AbortController();
  deps.onShutdown(() => controller.abort());
  const clock = () => new Date().toISOString();
  try {
    const repository = createPostgresScanRepository(pool, {
      leaseMs: env.SCAN_LEASE_MS,
      originLease: {
        leaseMs: env.SCAN_ORIGIN_LEASE_MS,
        cooldownMs: env.SCAN_ORIGIN_COOLDOWN_MS,
      },
    });
    deps.health?.setState("ready");
    await runWorkerLoop({
      repository,
      executor:
        mode === "fixture"
          ? createOfflineFixtureExecutor(clock)
          : createScanExecutor(clock, {
              userAgent: env.SCAN_USER_AGENT,
              robotsEnabled: env.SCAN_ROBOTS_ENABLED && !env.SCAN_ROBOTS_BYPASS,
              pacingMinIntervalMs: env.SCAN_PACING_MIN_INTERVAL_MS,
            }),
      clock,
      claimToken: randomUUID,
      sleep: deps.sleep ?? abortableSleep,
      logger: deps.logger,
      signal: controller.signal,
      // Validated configuration: the heartbeat renews both leases strictly before expiry
      // (production refuses SCAN_HEARTBEAT_MS >= either lease duration).
      heartbeatMs: env.SCAN_HEARTBEAT_MS,
    });
  } finally {
    // Shutdown: readiness drops immediately, then claiming stops, the active scan is aborted
    // and the pool closes; the job stays recoverable at lease expiry.
    deps.health?.setState("stopping");
    await pool.end();
    deps.logger.info("shutdown", { process: "worker" });
  }
}
