import type {
  AccountLookup,
  AccountResolution,
  ExternalIdentity,
  ManagedScanJob,
  ScanClaimOutcome,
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

/** One anonymous → account ownership transfer. The scope and the account are both inputs. */
export interface AnonymousScanClaim {
  scanId: string;
  clientScopeHash: string;
  accountId: string;
}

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
  /**
   * Idempotent resolution of an external identity. The first call for a pair creates the account;
   * every later call — including a concurrent one — resolves to that same account, never a second
   * one. The pair is never returned, logged or reported: an internal account identifier is the
   * only value that crosses this boundary.
   */
  createOrResolveAccount(
    identity: ExternalIdentity,
    accountId: string,
    createdAt: string,
  ): Promise<AccountResolution>;
  /** Sanitized lookup: an unknown pair is not distinguishable from an empty one. */
  findAccountId(identity: ExternalIdentity): Promise<AccountLookup>;
  /**
   * Atomic claim of an anonymously created scan. A job of the given scope that no account owns is
   * associated with the account; repeating it for the same account is idempotent; a wrong scope,
   * an unknown job and a job owned by a different account are all reported as `not_found`, so the
   * existence of the job is never enumerable. Exactly one account can win a concurrent claim.
   *
   * Only the ownership column changes: request, status, phase, report, lease, idempotency key and
   * the creation quotas are left untouched, and the claim is valid in every lifecycle state.
   */
  claimAnonymousScan(claim: AnonymousScanClaim): Promise<ScanClaimOutcome>;
}
export { createMemoryScanRepository } from "./memory.js";
