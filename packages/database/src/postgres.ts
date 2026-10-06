import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  accountIdSchema,
  accountLookupSchema,
  accountResolutionSchema,
  canonicalSubmissionKey,
  clientScopeHashSchema,
  externalIdentitySchema,
  managedScanJobSchema,
  opaqueJobIdSchema,
  idempotencyKeySchema,
  scanClaimOutcomeSchema,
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
import { originKeySha256, parseScanQuotaConfig, windowStartOf } from "./quotas.js";
import type { ScanQuotaConfig } from "./quotas.js";
export { createPostgresPool } from "./postgres-pool.js";
export type { PostgresPool } from "./postgres-pool.js";
export { runScanRetention } from "./retention.js";
export type { ScanRetentionConfig, ScanRetentionOutcome } from "./retention.js";
export { checkScanDatabaseReadiness } from "./readiness.js";

/** Serializes scan creation across processes; the migration lock uses a different key. */
const SCAN_CREATION_LOCK = 1935892851;

/** Advisory-lock namespace for external identity resolution; distinct from every other key. */
const ACCOUNT_IDENTITY_LOCK = 1935892852;

/** Origin hash format, shared with the migration CHECK and the quota counters. */
const ORIGIN_HASH_PATTERN = /^[0-9a-f]{64}$/;

/**
 * Claim works on a bounded candidate batch (FOR UPDATE SKIP LOCKED), and each candidate's
 * origin lease is acquired before the job itself; both run in one transaction. A candidate
 * whose origin is held by another worker or still in cooldown is skipped for the next one,
 * so a busy head never blocks other origins and no aggressive retry loop exists.
 */
const CLAIM_CANDIDATES_SQL = `
  SELECT id, request FROM scan_jobs
  WHERE status = 'queued' OR (status = 'running' AND lease_expires_at <= clock_timestamp())
  ORDER BY created_at, id COLLATE "C"
  FOR UPDATE SKIP LOCKED LIMIT 32`;
const ACQUIRE_ORIGIN_SQL = `
  INSERT INTO scan_origin_leases
    (origin_hash, owner_token, scan_job_id, acquired_at, expires_at, released_at, next_allowed_at)
  VALUES ($1, $2, $3, clock_timestamp(), clock_timestamp() + $4::integer * interval '1 millisecond',
          NULL, clock_timestamp())
  ON CONFLICT (origin_hash) DO UPDATE
    SET owner_token = EXCLUDED.owner_token,
        scan_job_id = EXCLUDED.scan_job_id,
        acquired_at = clock_timestamp(),
        expires_at = clock_timestamp() + $4::integer * interval '1 millisecond',
        released_at = NULL,
        next_allowed_at = clock_timestamp()
    WHERE (scan_origin_leases.owner_token IS NULL AND scan_origin_leases.next_allowed_at <= clock_timestamp())
       OR (scan_origin_leases.owner_token IS NOT NULL AND scan_origin_leases.expires_at <= clock_timestamp())
  RETURNING expires_at`;
const CLAIM_JOB_SQL = `
  UPDATE scan_jobs AS job SET status = 'running',
    phase = CASE WHEN job.status = 'queued' THEN 'validating_target' ELSE job.phase END,
    started_at = COALESCE(job.started_at, $1::timestamptz), updated_at = $1::timestamptz,
    attempt = job.attempt + 1, ownership_token = $2,
    lease_expires_at = clock_timestamp() + $3::integer * interval '1 millisecond'
  WHERE job.id = $4
    AND (job.status = 'queued' OR (job.status = 'running' AND job.lease_expires_at <= clock_timestamp()))
  RETURNING job.*`;
const RENEW_ORIGIN_SQL = `
  UPDATE scan_origin_leases
  SET expires_at = clock_timestamp() + $3::integer * interval '1 millisecond'
  WHERE origin_hash = $1 AND owner_token = $2 AND expires_at > clock_timestamp()`;
const RELEASE_ORIGIN_SQL = `
  UPDATE scan_origin_leases
  SET owner_token = NULL, scan_job_id = NULL, expires_at = NULL,
      released_at = clock_timestamp(),
      next_allowed_at = clock_timestamp() + $2::integer * interval '1 millisecond'
  WHERE origin_hash = $1 AND owner_token = $3 AND expires_at > clock_timestamp()`;
/** Identity resolution reads by primary key only; the pair is never selected back into a result. */
const FIND_ACCOUNT_SQL = `
  SELECT account_id FROM account_identities WHERE provider = $1 AND subject = $2`;
/** The claim writes the ownership column alone: a row is claimable only while unclaimed. */
const CLAIM_SCAN_SQL = `
  UPDATE scan_jobs SET account_id = $3
  WHERE id = $1 AND client_scope_hash = $2 AND account_id IS NULL
  RETURNING *`;
