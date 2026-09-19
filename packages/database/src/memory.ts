import {
  managedScanJobSchema,
  canonicalSubmissionKey,
  opaqueJobIdSchema,
  idempotencyKeySchema,
  runningScanPhaseSchema,
  scanReportSchema,
  publicScanErrorSchema,
} from "@site-compliance/shared";
import type { ManagedScanJob } from "@site-compliance/shared";
import type { ScanRepository, ScanClaim } from "./index.js";

/** No await inside read/check/write: atomic only within this instance and JS event loop. */
export function createMemoryScanRepository(): ScanRepository {
  const jobs = new Map<string, { job: ManagedScanJob; token?: string }>();
  const keys = new Map<string, string>();
  const reject = (): never => {
    throw new Error("Invalid repository operation");
  };
  function owned(id: string, token: string, updatedAt: string) {
    const record = jobs.get(id);
    if (!record || record.job.status !== "running" || record.token !== token) return reject();
    managedScanJobSchema.shape.updatedAt.parse(updatedAt);
    if (Date.parse(updatedAt) < Date.parse(record.job.updatedAt)) return reject();
    return record;
  }
  return {
    async createJob(input) {
      const job = managedScanJobSchema.parse(input);
      if (job.status !== "queued") return reject();
      if (job.idempotencyKey) {
        const previousId = keys.get(job.idempotencyKey);
        const previous = previousId ? jobs.get(previousId)?.job : undefined;
        if (previous)
          return canonicalSubmissionKey(previous) === canonicalSubmissionKey(job)
            ? { status: "existing", job: structuredClone(previous) }
            : { status: "conflict" };
      }
      if (jobs.has(job.id)) return reject();
      jobs.set(job.id, { job });
      if (job.idempotencyKey) keys.set(job.idempotencyKey, job.id);
      return { status: "created", job: structuredClone(job) };
    },
    async findJob(id) {
      return structuredClone(jobs.get(id)?.job ?? null);
    },
    async findByIdempotencyKey(key) {
      idempotencyKeySchema.parse(key);
      const id = keys.get(key);
      return structuredClone(id ? (jobs.get(id)?.job ?? null) : null);
    },
    async claimNext(claimedAt, token): Promise<ScanClaim | null> {
      managedScanJobSchema.shape.updatedAt.parse(claimedAt);
      opaqueJobIdSchema.parse(token);
      if ([...jobs.values()].some((record) => record.token === token)) return reject();
      const record = [...jobs.values()]
        .filter((record) => record.job.status === "queued")
        .sort(
          (a, b) =>
            Date.parse(a.job.createdAt) - Date.parse(b.job.createdAt) ||
            (a.job.id < b.job.id ? -1 : a.job.id > b.job.id ? 1 : 0),
        )[0];
      if (!record) return null;
      const job = managedScanJobSchema.parse({
        ...record.job,
        status: "running",
        phase: "validating_target",
        startedAt: claimedAt,
        updatedAt: claimedAt,
        attempt: record.job.attempt + 1,
      });
      record.job = job;
      record.token = token;
      return { job: structuredClone(job), token };
    },
    async updatePhase(id, token, phase, updatedAt) {
      const record = owned(id, token, updatedAt);
      runningScanPhaseSchema.parse(phase);
      const before = runningScanPhaseSchema.options.findIndex((item) => item === record.job.phase);
      const after = runningScanPhaseSchema.options.indexOf(phase);
      if (after < before || after > before + 1) return reject();
      record.job = managedScanJobSchema.parse({ ...record.job, phase, updatedAt });
      return structuredClone(record.job);
    },
    async completeJob(id, token, input, updatedAt) {
      const record = owned(id, token, updatedAt);
      if (record.job.phase !== "finalizing") return reject();
      const report = scanReportSchema.parse(input);
      const job = managedScanJobSchema.parse({
        ...record.job,
        status: report.job.status,
        phase: "completed",
        updatedAt,
        finishedAt: updatedAt,
        report,
      });
      jobs.set(id, { job });
      return structuredClone(job);
    },
    async failJob(id, token, input, updatedAt) {
      const record = owned(id, token, updatedAt);
      const error = publicScanErrorSchema.parse(input);
      const job = managedScanJobSchema.parse({
        ...record.job,
        status: "failed",
        updatedAt,
        finishedAt: updatedAt,
        error,
      });
      jobs.set(id, { job });
      return structuredClone(job);
    },
    async findReport(id) {
      return structuredClone(jobs.get(id)?.job.report ?? null);
    },
  };
}
