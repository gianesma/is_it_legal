import { randomUUID } from "node:crypto";
import { parsePostgresEnv, parseWebEnv } from "@site-compliance/shared";
import type { AccountResolution, ScanClaimOutcome } from "@site-compliance/shared";
import { parseScanQuotaConfig } from "@site-compliance/database";
import type { ScanQuotaConfig, ScanRepository } from "@site-compliance/database";
// Type only: the pool type travels from the package that owns it, and no pg code is imported here.
import type { PostgresPool } from "@site-compliance/database/postgres";
import type { ApplicationResult } from "@site-compliance/scanner-core/application";
import type { ScanApiApplication, ScanApiGate } from "./scan-api";

/**
 * The account surface a verified identity is linked through. Both operations are the existing
 * provider-neutral application ones: an identity that arrives here has already been verified by
 * the authentication layer, and no HTTP route can reach these methods directly.
 */
export interface ScanApiAccountSurface {
  resolveAccount(identity: unknown): Promise<ApplicationResult<AccountResolution>>;
  claimAnonymousScan(input: unknown): Promise<ApplicationResult<ScanClaimOutcome>>;
}

/** A fully initialized shared entry: one pool and one repository per web process. */
export interface ScanApiPoolEntry {
  application: ScanApiApplication;
  /**
   * The one repository of the process, on the same pool. The checkout composition reads its
   * purchase attempts and its notifications through this instance and never builds a second one.
   */
  repository: ScanRepository;
  /**
   * The single shared pool of the process. The authentication composition hands it to its own
   * adapter and never opens a second one, so a request can never create a connection of its own.
   */
  pool: PostgresPool;
  accounts: ScanApiAccountSurface;
  /** Read-only readiness probe on the shared pool; never creates or applies anything. */
  checkReadiness(): Promise<boolean>;
  dispose(): Promise<void>;
}

declare global {
  // Survives Next.js hot reload in development; never holds credentials or connection state.
  var scanApiCompositionState: { entry: Promise<ScanApiPoolEntry> | undefined } | undefined;
}

export interface SharedScanApiDependencies {
  env(): unknown;
  /** Built lazily, at most once per process until a failure or an explicit dispose. */
  createEntry(): Promise<ScanApiPoolEntry>;
}

function globalState(): { entry: Promise<ScanApiPoolEntry> | undefined } {
  const existing = globalThis.scanApiCompositionState;
  if (existing) return existing;
  const created = { entry: undefined };
  globalThis.scanApiCompositionState = created;
  return created;
}

/**
 * Lazy shared composition: the first enabled request initializes exactly one pool;
 * concurrent requests share the same promise; failures clear the state for a retry.
 */
export function createSharedScanApiComposition(deps: SharedScanApiDependencies) {
  const state = globalState();
  /** Lazily creates the single entry exactly once; failures clear the state for a retry. */
  const loadEntry = (): Promise<ScanApiPoolEntry> => {
    let entry = state.entry;
    if (!entry) {
      entry = deps.createEntry().then(
        (built) => {
          // Stabilize: later consumers await the resolved entry, never the failed attempt.
          // Never overwrite a newer entry created after an explicit dispose.
          if (state.entry === entry) state.entry = Promise.resolve(built);
          return built;
        },
        (error) => {
          if (state.entry === entry) state.entry = undefined;
          throw error;
        },
      );
      state.entry = entry;
    }
    return entry;
  };
  return {
    async loadApplication(): Promise<ScanApiApplication | null> {
      try {
        return (await loadEntry()).application;
      } catch {
        // Failure is reported as 503 by the handlers, never as an exception or a cause.
        return null;
      }
    },
    /**
     * The whole entry, for a composition that needs the shared pool and the account surface
     * (the authentication layer does). Never used per request to create a second pool.
     */
    async loadEntry(): Promise<ScanApiPoolEntry | null> {
      try {
        return await loadEntry();
      } catch {
        return null;
      }
    },
    /** Readiness reuses the same shared pool and retries after a failed initialization. */
    async checkReadiness(): Promise<boolean> {
      try {
        return await (await loadEntry()).checkReadiness();
      } catch {
        return false;
      }
    },
    /** Idempotent, test/shutdown only. Never invoked per request. */
    async dispose(): Promise<void> {
      const entry = state.entry;
      state.entry = undefined;
      if (!entry) return;
      const built = await entry.catch(() => undefined);
      await built?.dispose().catch(() => undefined);
    },
  };
}