/** Replay check: the same scope already owned by the same account is idempotent. */
const OWNED_SCAN_SQL = `
  SELECT * FROM scan_jobs WHERE id = $1 AND client_scope_hash = $2 AND account_id = $3`;

/** Conservative bounds only; an invalid origin-lease configuration always fails closed. */
function parseOriginLeaseOptions(
  input: unknown,
  jobLeaseMs: number,
): { leaseMs: number; cooldownMs: number } {
  const source = (input ?? {}) as { leaseMs?: unknown; cooldownMs?: unknown };
  if (source === null || typeof source !== "object" || Array.isArray(source))
    throw new Error("Invalid origin lease configuration");
  const leaseMs =
    source.leaseMs === undefined ? undefined : scanLeaseDurationSchema.parse(source.leaseMs);
  const cooldownMs = source.cooldownMs === undefined ? 60_000 : source.cooldownMs;
  if (
    !Number.isInteger(cooldownMs) ||
    (cooldownMs as number) < 0 ||
    (cooldownMs as number) > 86_400_000
  )
    throw new Error("Invalid origin lease configuration");
  return { leaseMs: leaseMs ?? jobLeaseMs, cooldownMs: cooldownMs as number };
}

function requireOriginHash(originHash: string): void {
  if (!ORIGIN_HASH_PATTERN.test(originHash)) throw new DatabaseOperationError();
}

