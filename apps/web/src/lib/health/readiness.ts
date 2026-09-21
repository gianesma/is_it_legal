import { parseWebEnv } from "@site-compliance/shared";
import { createRealScanApiEntry, createSharedScanApiComposition } from "../scan-api/compose";

export interface ScanReadinessDependencies {
  env(): unknown;
  /** Read-only probe on the shared pool (reused, never per-request). */
  checkDatabase(): Promise<boolean>;
  timeoutMs?: number;
}

function withTimeout(operation: () => Promise<boolean>, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    operation().then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(false);
      },
    );
  });
}

/**
 * Readiness: with the scan API disabled the web is ready without opening any pool or
 * connection; with it enabled, the validated configuration, the shared PostgreSQL pool and
 * the expected migration history are verified read-only. Every failure collapses into
 * false — configuration errors, unreachable database, missing or wrong-checksum migrations
 * and the bounded timeout — and nothing is ever applied automatically.
 */
export function createScanReadinessCheck(deps?: Partial<ScanReadinessDependencies>) {
  const readEnv = deps?.env ?? (() => process.env);
  const checkDatabase =
    deps?.checkDatabase ??
    createSharedScanApiComposition({
      env: readEnv,
      createEntry: createRealScanApiEntry(readEnv),
    }).checkReadiness;
  const timeoutMs = deps?.timeoutMs ?? 2000;
  return async (): Promise<boolean> => {
    try {
      if (!parseWebEnv(readEnv()).SCAN_API_ENABLED) return true;
    } catch {
      return false;
    }
    return withTimeout(checkDatabase, timeoutMs);
  };
}
