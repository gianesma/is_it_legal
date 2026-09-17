import type { ScanJob, ScanReport } from "@site-compliance/shared";
export { parseDatabaseEnv } from "@site-compliance/shared";

export const PLANNED_DATABASE = "postgresql" as const;

/** Persistence port. No adapter or connection is created in this phase. */
export interface ScanRepository {
  createJob(job: ScanJob): Promise<void>;
  findJob(id: string): Promise<ScanJob | null>;
  /** Must atomically reject concurrent changes (optimistic locking). */
  updateJob(job: ScanJob, expectedStatus: ScanJob["status"]): Promise<boolean>;
  /** Must atomically store the terminal job plus immutable report. */
  completeJob(report: ScanReport, expectedStatus: ScanJob["status"]): Promise<boolean>;
  findReport(jobId: string): Promise<ScanReport | null>;
}
