import {
  managedScanJobSchema,
  runningScanPhaseSchema,
  scanReportSchema,
  publicScanErrorSchema,
} from "@site-compliance/shared";
import type {
  ManagedScanJob,
  RunningScanPhase,
  ScanReport,
  PublicScanError,
} from "@site-compliance/shared";
import type { JobMutationResult } from "./index.js";

export type Mutation =
  | { kind: "phase"; phase: RunningScanPhase }
  | { kind: "complete"; report: ScanReport }
  | { kind: "fail"; error: PublicScanError };

/** Pure shared transitions; repositories alone establish ownership atomically. */
export function transition(
  job: ManagedScanJob,
  mutation: Mutation,
  updatedAt: string,
): JobMutationResult {
  managedScanJobSchema.shape.updatedAt.parse(updatedAt);
  if (Date.parse(updatedAt) < Date.parse(job.updatedAt)) return { status: "invalid_state" };
  if (mutation.kind === "phase") {
    const phase = runningScanPhaseSchema.parse(mutation.phase);
    const before = runningScanPhaseSchema.options.findIndex((item) => item === job.phase);
    const after = runningScanPhaseSchema.options.indexOf(phase);
    if (after < before || after > before + 1) return { status: "invalid_state" };
    return { status: "updated", job: managedScanJobSchema.parse({ ...job, phase, updatedAt }) };
  }
  if (mutation.kind === "complete") {
    if (job.phase !== "finalizing") return { status: "invalid_state" };
    const report = scanReportSchema.parse(mutation.report);
    return {
      status: "updated",
      job: managedScanJobSchema.parse({
        ...job,
        status: report.job.status,
        phase: "completed",
        updatedAt,
        finishedAt: updatedAt,
        report,
      }),
    };
  }
  const error = publicScanErrorSchema.parse(mutation.error);
  return {
    status: "updated",
    job: managedScanJobSchema.parse({
      ...job,
      status: "failed",
      updatedAt,
      finishedAt: updatedAt,
      error,
    }),
  };
}
