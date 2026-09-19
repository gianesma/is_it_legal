import type {
  ManagedScanJob,
  ScanReport,
  PublicScanError,
  RunningScanPhase,
} from "@site-compliance/shared";
export { parseDatabaseEnv } from "@site-compliance/shared";

export const PLANNED_DATABASE = "postgresql" as const;

export type CreateJobResult =
  { status: "created" | "existing"; job: ManagedScanJob } | { status: "conflict" };
export interface ScanClaim {
  job: ManagedScanJob;
  token: string;
}

/** Single scheduling port. A future SQL implementation must preserve these atomic operations. */
export interface ScanRepository {
  createJob(job: ManagedScanJob): Promise<CreateJobResult>;
  findJob(id: string): Promise<ManagedScanJob | null>;
  findByIdempotencyKey(key: string): Promise<ManagedScanJob | null>;
  claimNext(claimedAt: string, token: string): Promise<ScanClaim | null>;
  updatePhase(
    id: string,
    token: string,
    phase: RunningScanPhase,
    updatedAt: string,
  ): Promise<ManagedScanJob>;
  completeJob(
    id: string,
    token: string,
    report: ScanReport,
    updatedAt: string,
  ): Promise<ManagedScanJob>;
  failJob(
    id: string,
    token: string,
    error: PublicScanError,
    updatedAt: string,
  ): Promise<ManagedScanJob>;
  findReport(jobId: string): Promise<ScanReport | null>;
}
export { createMemoryScanRepository } from "./memory.js";
