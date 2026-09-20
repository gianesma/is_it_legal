import type { Pool, PoolClient } from "pg";
import {
  canonicalSubmissionKey,
  clientScopeHashSchema,
  managedScanJobSchema,
  opaqueJobIdSchema,
  idempotencyKeySchema,
  scanLeaseDurationSchema,
} from "@site-compliance/shared";
import type { ScanRepository, JobMutationResult } from "./index.js";
import {
  decodeJobRow,
  submissionFingerprint,
  timestamp,
  DatabaseOperationError,
} from "./postgres-mapping.js";
import { inTransaction } from "./postgres-pool.js";
import { transition } from "./transitions.js";
import type { Mutation } from "./transitions.js";
export { createPostgresPool } from "./postgres-pool.js";

export const CLAIM_NEXT_SQL = `
  WITH candidate AS (
    SELECT id FROM scan_jobs
    WHERE status = 'queued' OR (status = 'running' AND lease_expires_at <= clock_timestamp())
    ORDER BY created_at, id COLLATE "C"
    FOR UPDATE SKIP LOCKED LIMIT 1
  )
  UPDATE scan_jobs AS job SET status = 'running',
    phase = CASE WHEN job.status = 'queued' THEN 'validating_target' ELSE job.phase END,
    started_at = COALESCE(job.started_at, $1::timestamptz), updated_at = $1::timestamptz,
    attempt = job.attempt + 1, ownership_token = $2,
    lease_expires_at = clock_timestamp() + $3::integer * interval '1 millisecond'
  FROM candidate WHERE job.id = candidate.id RETURNING job.*`;

