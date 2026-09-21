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
}
export type JobMutationResult =
  | { status: "updated"; job: ManagedScanJob }
  | { status: "not_found" | "ownership_lost" | "invalid_state" };

/** Tokens must be fresh for every acquisition. Lease time belongs to the repository clock. */
export interface ScanRepository {
  createJob(job: ManagedScanJob): Promise<CreateJobResult>;
  findJob(id: string): Promise<ManagedScanJob | null>;
  /** Idempotency is unique per (clientScopeHash, key); a null scope means legacy global scope. */
  findByIdempotencyKey(clientScopeHash: string | null, key: string): Promise<ManagedScanJob | null>;
  claimNext(claimedAt: string, token: string): Promise<ScanClaim | null>;
  renewLease(id: string, token: string): Promise<JobMutationResult>;
  updatePhase(
    id: string,
    token: string,
    phase: RunningScanPhase,
    updatedAt: string,
  ): Promise<JobMutationResult>;
  completeJob(
    id: string,
    token: string,
    report: ScanReport,
    updatedAt: string,
  ): Promise<JobMutationResult>;
  failJob(
    id: string,
    token: string,
    error: PublicScanError,
    updatedAt: string,
  ): Promise<JobMutationResult>;
  findReport(jobId: string): Promise<ScanReport | null>;
}
export { createMemoryScanRepository } from "./memory.js";