/** Every row passes through this decoder, including RETURNING and report-only reads. */
export function createPostgresScanRepository(
  pool: Pool,
  options: {
    leaseMs?: number;
    quotas?: ScanQuotaConfig;
    originLease?: { leaseMs?: number; cooldownMs?: number };
  } = {},
): ScanRepository {
  const leaseMs = scanLeaseDurationSchema.parse(options.leaseMs);
  const quotas = parseScanQuotaConfig(options.quotas);
  const originLease = parseOriginLeaseOptions(options.originLease, leaseMs);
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
  /**
   * Terminal finalization: the terminal state and the origin release (with the cooldown
   * applied on the PostgreSQL clock) commit in the SAME transaction, and the input is
   * validated before any statement runs. A stale or expired ownership token cannot release:
   * the release matches zero rows, nothing is persisted and the caller observes
   * ownership_lost, leaving the job recoverable. Any post-validation inconsistency rolls
   * the whole transaction back instead of persisting a partial outcome.
   */
  async function finalize(
    id: string,
    token: string,
    originHash: string,
    input: Mutation,
    updatedAt: string,
  ): Promise<JobMutationResult> {
    requireOriginHash(originHash);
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
      const released = await client.query(RELEASE_ORIGIN_SQL, [
        originHash,
        originLease.cooldownMs,
        token,
      ]);
      if ((released.rowCount ?? 0) === 0) return { status: "ownership_lost" };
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
      if (!saved.rows[0]) throw new DatabaseOperationError(); // rolls the release back too
      return { status: "updated", job: decodeJobRow(saved.rows[0]) };
    });
  }
  return {
    async createJob(input) {
      const job = managedScanJobSchema.parse(input);
      if (job.status !== "queued") throw new DatabaseOperationError();
      return inTransaction(pool, async (client) => {
        // One lock serializes every creation across processes: quota checks, counters and the
        // insert are one atomic transaction, so a concurrent burst can never exceed a limit.
        // Replays and conflicts run under the same lock but never touch the counters.
        if (quotas.enabled)
          await client.query("SELECT pg_advisory_xact_lock($1)", [SCAN_CREATION_LOCK]);
        if (quotas.enabled && job.idempotencyKey) {
          // Replay and conflict resolve before any quota: a repeated or conflicting key is
          // answered from the existing row and never consumes a counter.
          const previous = await client.query<Record<string, unknown>>(
            "SELECT * FROM scan_jobs WHERE idempotency_key = $1 AND COALESCE(client_scope_hash, '') = $2",
            [job.idempotencyKey, job.clientScopeHash ?? ""],
          );
          if (previous.rows[0]) {
            const existing = decodeJobRow(previous.rows[0]);
            return canonicalSubmissionKey(existing) === canonicalSubmissionKey(job)
              ? { status: "existing", job: existing }
              : { status: "conflict" };
          }
        }
        let quotaWindow: { windowStart: number; retryAfter: number } | undefined;
        if (quotas.enabled) {
          const nowRow = await client.query<{ now_seconds: string }>(
            "SELECT floor(extract(epoch from clock_timestamp()))::bigint AS now_seconds",
          );
          const nowSeconds = Number(nowRow.rows[0]?.now_seconds ?? 0);
          const windowStart = windowStartOf(nowSeconds, quotas.limits.windowSeconds);
          quotaWindow = {
            windowStart,
            retryAfter: Math.max(1, windowStart + quotas.limits.windowSeconds - nowSeconds),
          };
          const active = await client.query<{ count: string }>(
            "SELECT count(*)::int AS count FROM scan_jobs WHERE status IN ('queued', 'running')",
          );
          if (Number(active.rows[0]?.count ?? 0) >= quotas.limits.globalActiveLimit)
            return {
              status: "rate_limited",
              retryAfterSeconds: quotas.limits.retryAfterSeconds,
            };
          if (job.clientScopeHash) {
            const counted = await client.query<{ count: string }>(
              "SELECT count FROM scan_quota_counters WHERE scope = 'client' AND window_start = $1 AND key = $2",
              [quotaWindow.windowStart, job.clientScopeHash],
            );
            if (Number(counted.rows[0]?.count ?? 0) >= quotas.limits.clientPerWindow)
              return { status: "rate_limited", retryAfterSeconds: quotaWindow.retryAfter };
          }
        }
        const originKey = quotas.enabled ? originKeySha256(job.request.url) : null;
        if (quotas.enabled && originKey) {
          const counted = await client.query<{ count: string }>(
            "SELECT count FROM scan_quota_counters WHERE scope = 'origin' AND window_start = $1 AND key = $2",
            [quotaWindow?.windowStart, originKey],
          );
          if (Number(counted.rows[0]?.count ?? 0) >= quotas.limits.originPerWindow)
            return { status: "rate_limited", retryAfterSeconds: quotaWindow?.retryAfter ?? 60 };
        }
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
        if (saved.rows[0]) {
          if (quotas.enabled && quotaWindow && originKey) {
            // Counter and creation commit or roll back together; a counter failure rolls the
            // job back as well, so there is never a job without its consumed quota.
            const increment = (scope: "client" | "origin", key: string) =>
              client.query(
                `INSERT INTO scan_quota_counters (scope, window_start, key, count)
                 VALUES ($1, $2, $3, 1)
                 ON CONFLICT (scope, window_start, key) DO UPDATE SET count = scan_quota_counters.count + 1`,
                [scope, quotaWindow.windowStart, key],
              );
            if (job.clientScopeHash) await increment("client", job.clientScopeHash);
            await increment("origin", originKey);
            // Bounded cleanup: only expired windows of the two keys touched by this creation.
            if (job.clientScopeHash)
              await client.query(
                "DELETE FROM scan_quota_counters WHERE scope = 'client' AND key = $1 AND window_start < $2",
                [job.clientScopeHash, quotaWindow.windowStart],
              );
            await client.query(
              "DELETE FROM scan_quota_counters WHERE scope = 'origin' AND key = $1 AND window_start < $2",
              [originKey, quotaWindow.windowStart],
            );
          }
          return { status: "created", job: decodeJobRow(saved.rows[0]) };
        }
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
        const candidates = await client.query<{
          id: string;
          request: Record<string, unknown>;
        }>(CLAIM_CANDIDATES_SQL);
        for (const candidate of candidates.rows) {
          const request = candidate.request as { url?: unknown } | undefined;
          if (!request || typeof request.url !== "string") throw new DatabaseOperationError();
          const originHash = originKeySha256(request.url);
          const acquired = await client.query<{ expires_at: unknown }>(ACQUIRE_ORIGIN_SQL, [
            originHash,
            token,
            candidate.id,
            originLease.leaseMs,
          ]);
          if ((acquired.rowCount ?? 0) === 0) continue; // origin held or cooling down: next candidate
          const claimed = await client.query<Record<string, unknown>>(CLAIM_JOB_SQL, [
            claimedAt,
            token,
            leaseMs,
            candidate.id,
          ]);
          const row = claimed.rows[0];
          if (!row) throw new DatabaseOperationError(); // rolls the origin lease back too
          const originExpiry = acquired.rows[0]?.expires_at;
          return {
            job: decodeJobRow(row),
            token,
            leaseExpiresAt: timestamp(row.lease_expires_at),
            origin: {
              originHash,
              leaseExpiresAt: timestamp(originExpiry),
            },
          };
        }
        return null;
      });
    },
    async renewLease(id, token, originHash) {
      requireOriginHash(originHash);
      return inTransaction(pool, async (client) => {
        const record = await owned(client, id, token);
        if ("status" in record) return record;
        // Job and origin leases renew together: losing either ownership aborts the worker.
        const renewed = await client.query(RENEW_ORIGIN_SQL, [
          originHash,
          token,
          originLease.leaseMs,
        ]);
        if ((renewed.rowCount ?? 0) === 0) return { status: "ownership_lost" };
        const result = await client.query<Record<string, unknown>>(
          `UPDATE scan_jobs
          SET lease_expires_at = GREATEST(lease_expires_at, clock_timestamp() + $3::integer * interval '1 millisecond')
          WHERE id = $1 AND ownership_token = $2 AND status = 'running' AND lease_expires_at > clock_timestamp()
          RETURNING *`,
          [id, token, leaseMs],
        );
        if (!result.rows[0]) throw new DatabaseOperationError(); // rolls the origin renewal back
        return { status: "updated", job: decodeJobRow(result.rows[0]) };
      });
    },
    async updatePhase(id, token, phase, updatedAt) {
      return mutate(id, token, { kind: "phase", phase }, updatedAt);
    },
    async completeJob(id, token, originHash, report, updatedAt) {
      return finalize(id, token, originHash, { kind: "complete", report }, updatedAt);
    },
    async failJob(id, token, originHash, error, updatedAt) {
      return finalize(id, token, originHash, { kind: "fail", error }, updatedAt);
    },
    async findReport(id) {
      return (await read("SELECT * FROM scan_jobs WHERE id = $1", id))?.report ?? null;
    },
    async createOrResolveAccount(identity, accountId, createdAt) {
      const parsedAccountId = accountIdSchema.parse(accountId);
      // Validation precedes any statement, so an invalid pair or timestamp never creates a row.
      const { provider, subject } = externalIdentitySchema.parse(identity);
      const created = managedScanJobSchema.shape.updatedAt.parse(createdAt);
      return inTransaction(pool, async (client) => {
        // The same pair always maps to the same 32-bit lock key, in every process; unrelated
        // pairs only ever collide into harmless extra serialization. Without this, two racing
        // resolutions could each create an account for one identity.
        await client.query("SELECT pg_advisory_xact_lock($1::integer, $2::integer)", [
          ACCOUNT_IDENTITY_LOCK,
          createHash("sha256").update(`${provider}\n${subject}`, "utf8").digest().readInt32BE(0),
        ]);
        const existing = await client.query<{ account_id: unknown }>(FIND_ACCOUNT_SQL, [
          provider,
          subject,
        ]);
        if (existing.rows[0])
          return accountResolutionSchema.parse({
            status: "existing",
            accountId: existing.rows[0].account_id,
          });
        await client.query("INSERT INTO accounts (id, created_at) VALUES ($1, $2::timestamptz)", [
          parsedAccountId,
          created,
        ]);
        const inserted = await client.query<{ account_id: unknown }>(
          `INSERT INTO account_identities (provider, subject, account_id, created_at)
           VALUES ($1, $2, $3, $4::timestamptz) RETURNING account_id`,
          [provider, subject, parsedAccountId, created],
        );
        if (!inserted.rows[0]) throw new DatabaseOperationError();
        return accountResolutionSchema.parse({
          status: "created",
          accountId: inserted.rows[0].account_id,
        });
      });
    },
    async findAccountId(identity) {
      const { provider, subject } = externalIdentitySchema.parse(identity);
      return inTransaction(pool, async (client) => {
        const found = await client.query<{ account_id: unknown }>(FIND_ACCOUNT_SQL, [
          provider,
          subject,
        ]);
        return accountLookupSchema.parse(
          found.rows[0]
            ? { status: "found", accountId: found.rows[0].account_id }
            : { status: "not_found" },
        );
      });
    },
    /**
     * At READ COMMITTED the losing UPDATE waits for the winner and then re-evaluates its own
     * predicate against the committed row, so exactly one account can associate an unclaimed job.
     * A zero-row update falls back to the replay check, which is the only other way to observe
     * `claimed`; every remaining case stays a not_found that reveals nothing about the job.
     */
    async claimAnonymousScan(claim) {
      const id = opaqueJobIdSchema.parse(claim.scanId);
      const scope = clientScopeHashSchema.parse(claim.clientScopeHash);
      const accountId = accountIdSchema.parse(claim.accountId);
      return inTransaction(pool, async (client) => {
        const claimed = await client.query<Record<string, unknown>>(CLAIM_SCAN_SQL, [
          id,
          scope,
          accountId,
        ]);
        if (claimed.rows[0]) {
          // The claimed row must still decode: a row that cannot be read back is rolled back.
          decodeJobRow(claimed.rows[0]);
          return scanClaimOutcomeSchema.parse({ status: "claimed" });
        }
        const replayed = await client.query<Record<string, unknown>>(OWNED_SCAN_SQL, [
          id,
          scope,
          accountId,
        ]);
        if (!replayed.rows[0]) return scanClaimOutcomeSchema.parse({ status: "not_found" });
        decodeJobRow(replayed.rows[0]);
        return scanClaimOutcomeSchema.parse({ status: "claimed" });
      });
    },
  };
}