/** Every row passes through this decoder, including RETURNING and report-only reads. */
export function createPostgresScanRepository(
  pool: Pool,
  options: { leaseMs?: number } = {},
): ScanRepository {
  const leaseMs = scanLeaseDurationSchema.parse(options.leaseMs);
  async function read(query: string, ...values: string[]) {
    return inTransaction(pool, async (client) => {
      const result = await client.query<Record<string, unknown>>(query, values);
      return result.rows[0] ? decodeJobRow(result.rows[0]) : null;
    });
  }
  async function owned(client: PoolClient, id: string, token: string) {
    // Check the clock AFTER acquiring the row lock, never against a stale transaction timestamp.
    const result = await client.query<Record<string, unknown>>(
      "SELECT * FROM scan_jobs WHERE id = $1 FOR UPDATE",
      [id],
    );
    const row = result.rows[0];
    if (!row) return { status: "not_found" as const };
    const job = decodeJobRow(row);
    if (job.status !== "running") return { status: "invalid_state" as const };
    const valid = await client.query<{ valid: boolean }>(
      "SELECT ownership_token = $2 AND lease_expires_at > clock_timestamp() AS valid FROM scan_jobs WHERE id = $1",
      [id, token],
    );
    if (valid.rows[0]?.valid !== true) return { status: "ownership_lost" as const };
    return { job };
  }
  async function mutate(
    id: string,
    token: string,
    input: Mutation,
    updatedAt: string,
  ): Promise<JobMutationResult> {
    const mutation = structuredClone(input);
    return inTransaction(pool, async (client) => {
      const record = await owned(client, id, token);
      if ("status" in record) return record;
      const result = transition(
        record.job,
        mutation,
        timestamp(managedScanJobSchema.shape.updatedAt.parse(updatedAt)),
      );
      if (result.status !== "updated") return result;
      const job = result.job;
      const saved = await client.query<Record<string, unknown>>(
        `UPDATE scan_jobs SET
        status = $3, phase = $4, updated_at = $5, finished_at = $6, report = $7::jsonb, public_error = $8::jsonb,
        ownership_token = CASE WHEN $3 = 'running' THEN ownership_token ELSE NULL END,
        lease_expires_at = CASE WHEN $3 = 'running' THEN lease_expires_at ELSE NULL END
        WHERE id = $1 AND status = 'running' AND ownership_token = $2 AND lease_expires_at > clock_timestamp()
        RETURNING *`,
        [
          id,
          token,
          job.status,
          job.phase,
          job.updatedAt,
          job.finishedAt ?? null,
          job.report ? JSON.stringify(job.report) : null,
          job.error ? JSON.stringify(job.error) : null,
        ],
      );
      return saved.rows[0]
        ? { status: "updated", job: decodeJobRow(saved.rows[0]) }
        : { status: "ownership_lost" };
    });
  }
  return {
    async createJob(input) {
      const job = managedScanJobSchema.parse(input);
      if (job.status !== "queued") throw new DatabaseOperationError();
      return inTransaction(pool, async (client) => {
        const saved = await client.query<Record<string, unknown>>(
          `INSERT INTO scan_jobs
          (id, request, request_fingerprint, idempotency_key, client_scope_hash, catalog_version, status, phase, attempt, created_at, updated_at)
          VALUES ($1, $2::jsonb, $3, $4, $5, $6, 'queued', 'waiting', 0, $7, $7)
          ON CONFLICT (COALESCE(client_scope_hash, ''), idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING RETURNING *`,
          [
            job.id,
            JSON.stringify(job.request),
            submissionFingerprint(job),
            job.idempotencyKey ?? null,
            job.clientScopeHash ?? null,
            job.catalogVersion,
            job.createdAt,
          ],
        );
        if (saved.rows[0]) return { status: "created", job: decodeJobRow(saved.rows[0]) };
        // At READ COMMITTED this new statement sees the winner after ON CONFLICT waited for it.
        const previous = await client.query<Record<string, unknown>>(
          "SELECT * FROM scan_jobs WHERE idempotency_key = $1 AND COALESCE(client_scope_hash, '') = $2",
          [job.idempotencyKey, job.clientScopeHash ?? ""],
        );
        if (!previous.rows[0]) throw new DatabaseOperationError();
        const existing = decodeJobRow(previous.rows[0]);
        return canonicalSubmissionKey(existing) === canonicalSubmissionKey(job)
          ? { status: "existing", job: existing }
          : { status: "conflict" };
      });
    },
    async findJob(id) {
      return read("SELECT * FROM scan_jobs WHERE id = $1", id);
    },
    async findByIdempotencyKey(clientScopeHash, key) {
      idempotencyKeySchema.parse(key);
      if (clientScopeHash != null) clientScopeHashSchema.parse(clientScopeHash);
      return read(
        "SELECT * FROM scan_jobs WHERE idempotency_key = $1 AND COALESCE(client_scope_hash, '') = $2",
        key,
        clientScopeHash ?? "",
      );
    },
    async claimNext(claimedAt, token) {
      managedScanJobSchema.shape.updatedAt.parse(claimedAt);
      opaqueJobIdSchema.parse(token);
      return inTransaction(pool, async (client) => {
        const result = await client.query<Record<string, unknown>>(CLAIM_NEXT_SQL, [
          claimedAt,
          token,
          leaseMs,
        ]);
        const row = result.rows[0];
        return row
          ? { job: decodeJobRow(row), token, leaseExpiresAt: timestamp(row.lease_expires_at) }
          : null;
      });
    },
    async renewLease(id, token) {
      return inTransaction(pool, async (client) => {
        const record = await owned(client, id, token);
        if ("status" in record) return record;
        const result = await client.query<Record<string, unknown>>(
          `UPDATE scan_jobs
          SET lease_expires_at = GREATEST(lease_expires_at, clock_timestamp() + $3::integer * interval '1 millisecond')
          WHERE id = $1 AND ownership_token = $2 AND status = 'running' AND lease_expires_at > clock_timestamp()
          RETURNING *`,
          [id, token, leaseMs],
        );
        return result.rows[0]
          ? { status: "updated", job: decodeJobRow(result.rows[0]) }
          : { status: "ownership_lost" };
      });
    },
    async updatePhase(id, token, phase, updatedAt) {
      return mutate(id, token, { kind: "phase", phase }, updatedAt);
    },
    async completeJob(id, token, report, updatedAt) {
      return mutate(id, token, { kind: "complete", report }, updatedAt);
    },
    async failJob(id, token, error, updatedAt) {
      return mutate(id, token, { kind: "fail", error }, updatedAt);
    },
    async findReport(id) {
      return (await read("SELECT * FROM scan_jobs WHERE id = $1", id))?.report ?? null;
    },
  };
}
