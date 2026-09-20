import { randomUUID } from "node:crypto";
import { parsePostgresEnv, parseWebEnv } from "@site-compliance/shared";
import type { ScanRepository } from "@site-compliance/database";
import type { ScanApiApplication, ScanApiGate } from "./scan-api";

/** Structural seam only; the real module is loaded lazily so pg never enters the import graph. */
export interface ScanApiPostgresModule {
  createPostgresPool(config: unknown): { end(): Promise<void> };
  createPostgresScanRepository(
    pool: { end(): Promise<void> },
    options?: { leaseMs?: number },
  ): ScanRepository;
}

export interface ScanApiCompositionDeps {
  env(): unknown;
  loadPostgres(): Promise<ScanApiPostgresModule>;
}

/** Repository composition for submit/read only; lazy, never at import time. */
export function createScanApiComposition(deps: Partial<ScanApiCompositionDeps> = {}) {
  const readEnv = deps.env ?? (() => process.env);
  const loadPostgres = deps.loadPostgres ?? (() => import("@site-compliance/database/postgres"));
  return async function loadScanApiApplication(): Promise<ScanApiApplication | null> {
    let config;
    try {
      config = parsePostgresEnv(readEnv());
    } catch {
      // Repository not configured: the v1 contract answers 503, never a memory fallback.
      return null;
    }
    try {
      const [{ createPostgresPool, createPostgresScanRepository }, applicationModule] =
        await Promise.all([loadPostgres(), import("@site-compliance/scanner-core/application")]);
      const pool = createPostgresPool(config);
      const repository = createPostgresScanRepository(pool, { leaseMs: config.SCAN_LEASE_MS });
      const { createScanApplication, ScanExecutionError } = applicationModule;
      const application = createScanApplication({
        repository,
        // Execution stays a worker decision; this composition only serves submit/read.
        executor: {
          execute: async () => {
            throw new ScanExecutionError("internal_error");
          },
        },
        id: randomUUID,
        claimToken: randomUUID,
        clock: () => new Date().toISOString(),
      });
      return {
        submit: (input) => application.submit(input),
        read: (id, clientScopeHash) => application.read(id, clientScopeHash),
      };
    } catch {
      // Composition or pool failure is reported as dependency unavailability, never as a cause.
      return null;
    }
  };
}

export interface ScanApiGateDeps {
  env(): unknown;
  loadApplication(): Promise<ScanApiApplication | null>;
}

export function createScanApiGate(deps: Partial<ScanApiGateDeps> = {}): ScanApiGate {
  const readEnv = deps.env ?? (() => process.env);
  const loadApplication = deps.loadApplication ?? createScanApiComposition({ env: readEnv });
  return {
    isEnabled: () => parseWebEnv(readEnv()).SCAN_API_ENABLED,
    loadApplication,
  };
}
