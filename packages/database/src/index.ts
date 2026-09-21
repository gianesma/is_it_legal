import type {
  ManagedScanJob,
  ScanReport,
  PublicScanError,
  RunningScanPhase,
} from "@site-compliance/shared";
export { parseDatabaseEnv } from "@site-compliance/shared";
export { RepositoryUnavailableError } from "./errors.js";

export type CreateJobResult =
  | { status: "created" | "existing"; job: ManagedScanJob }
  | { status: "conflict" }
  /** One of the creation quotas was exhausted; the scope is deliberately not revealed. */
  | { status: "rate_limited"; retryAfterSeconds: number };
export * from "./quotas.js";
export interface ScanClaim {
  job: ManagedScanJob;
  token: string;
  leaseExpiresAt: string;
  /**
   * Origin lease acquired atomically with the job claim in the same transaction: one active
   * owner per origin across workers and pools. Carries only the SHA-256 digest of the
   * canonical origin — the origin itself never leaves the repository row computation, and
   * the digest is never written to API responses, logs or reports.
   */
  origin: { originHash: string; leaseExpiresAt: string };
}
export type JobMutationResult =
  | { status: "updated"; job: ManagedScanJob }
  | { status: "not_found" | "ownership_lost" | "invalid_state" };

/**
 * Tokens must be fresh for every acquisition. Lease time belongs to the repository clock.
 * Every running job holds an origin lease under the same ownership token: renewal updates
 * both leases atomically, and terminal finalization releases the origin lease (applying the
 * configured cooldown) in the same transaction that persists the terminal state — losing
 * either ownership aborts the worker with nothing persisted.
 */
export interface ScanRepository {
  createJob(job: ManagedScanJob): Promise<CreateJobResult>;
  findJob(id: string): Promise<ManagedScanJob | null>;
  /** Idempotency is unique per (clientScopeHash, key); a null scope means legacy global scope. */
  findByIdempotencyKey(clientScopeHash: string | null, key: string): Promise<ManagedScanJob | null>;
  claimNext(claimedAt: string, token: string): Promise<ScanClaim | null>;
  renewLease(id: string, token: string, originHash: string): Promise<JobMutationResult>;
  updatePhase(
    id: string,
    token: string,
    phase: RunningScanPhase,
    updatedAt: string,
  ): Promise<JobMutationResult>;
  completeJob(
    id: string,
    token: string,
    originHash: string,
    report: ScanReport,
    updatedAt: string,
  ): Promise<JobMutationResult>;
  failJob(
    id: string,
    token: string,
    originHash: string,
    error: PublicScanError,
    updatedAt: string,
  ): Promise<JobMutationResult>;
  findReport(jobId: string): Promise<ScanReport | null>;
}
export { createMemoryScanRepository } from "./memory.js";
