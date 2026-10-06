import { createHash } from "node:crypto";
import {
  canonicalSubmissionKey,
  managedScanJobSchema,
  opaqueJobIdSchema,
} from "@site-compliance/shared";
import type { ManagedScanJob } from "@site-compliance/shared";

export class DatabaseOperationError extends Error {
  constructor(
    readonly code: "operation_failed" | "migration_history_mismatch" = "operation_failed",
    cause?: unknown,
  ) {
    super(
      code === "migration_history_mismatch"
        ? "Migration history mismatch"
        : "Database operation failed",
      { cause },
    );
    this.name = "DatabaseOperationError";
  }
}
export function submissionFingerprint(
  job: Pick<ManagedScanJob, "request" | "catalogVersion">,
): string {
  return createHash("sha256").update(canonicalSubmissionKey(job), "utf8").digest("hex");
}
function isRow(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
export function timestamp(value: unknown): string {
  if (!(value instanceof Date) && typeof value !== "string") throw new DatabaseOperationError();
  return new Date(value).toISOString();
}
/** JSONB ordering is immaterial: existing schemas canonicalize and validate every JSON value. */
export function decodeJobRow(input: unknown): ManagedScanJob {
  try {
    if (!isRow(input)) throw new DatabaseOperationError();
    const job = managedScanJobSchema.parse({
      id: input.id,
      request: input.request,
      catalogVersion: input.catalog_version,
      status: input.status,
      phase: input.phase,
      attempt: input.attempt,
      createdAt: timestamp(input.created_at),
      updatedAt: timestamp(input.updated_at),
      ...(input.started_at != null ? { startedAt: timestamp(input.started_at) } : {}),
      ...(input.finished_at != null ? { finishedAt: timestamp(input.finished_at) } : {}),
      ...(input.idempotency_key != null ? { idempotencyKey: input.idempotency_key } : {}),
      ...(input.client_scope_hash != null ? { clientScopeHash: input.client_scope_hash } : {}),
      ...(input.account_id != null ? { accountId: input.account_id } : {}),
      ...(input.report != null ? { report: input.report } : {}),
      ...(input.public_error != null ? { error: input.public_error } : {}),
    });
    if (input.request_fingerprint !== submissionFingerprint(job))
      throw new DatabaseOperationError();
    if (job.status === "running") {
      opaqueJobIdSchema.parse(input.ownership_token);
      timestamp(input.lease_expires_at);
    } else if (input.ownership_token != null || input.lease_expires_at != null)
      throw new DatabaseOperationError();
    return job;
  } catch {
    throw new DatabaseOperationError();
  }
}
