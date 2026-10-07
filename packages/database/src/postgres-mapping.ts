import { createHash } from "node:crypto";
import {
  canonicalSubmissionKey,
  checkoutIntentSchema,
  managedScanJobSchema,
  opaqueJobIdSchema,
  reportEntitlementSchema,
} from "@site-compliance/shared";
import type { CheckoutIntent, ManagedScanJob, ReportEntitlement } from "@site-compliance/shared";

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

/**
 * The stored purchase attempt, read back through the closed schema. The provider's identifier is
 * optional in the column and required by the two states that hold one, so a row contradicting that
 * invariant fails here instead of being read as a state it can never legally be in.
 */
export function decodeCheckoutIntentRow(input: unknown): CheckoutIntent {
  try {
    if (!isRow(input)) throw new DatabaseOperationError();
    return checkoutIntentSchema.parse({
      id: input.id,
      accountId: input.account_id,
      scanId: input.scan_id,
      productCode: input.product_code,
      provider: input.provider,
      status: input.status,
      providerTransactionId: input.provider_transaction_id ?? null,
      errorCode: input.error_code ?? null,
      createdAt: timestamp(input.created_at),
      updatedAt: timestamp(input.updated_at),
      expiresAt: timestamp(input.expires_at),
    });
  } catch {
    throw new DatabaseOperationError();
  }
}

/**
 * Every entitlement read must project the resolved state with `ENTITLEMENT_STATE_SQL`, so the
 * three observable states are decided once, by the database clock, in a single place. There is
 * deliberately no fallback: a row that arrives without a resolved state fails the closed schema
 * and is reported as a database operation error rather than being read as active.
 */
export function decodeEntitlementRow(input: unknown): ReportEntitlement {
  try {
    if (!isRow(input)) throw new DatabaseOperationError();
    return reportEntitlementSchema.parse({
      id: input.id,
      accountId: input.account_id,
      scanId: input.scan_id,
      productCode: input.product_code,
      state: input.state,
      grantedAt: timestamp(input.granted_at),
      expiresAt: input.expires_at == null ? null : timestamp(input.expires_at),
      revokedAt: input.revoked_at == null ? null : timestamp(input.revoked_at),
      provider: input.provider,
      externalReference: input.external_reference ?? null,
      createdAt: timestamp(input.created_at),
      updatedAt: timestamp(input.updated_at),
    });
  } catch {
    throw new DatabaseOperationError();
  }
}