/** Explicit configuration only: enabled quotas come from the validated web environment,
 * the local/test bypass disables them and production refuses both mismatches upstream. */
export function scanQuotaConfigFromEnv(input: unknown): ScanQuotaConfig {
  const web = parseWebEnv(input);
  if (!web.SCAN_RATE_LIMIT_ENABLED || web.SCAN_RATE_LIMIT_BYPASS)
    return parseScanQuotaConfig({ enabled: false });
  return parseScanQuotaConfig({
    enabled: true,
    limits: {
      windowSeconds: web.SCAN_RATE_LIMIT_WINDOW_SECONDS,
      clientPerWindow: web.SCAN_RATE_LIMIT_CLIENT_PER_WINDOW,
      originPerWindow: web.SCAN_RATE_LIMIT_ORIGIN_PER_WINDOW,
      globalActiveLimit: web.SCAN_RATE_LIMIT_GLOBAL_ACTIVE,
      retryAfterSeconds: web.SCAN_RATE_LIMIT_RETRY_AFTER_SECONDS,
    },
  });
}

/** Real entry: dynamic imports keep pg out of the module graph; nothing connects at import time. */
export function createRealScanApiEntry(env: () => unknown): () => Promise<ScanApiPoolEntry> {
  return async () => {
    const config = parsePostgresEnv(env());
    const quotas = scanQuotaConfigFromEnv(env());
    const [{ createPostgresPool, createPostgresScanRepository }, applicationModule] =
      await Promise.all([
        import("@site-compliance/database/postgres"),
        import("@site-compliance/scanner-core/application"),
      ]);
    const pool = createPostgresPool(config);
    try {
      const repository: ScanRepository = createPostgresScanRepository(pool, {
        leaseMs: config.SCAN_LEASE_MS,
        quotas,
      });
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
        application: {
          submit: (input) => application.submit(input),
          readStatus: (principal, id) => application.readStatus(principal, id),
          readReport: (principal, id) => application.readReport(principal, id),
        },
        repository,
        pool,
        accounts: {
          resolveAccount: (identity) => application.resolveAccount(identity),
          claimAnonymousScan: (input) => application.claimAnonymousScan(input),
        },
        checkReadiness: async () => {
          // Read-only: SELECT 1 and the schema_migrations comparison, nothing applied.
          const { checkScanDatabaseReadiness } = await import("@site-compliance/database/postgres");
          return checkScanDatabaseReadiness(pool);
        },
        dispose: async () => {
          await pool.end();
        },
      };
    } catch (error) {
      // Never leak a half-initialized pool: the shared wrapper clears state and retries.
      await pool.end().catch(() => undefined);
      throw error;
    }
  };
}

export interface ScanApiGateDeps {
  env(): unknown;
  loadApplication(): Promise<ScanApiApplication | null>;
  /** The verified account of a request, or null. Tests inject it; production composes it lazily. */
  resolveAccountId(headers: Headers): Promise<string | null>;
}

/**
 * The account seam every authenticated surface shares, composed at most once per process. The
 * modules are imported dynamically so no route pulls the authentication graph into its own, and
 * with authentication disabled nothing of that layer is imported at all: the resolver answers null
 * after reading one boolean. There is exactly one implementation, so the checkout route and the
 * scan reads can never disagree about who a request is.
 */
export function createLazyAccountResolver(): (headers: Headers) => Promise<string | null> {
  let resolveAccount: ((headers: Headers) => Promise<string | null>) | undefined;
  return async (headers: Headers): Promise<string | null> => {
    if (!resolveAccount) {
      const [{ createAuthGate }, { createAccountResolver }] = await Promise.all([
        import("../auth/composition"),
        import("../auth/session-account"),
      ]);
      resolveAccount = createAccountResolver(createAuthGate());
    }
    return resolveAccount(headers);
  };
}

export function createScanApiGate(deps: Partial<ScanApiGateDeps> = {}): ScanApiGate {
  const readEnv = deps.env ?? (() => process.env);
  const loadApplication =
    deps.loadApplication ??
    createSharedScanApiComposition({
      env: readEnv,
      createEntry: createRealScanApiEntry(readEnv),
    }).loadApplication;
  const resolveAccountId = deps.resolveAccountId ?? createLazyAccountResolver();
  return {
    isEnabled: () => parseWebEnv(readEnv()).SCAN_API_ENABLED,
    loadApplication,
    resolveAccountId,
  };
}
