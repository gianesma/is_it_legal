import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import {
  accountIdSchema,
  accountLookupSchema,
  accountResolutionSchema,
  canonicalSubmissionKey,
  checkoutAttemptSecondsSchema,
  checkoutIntentIdSchema,
  checkoutIntentProviderSchema,
  checkoutInstantSchema,
  checkoutIntentErrorCodeSchema,
  clientScopeHashSchema,
  entitlementGrantResultSchema,
  entitlementGrantSchema,
  entitlementIdSchema,
  entitlementProductCodeSchema,
  entitlementRevokeResultSchema,
  externalIdentitySchema,
  managedScanJobSchema,
  opaqueJobIdSchema,
  idempotencyKeySchema,
  paddleStoredEventSchema,
  paddleTransactionIdSchema,
  paddleWebhookResultCodeSchema,
  scanClaimOutcomeSchema,
  scanLeaseDurationSchema,
  SELLABLE_SCAN_STATUSES,
} from "@site-compliance/shared";
import type { PaddleWebhookResultCode, ReportEntitlement } from "@site-compliance/shared";
import type {
  CheckoutCompletionResult,
  CheckoutIntentOpenResult,
  CheckoutIntentMutationResult,
  CheckoutIntentDraft,
  CheckoutCompletionRequest,
  CheckoutEvent,
  ScanRepository,
  JobMutationResult,
} from "./index.js";
import {
  decodeCheckoutIntentRow,
  decodeEntitlementRow,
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

/** Advisory-lock namespace for entitlement grants; distinct from every other key. */
const ENTITLEMENT_GRANT_LOCK = 1935892853;

/** Origin hash format, shared with the migration CHECK and the quota counters. */
const ORIGIN_HASH_PATTERN = /^[0-9a-f]{64}$/;

/**
 * The three observable entitlement states, resolved on the PostgreSQL clock in one place and
 * attached to every read. `expired` is never stored, so no row can disagree with its own
 * `expires_at` and no sweep is needed for the state to become visible.
 */
const ENTITLEMENT_STATE_SQL = `CASE
    WHEN status = 'revoked' THEN 'revoked'
    WHEN expires_at IS NOT NULL AND expires_at <= clock_timestamp() THEN 'expired'
    ELSE 'active' END AS state`;

/**
 * Ownership read of the scan a grant refers to. The share lock is what makes a grant and a
 * retention sweep mutually exclusive: the sweep holds the exclusive row lock from its candidate
 * selection until its commit, so a grant either completes first and is seen by the sweep, or waits
 * and then finds no scan at all. A missing row and somebody else's row are the same answer.
 */
const GRANT_OWNER_SQL = `SELECT account_id FROM scan_jobs WHERE id = $1 FOR SHARE`;
const FIND_ENTITLEMENT_SQL = `
  SELECT *, ${ENTITLEMENT_STATE_SQL}
  FROM report_entitlements
  WHERE account_id = $1 AND scan_id = $2 AND product_code = $3`;
const FIND_ENTITLEMENT_BY_REFERENCE_SQL = `
  SELECT *, ${ENTITLEMENT_STATE_SQL}
  FROM report_entitlements
  WHERE provider = $1 AND external_reference = $2`;
/**
 * The row is otherwise unwritable: `expires_at` is a stored value, not an update, so a grant can
 * never be prolonged, and the trigger in migration 012 rejects every column but the revocation.
 */
const INSERT_ENTITLEMENT_SQL = `
  INSERT INTO report_entitlements
    (id, account_id, scan_id, product_code, status, granted_at, expires_at, revoked_at,
     provider, external_reference, created_at, updated_at)
  VALUES ($1, $2, $3, $4, 'active', clock_timestamp(), $5::timestamptz, NULL,
          $6, $7, clock_timestamp(), clock_timestamp())
  RETURNING *, ${ENTITLEMENT_STATE_SQL}`;
const REVOKE_ENTITLEMENT_SQL = `
  UPDATE report_entitlements
  SET status = 'revoked', revoked_at = clock_timestamp(), updated_at = clock_timestamp()
  WHERE id = $1 AND status = 'active'
  RETURNING *, ${ENTITLEMENT_STATE_SQL}`;

/**
 * Ownership and sellability of the scan a purchase would unlock. The share lock is the same one a
 * grant takes: a checkout attempt and the retention sweep cannot both be right about a scan, and
 * a missing scan and somebody else's are deliberately the same answer.
 */
const CHECKOUT_SCAN_SQL = `SELECT account_id, status FROM scan_jobs WHERE id = $1 FOR SHARE`;
const FIND_CHECKOUT_INTENT_SQL = `
  SELECT *, expires_at > clock_timestamp() AS live FROM checkout_intents
  WHERE account_id = $1 AND scan_id = $2 AND product_code = $3`;
const FIND_CHECKOUT_INTENT_BY_ID_SQL = `
  SELECT *, expires_at > clock_timestamp() AS live FROM checkout_intents
  WHERE id = $1 FOR UPDATE`;
/**
 * The lookup by stored transaction, used only when the payload's custom data names an attempt this
 * deployment does not have: it finds the attempt that transaction belongs to, if there is one.
 */
const FIND_CHECKOUT_INTENT_BY_TRANSACTION_SQL = `
  SELECT *, expires_at > clock_timestamp() AS live FROM checkout_intents
  WHERE provider = $1 AND provider_transaction_id = $2 FOR UPDATE`;
/**
 * The conflict target is the reuse key, and it is what makes two simultaneous requests decidable:
 * the loser waits for the winner's commit and returns no row, which the caller reads as an attempt
 * already in flight. Without it the same race would raise a unique violation, and a double click
 * would have to be answered as a temporary failure instead of as the attempt that already exists.
 */
const INSERT_CHECKOUT_INTENT_SQL = `
  INSERT INTO checkout_intents
    (id, account_id, scan_id, product_code, provider, status, provider_transaction_id, error_code,
     created_at, updated_at, expires_at)
  VALUES ($1, $2, $3, $4, $5, 'pending', NULL, NULL, clock_timestamp(), clock_timestamp(),
          clock_timestamp() + $6::integer * interval '1 second')
  ON CONFLICT (account_id, scan_id, product_code) DO NOTHING
  RETURNING *`;
/**
 * The commit that authorizes the provider call. It is reachable only from states that provably
 * hold no provider answer — a fresh reservation, a closed window, or a refusal that created
 * nothing — so a state that might already own a transaction can never be re-entered this way.
 */
const AUTHORIZE_CHECKOUT_INTENT_SQL = `
  UPDATE checkout_intents
  SET status = 'creating', error_code = NULL, updated_at = clock_timestamp(),
      expires_at = clock_timestamp() + $2::integer * interval '1 second'
  WHERE id = $1 AND (status IN ('pending', 'expired')
                     OR (status = 'failed' AND error_code = 'provider_rejected'))
  RETURNING *`;
const READY_CHECKOUT_INTENT_SQL = `
  UPDATE checkout_intents
  SET status = 'ready', provider_transaction_id = $2, updated_at = clock_timestamp()
  WHERE id = $1 AND status = 'creating'
  RETURNING *`;
const FAIL_CHECKOUT_INTENT_SQL = `
  UPDATE checkout_intents
  SET status = 'failed', error_code = $2, updated_at = clock_timestamp()
  WHERE id = $1 AND status = 'creating'
  RETURNING *`;
/**
 * A `creating` attempt that outlived its window may or may not have created a transaction, so it is
 * closed as ambiguous instead of being retried. This is the only transition this build makes
 * without an answer, and the row it leaves is the one an operator reconciles by hand.
 */
const AMBIGUOUS_CHECKOUT_INTENT_SQL = `
  UPDATE checkout_intents
  SET status = 'failed', error_code = 'ambiguous_creation', updated_at = clock_timestamp()
  WHERE id = $1 AND status = 'creating' AND expires_at <= clock_timestamp()
  RETURNING *`;
/** Deduplication of verified notifications, and nothing else: the payload itself is never stored. */
const FIND_CHECKOUT_EVENT_SQL = `
  SELECT status, result_code FROM paddle_webhook_events WHERE provider = $1 AND event_id = $2`;
const INSERT_CHECKOUT_EVENT_SQL = `
  INSERT INTO paddle_webhook_events
    (provider, event_id, event_type, occurred_at, payload_sha256, status, result_code)
  VALUES ($1, $2, $3, $4::timestamptz, $5, $6, $7)
  ON CONFLICT (provider, event_id) DO NOTHING
  RETURNING result_code`;
/** The stored transaction of one attempt, re-read inside the completion transaction. */
const COMPLETE_CHECKOUT_INTENT_SQL = `
  UPDATE checkout_intents SET status = 'completed', updated_at = clock_timestamp()
  WHERE id = $1 AND status = 'ready'
  RETURNING *`;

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

/** The same value always maps to the same 32-bit lock key, in every process. */
function advisoryKey(value: string): number {
  return createHash("sha256").update(value, "utf8").digest().readInt32BE(0);
}

/**
 * The decision for an attempt that already exists, taken inside the caller's transaction. It never
 * writes a state that could hold a provider transaction: `ready` and `completed` are returned as
 * they are, a window that is still open belongs to whoever opened it, and only a closed window is
 * turned into the ambiguous state that keeps the row out of everyone's hands until it is
 * reconciled by hand.
 */
async function resolveCheckoutIntent(
  client: PoolClient,
  row: Record<string, unknown>,
): Promise<CheckoutIntentOpenResult> {
  const intent = decodeCheckoutIntentRow(row);
  if (intent.status === "ready" || intent.status === "completed")
    return { status: "reusable", intent };
  const live = row.live === true;
  if (intent.status === "pending" || intent.status === "creating") {
    if (live) return { status: "in_progress" };
    // A reservation nobody carried forward holds no provider answer, so the next request may take
    // it over; an authorization that ran out of time may have reached the provider, so it may not.
    if (intent.status === "pending") return { status: "reserved", intent };
    const closed = await client.query<Record<string, unknown>>(AMBIGUOUS_CHECKOUT_INTENT_SQL, [
      intent.id,
    ]);
    return closed.rows[0]
      ? { status: "ambiguous", intent: decodeCheckoutIntentRow(closed.rows[0]) }
      : { status: "in_progress" };
  }
  if (intent.status === "failed" && intent.errorCode === "ambiguous_creation")
    return { status: "ambiguous", intent };
  return { status: "reserved", intent };
}

/** The stored outcome of an event, read back through the closed vocabulary this build writes. */
function decodeStoredResultCode(row: Record<string, unknown>): PaddleWebhookResultCode {
  return paddleWebhookResultCodeSchema.parse(row.result_code);
}

/**
 * The result of a state transition that had to change exactly one row: the attempt it changed, or
 * the honest difference between an attempt that is not there and one that is not in a state this
 * transition may leave.
 */
async function currentOrUpdated(
  client: PoolClient,
  id: string,
  row: Record<string, unknown> | undefined,
): Promise<CheckoutIntentMutationResult> {
  if (row) return { status: "updated", intent: decodeCheckoutIntentRow(row) };
  const current = await client.query("SELECT 1 FROM checkout_intents WHERE id = $1", [id]);
  return { status: current.rows[0] ? "invalid_state" : "not_found" };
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
          advisoryKey(`${provider}\n${subject}`),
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
    /**
     * Two advisory locks, always in the same order — the provider reference first, then the
     * account/scan/product key — so concurrent grants serialize instead of racing and can never
     * deadlock. Ownership is read under a share lock, the uniqueness rules are then checked
     * against a stable picture, and the row is inserted in the same short transaction: a replay
     * observes the committed winner and returns it, never a second row.
     */
    async grantEntitlement(entitlementId, input) {
      const id = entitlementIdSchema.parse(entitlementId);
      const grant = entitlementGrantSchema.parse(input);
      const reference = grant.externalReference ?? null;
      const expiresAt = grant.expiresAt ?? null;
      // Coarse pre-check so an impossible expiry fails closed instead of tripping the CHECK.
      if (expiresAt !== null && Date.parse(expiresAt) <= Date.now())
        throw new DatabaseOperationError();
      return inTransaction(pool, async (client) => {
        if (reference !== null)
          await client.query("SELECT pg_advisory_xact_lock($1::integer, $2::integer)", [
            ENTITLEMENT_GRANT_LOCK,
            advisoryKey(`${grant.provider}\n${reference}`),
          ]);
        await client.query("SELECT pg_advisory_xact_lock($1::integer, $2::integer)", [
          ENTITLEMENT_GRANT_LOCK,
          advisoryKey(`${grant.accountId}\n${grant.scanId}\n${grant.productCode}`),
        ]);
        const owner = await client.query<{ account_id: unknown }>(GRANT_OWNER_SQL, [grant.scanId]);
        if (!owner.rows[0] || owner.rows[0].account_id !== grant.accountId)
          return entitlementGrantResultSchema.parse({ status: "not_found" });
        if (reference !== null) {
          const byReference = await client.query<Record<string, unknown>>(
            FIND_ENTITLEMENT_BY_REFERENCE_SQL,
            [grant.provider, reference],
          );
          if (byReference.rows[0]) {
            const row = decodeEntitlementRow(byReference.rows[0]);
            // The same reference must always describe the same purchase, or it is a conflict.
            return row.accountId === grant.accountId &&
              row.scanId === grant.scanId &&
              row.productCode === grant.productCode
              ? entitlementGrantResultSchema.parse({ status: "existing", entitlement: row })
              : entitlementGrantResultSchema.parse({ status: "conflict" });
          }
        }
        const existing = await client.query<Record<string, unknown>>(FIND_ENTITLEMENT_SQL, [
          grant.accountId,
          grant.scanId,
          grant.productCode,
        ]);
        if (existing.rows[0])
          return entitlementGrantResultSchema.parse({
            status: "existing",
            entitlement: decodeEntitlementRow(existing.rows[0]),
          });
        // The trigger re-verifies the ownership invariant against the committed scan row.
        const inserted = await client.query<Record<string, unknown>>(INSERT_ENTITLEMENT_SQL, [
          id,
          grant.accountId,
          grant.scanId,
          grant.productCode,
          expiresAt,
          grant.provider,
          reference,
        ]);
        if (!inserted.rows[0]) throw new DatabaseOperationError();
        return entitlementGrantResultSchema.parse({
          status: "granted",
          entitlement: decodeEntitlementRow(inserted.rows[0]),
        });
      });
    },
    async findEntitlement(accountId, scanId, productCode) {
      const account = accountIdSchema.parse(accountId);
      const scan = opaqueJobIdSchema.parse(scanId);
      const product = entitlementProductCodeSchema.parse(productCode);
      return inTransaction(pool, async (client) => {
        const found = await client.query<Record<string, unknown>>(FIND_ENTITLEMENT_SQL, [
          account,
          scan,
          product,
        ]);
        return found.rows[0] ? decodeEntitlementRow(found.rows[0]) : null;
      });
    },
    async revokeEntitlement(entitlementId) {
      const id = entitlementIdSchema.parse(entitlementId);
      return inTransaction(pool, async (client) => {
        const revoked = await client.query<Record<string, unknown>>(REVOKE_ENTITLEMENT_SQL, [id]);
        if (revoked.rows[0])
          return entitlementRevokeResultSchema.parse({
            status: "revoked",
            entitlement: decodeEntitlementRow(revoked.rows[0]),
          });
        // Either the entitlement does not exist, or it was already revoked: only the latter is
        // idempotent, and the row is returned unchanged.
        const current = await client.query<Record<string, unknown>>(
          `SELECT *, ${ENTITLEMENT_STATE_SQL} FROM report_entitlements WHERE id = $1`,
          [id],
        );
        if (!current.rows[0]) return entitlementRevokeResultSchema.parse({ status: "not_found" });
        return entitlementRevokeResultSchema.parse({
          status: "revoked",
          entitlement: decodeEntitlementRow(current.rows[0]),
        });
      });
    },
    /**
     * Ownership, sellability, the existing attempt and the insert that would create one are read
     * and written under the same locks in one transaction. The unique index on the attempt key is
     * what makes the race decidable: exactly one insert can win it, and every loser reads the row
     * the winner committed instead of starting a second purchase.
     */
    async openCheckoutIntent(draft: CheckoutIntentDraft) {
      const id = checkoutIntentIdSchema.parse(draft.id);
      const accountId = accountIdSchema.parse(draft.accountId);
      const scanId = opaqueJobIdSchema.parse(draft.scanId);
      const productCode = entitlementProductCodeSchema.parse(draft.productCode);
      const provider = checkoutIntentProviderSchema.parse(draft.provider);
      const attemptSeconds = checkoutAttemptSecondsSchema.parse(draft.attemptSeconds);
      return inTransaction(pool, async (client) => {
        const scan = await client.query<{ account_id: unknown; status: unknown }>(
          CHECKOUT_SCAN_SQL,
          [scanId],
        );
        const owner = scan.rows[0];
        if (!owner || owner.account_id !== accountId) return { status: "not_found" as const };
        if (typeof owner.status !== "string" || !SELLABLE_SCAN_STATUSES.includes(owner.status))
          return { status: "not_sellable" as const };
        const existing = await client.query<Record<string, unknown>>(FIND_CHECKOUT_INTENT_SQL, [
          accountId,
          scanId,
          productCode,
        ]);
        if (existing.rows[0]) return resolveCheckoutIntent(client, existing.rows[0]);
        const inserted = await client.query<Record<string, unknown>>(INSERT_CHECKOUT_INTENT_SQL, [
          id,
          accountId,
          scanId,
          productCode,
          provider,
          attemptSeconds,
        ]);
        if (inserted.rows[0])
          return {
            status: "reserved" as const,
            intent: decodeCheckoutIntentRow(inserted.rows[0]),
          };
        // A concurrent request created the attempt between the read and the insert: it owns it.
        return { status: "in_progress" as const };
      });
    },
    /**
     * The commit that authorizes the provider call, and the last moment at which this deployment
     * could still say that nothing was sent. Everything after it is an attempt that may have
     * reached the provider, which is why no state that could hold a transaction is re-entered here.
     */
    async authorizeCheckoutIntent(id: string, attemptSeconds: number) {
      const intentId = checkoutIntentIdSchema.parse(id);
      const seconds = checkoutAttemptSecondsSchema.parse(attemptSeconds);
      return inTransaction<CheckoutIntentMutationResult>(pool, async (client) => {
        const updated = await client.query<Record<string, unknown>>(AUTHORIZE_CHECKOUT_INTENT_SQL, [
          intentId,
          seconds,
        ]);
        return currentOrUpdated(client, intentId, updated.rows[0]);
      });
    },
    async recordCheckoutIntentReady(id: string, providerTransactionId: string) {
      const intentId = checkoutIntentIdSchema.parse(id);
      const transactionId = paddleTransactionIdSchema.parse(providerTransactionId);
      return inTransaction<CheckoutIntentMutationResult>(pool, async (client) => {
        const updated = await client.query<Record<string, unknown>>(READY_CHECKOUT_INTENT_SQL, [
          intentId,
          transactionId,
        ]);
        return currentOrUpdated(client, intentId, updated.rows[0]);
      });
    },
    async failCheckoutIntent(id: string, code: "provider_rejected" | "ambiguous_creation") {
      const intentId = checkoutIntentIdSchema.parse(id);
      const errorCode = checkoutIntentErrorCodeSchema.parse(code);
      return inTransaction<CheckoutIntentMutationResult>(pool, async (client) => {
        const updated = await client.query<Record<string, unknown>>(FAIL_CHECKOUT_INTENT_SQL, [
          intentId,
          errorCode,
        ]);
        return currentOrUpdated(client, intentId, updated.rows[0]);
      });
    },
    /**
     * A verified notification this build does not act on is still recorded, because an operator
     * needs to see that it arrived; nothing else changes anywhere, and a replay of the same event
     * identifier is answered as a duplicate instead of being written twice.
     */
    async recordCheckoutNotification(event: CheckoutEvent, code: PaddleWebhookResultCode) {
      const stored = paddleStoredEventSchema.parse(event);
      const result = paddleWebhookResultCodeSchema.parse(code);
      return inTransaction(pool, async (client) => {
        const inserted = await client.query<Record<string, unknown>>(INSERT_CHECKOUT_EVENT_SQL, [
          stored.provider,
          stored.eventId,
          stored.eventType,
          stored.occurredAt,
          stored.payloadSha256,
          "ignored",
          result,
        ]);
        return { status: inserted.rows[0] ? ("recorded" as const) : ("duplicate" as const) };
      });
    },
    /**
     * The only path from a provider notification to an entitlement, and it is one transaction:
     * the event is deduplicated on its own key, the attempt is locked, its account, scan, product
     * and stored transaction are re-read from the row, the entitlement is granted through the same
     * uniqueness rules a direct grant follows, and both rows are marked finished — or none of it
     * happened. The payload decides nothing but which transaction was paid: the account and the
     * scan come from the stored attempt.
     */
    async completeCheckoutFromWebhook(request: CheckoutCompletionRequest) {
      const stored = paddleStoredEventSchema.parse(request.event);
      const transactionId = paddleTransactionIdSchema.parse(request.transactionId);
      const intentId = checkoutIntentIdSchema.parse(request.intentId);
      const productCode = entitlementProductCodeSchema.parse(request.productCode);
      const entitlementId = entitlementIdSchema.parse(request.entitlementId);
      const expiresAt =
        request.expiresAt === undefined || request.expiresAt === null
          ? null
          : checkoutInstantSchema.parse(request.expiresAt);
      if (expiresAt !== null && Date.parse(expiresAt) <= Date.now())
        throw new DatabaseOperationError();
      const verdict =
        request.verdict.status === "grantable"
          ? ({ status: "grantable" } as const)
          : {
              status: "rejected" as const,
              code: paddleWebhookResultCodeSchema.parse(request.verdict.code),
            };
      return inTransaction<CheckoutCompletionResult>(pool, async (client) => {
        const claim = async (
          status: "processed" | "ignored",
          code: PaddleWebhookResultCode,
        ): Promise<PaddleWebhookResultCode | null> => {
          const recorded = await client.query<Record<string, unknown>>(INSERT_CHECKOUT_EVENT_SQL, [
            stored.provider,
            stored.eventId,
            stored.eventType,
            stored.occurredAt,
            stored.payloadSha256,
            status,
            code,
          ]);
          if (recorded.rows[0]) return null;
          const current = await client.query<Record<string, unknown>>(FIND_CHECKOUT_EVENT_SQL, [
            stored.provider,
            stored.eventId,
          ]);
          return current.rows[0] ? decodeStoredResultCode(current.rows[0]) : code;
        };
        const settle = async (code: PaddleWebhookResultCode): Promise<CheckoutCompletionResult> => {
          const raced = await claim("ignored", code);
          return raced === null
            ? { status: "ignored", code }
            : { status: "duplicate", code: raced };
        };
        // A replay is answered by what was already concluded, before anything else is looked at.
        const seen = await client.query<Record<string, unknown>>(FIND_CHECKOUT_EVENT_SQL, [
          stored.provider,
          stored.eventId,
        ]);
        if (seen.rows[0])
          return { status: "duplicate", code: decodeStoredResultCode(seen.rows[0]) };
        // The payload verdict depends on nothing but this deployment's configuration, so a payment
        // that can never unlock anything is recorded at once and holds no attempt while it waits.
        if (verdict.status === "rejected") return settle(verdict.code);
        const row = await client.query<Record<string, unknown>>(FIND_CHECKOUT_INTENT_BY_ID_SQL, [
          intentId,
        ]);
        if (!row.rows[0]) {
          // The custom data named an attempt this deployment does not have. Another attempt of
          // ours may still hold the transaction, and that is a conflict, not an orphan.
          const storedTransaction = await client.query<Record<string, unknown>>(
            FIND_CHECKOUT_INTENT_BY_TRANSACTION_SQL,
            [stored.provider, transactionId],
          );
          return settle(storedTransaction.rows[0] ? "intent_conflict" : "unknown_transaction");
        }
        const intent = decodeCheckoutIntentRow(row.rows[0]);
        if (intent.provider !== stored.provider) return settle("intent_conflict");
        if (intent.providerTransactionId === null) {
          // No stored answer yet. While the attempt may still be recording one, this event is not
          // recorded either, so the provider's retry starts from a clean slate; once the window is
          // over, the same event is recorded as ignored and only an operator can still grant it.
          return row.rows[0].live === true
            ? { status: "deferred", code: "intent_not_grantable" }
            : settle("intent_not_grantable");
        }
        if (intent.providerTransactionId !== transactionId) return settle("intent_conflict");
        if (intent.productCode !== productCode) return settle("product_mismatch");
        // Ownership is re-read from the scan itself: the attempt is evidence of what was bought,
        // never proof of who owns it today.
        const scan = await client.query<{ account_id: unknown }>(GRANT_OWNER_SQL, [intent.scanId]);
        if (!scan.rows[0] || scan.rows[0].account_id !== intent.accountId)
          return settle("product_mismatch");
        let granted = false;
        const byReference = await client.query<Record<string, unknown>>(
          FIND_ENTITLEMENT_BY_REFERENCE_SQL,
          [stored.provider, transactionId],
        );
        const existing = byReference.rows[0]
          ? decodeEntitlementRow(byReference.rows[0])
          : await (async () => {
              const byGrant = await client.query<Record<string, unknown>>(FIND_ENTITLEMENT_SQL, [
                intent.accountId,
                intent.scanId,
                intent.productCode,
              ]);
              return byGrant.rows[0] ? decodeEntitlementRow(byGrant.rows[0]) : null;
            })();
        let entitlement: ReportEntitlement;
        if (existing) {
          // The same reference must always describe the same purchase, or the payment belongs to
          // something else and nothing here may unlock it.
          if (
            existing.accountId !== intent.accountId ||
            existing.scanId !== intent.scanId ||
            existing.productCode !== intent.productCode
          )
            return settle("intent_conflict");
          entitlement = existing;
        } else {
          const inserted = await client.query<Record<string, unknown>>(INSERT_ENTITLEMENT_SQL, [
            entitlementId,
            intent.accountId,
            intent.scanId,
            intent.productCode,
            expiresAt,
            stored.provider,
            transactionId,
          ]);
          if (!inserted.rows[0]) throw new DatabaseOperationError();
          entitlement = decodeEntitlementRow(inserted.rows[0]);
          granted = true;
        }
        const code: PaddleWebhookResultCode = granted ? "granted" : "already_granted";
        // The attempt is finished by the entitlement, never the other way round: a failure before
        // this point rolls the grant back with it.
        await client.query(COMPLETE_CHECKOUT_INTENT_SQL, [intent.id]);
        const raced = await claim("processed", code);
        if (raced !== null) return { status: "duplicate", code: raced };
        return granted
          ? { status: "granted", entitlement }
          : { status: "already_granted", entitlement };
      });
    },
  };
}
