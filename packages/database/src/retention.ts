import type { Pool } from "pg";
import { inTransaction } from "./postgres-pool.js";

export interface ScanRetentionConfig {
  /**
   * The free window: completed or partial jobs that no entitlement protects are deleted after
   * this many days from `finished_at`. An entitlement can only lengthen it, never shorten it.
   */
  unpaidReportDays: number;
  /** failed jobs are deleted after this many days. */
  failedDays: number;
  /**
   * The bought period of a granted entitlement, counted from the grant. An active entitlement
   * protects its report for exactly this long; a revoked one keeps the expiry it was originally
   * granted (this window when the grant carried none); an expired one is held to its own
   * `expires_at`. Whatever the state, an ended entitlement can never cut a report below the free
   * window, and nothing here is indefinite: every state has a finite deadline.
   */
  entitlementDays: number;
  /** Counter window size; must match the rate-limit configuration. */
  quotaWindowSeconds: number;
  /** Counters become deletable only window end plus this safety margin. */
  quotaMarginSeconds: number;
  /** Released origin-lease rows are deleted only long after their cooldown deadline. */
  originLeaseDays: number;
  batchSize: number;
  maxBatches: number;
  /** Counts only, no mutation. */
  dryRun: boolean;
}

/** Aggregates only: never a job id, URL, hash, cookie, report or credential. */
export interface ScanRetentionOutcome {
  batches: number;
  jobCandidates: number;
  /** Entitlement rows removed with their scan. Counted, never identified. */
  entitlementCandidates: number;
  /** Purchase attempts removed with their scan, for the same reason and just as unidentified. */
  intentCandidates: number;
  counterCandidates: number;
  originLeaseCandidates: number;
  durationMs: number;
}

const value = (input: unknown, minimum: number, maximum: number): number => {
  if (!Number.isInteger(input) || (input as number) < minimum || (input as number) > maximum)
    throw new Error("Invalid retention configuration");
  return input as number;
};

export function parseScanRetentionConfig(input: ScanRetentionConfig): ScanRetentionConfig {
  return {
    unpaidReportDays: value(input.unpaidReportDays, 1, 3650),
    failedDays: value(input.failedDays, 1, 3650),
    entitlementDays: value(input.entitlementDays, 1, 3650),
    quotaWindowSeconds: value(input.quotaWindowSeconds, 60, 86400),
    quotaMarginSeconds: value(input.quotaMarginSeconds, 0, 86400),
    originLeaseDays: value(input.originLeaseDays, 1, 3650),
    batchSize: value(input.batchSize, 1, 1000),
    maxBatches: value(input.maxBatches, 1, 100),
    dryRun: input.dryRun === true,
  };
}

/**
 * The deadline until which one entitlement row protects its scan, evaluated on the PostgreSQL
 * clock. Three cases, each a line of the retention matrix, and every one of them finite:
 *
 * - an active entitlement (no expiry, or an expiry still ahead) protects the report for the
 *   bought period, `granted_at + SCAN_RETENTION_ENTITLEMENT_DAYS`, counted from the grant;
 * - a revoked entitlement cannot delete retroactively what it granted: it keeps the report until
 *   the later of the originally granted expiry — its own `expires_at` when the grant carried one,
 *   the standard grant window otherwise — and the ordinary cutoff;
 * - an expired entitlement keeps the report until the later of its own `expires_at` and the
 *   ordinary cutoff, so an early expiry can never cut below the free window.
 *
 * Nothing is protected forever, and a row can never push its own deadline outward, because both
 * `granted_at` and `expires_at` are immutable once written. The ordinary cutoff differs for
 * failed jobs, so it is passed in as the same two parameters the outer sweep uses.
 */
function entitlementProtection(
  entitlement: string,
  job: string,
  days: string,
  unpaid: string,
  failed: string,
): string {
  const ordinaryCutoff = `${job}.finished_at + CASE WHEN ${job}.status = 'failed'
             THEN ${failed}::integer ELSE ${unpaid}::integer END * interval '1 day'`;
  return `CASE
    WHEN ${entitlement}.status = 'active'
     AND (${entitlement}.expires_at IS NULL OR ${entitlement}.expires_at > clock_timestamp())
    THEN ${entitlement}.granted_at + ${days}::integer * interval '1 day'
    WHEN ${entitlement}.status = 'revoked'
    THEN GREATEST(
           COALESCE(${entitlement}.expires_at,
                    ${entitlement}.granted_at + ${days}::integer * interval '1 day'),
           ${ordinaryCutoff})
    ELSE GREATEST(${entitlement}.expires_at, ${ordinaryCutoff})
  END`;
}

/**
 * A purchase attempt still holds its scan when it can still become a payment without anybody's
 * intervention: an attempt inside its window, which the next request may carry forward, or one a
 * browser was already handed, which the customer may still pay.
 *
 * Both are finite. The first is bounded by the attempt window itself, and the second by the
 * ordinary unpaid window counted from the attempt, so an abandoned checkout delays its report's
 * deletion instead of pinning it forever — and once that grace has passed, the report is deleted
 * by the same rule as any other unpaid one. A payment that lands afterwards is not granted, and
 * that is exactly the trade this deadline makes: the report cannot be kept for a purchase that
 * may never arrive.
 */
function protectedByCheckout(intent: string, unpaid: string): string {
  return `((${intent}.status IN ('pending', 'creating') AND ${intent}.expires_at > clock_timestamp())
          OR (${intent}.status = 'ready'
              AND ${intent}.updated_at > clock_timestamp() - ${unpaid}::integer * interval '1 day'))`;
}

/**
 * A scan is deletable when the ordinary window has passed AND neither an entitlement nor a live
 * purchase attempt still protects it. Every half is re-evaluated against the PostgreSQL clock at
 * delete time, so a grant or an attempt that lands while a sweep is running cannot lose its
 * report: a grant holds a share lock on the scan row for its whole transaction, and the sweep
 * holds the exclusive row lock from its candidate selection until its commit, so the two can
 * never interleave.
 *
 * The protecting entitlement must also belong to the scan's account: a row written for another
 * account can never hold a report. The ownership trigger already binds the two at insert; the
 * predicate keeps the sweep correct even if that guarantee were ever relaxed.
 */
function deletableJob(job: string, unpaid: string, failed: string, days: string): string {
  return `((${job}.status IN ('completed', 'partial') AND ${job}.finished_at <= clock_timestamp() - ${unpaid}::integer * interval '1 day')
      OR (${job}.status = 'failed' AND ${job}.finished_at <= clock_timestamp() - ${failed}::integer * interval '1 day'))
    AND NOT EXISTS (
      SELECT 1 FROM report_entitlements AS entitlement
      WHERE entitlement.scan_id = ${job}.id
        AND entitlement.account_id = ${job}.account_id
        AND ${entitlementProtection("entitlement", job, days, unpaid, failed)} > clock_timestamp())
    AND NOT EXISTS (
      SELECT 1 FROM checkout_intents AS intent
      WHERE intent.scan_id = ${job}.id
        AND ${protectedByCheckout("intent", unpaid)})`;
}

/** Parameters: $1 unpaidReportDays, $2 failedDays, $3 entitlementDays, $4 batchSize. */
const JOB_CANDIDATES_SQL = `
  SELECT id FROM scan_jobs
  WHERE ${deletableJob("scan_jobs", "$1", "$2", "$3")}
  ORDER BY finished_at
  LIMIT $4
  FOR UPDATE SKIP LOCKED`;
/** Parameters: $1 unpaidReportDays, $2 failedDays, $3 entitlementDays. */
const JOB_COUNT_SQL = `
  SELECT count(*)::int AS count FROM scan_jobs
  WHERE ${deletableJob("scan_jobs", "$1", "$2", "$3")}`;
/** Parameters: $1 unpaidReportDays, $2 failedDays, $3 entitlementDays. */
const ENTITLEMENT_COUNT_SQL = `
  SELECT count(*)::int AS count FROM report_entitlements
  WHERE EXISTS (
    SELECT 1 FROM scan_jobs
    WHERE scan_jobs.id = report_entitlements.scan_id
      AND ${deletableJob("scan_jobs", "$1", "$2", "$3")})`;
/** Parameters: $1 job ids, $2 unpaidReportDays, $3 failedDays, $4 entitlementDays. */
const ENTITLEMENT_DELETE_SQL = `
  DELETE FROM report_entitlements
  WHERE scan_id = ANY($1::text[])
    AND EXISTS (
      SELECT 1 FROM scan_jobs
      WHERE scan_jobs.id = report_entitlements.scan_id
        AND ${deletableJob("scan_jobs", "$2", "$3", "$4")})`;
/** Parameters: $1 job ids, $2 unpaidReportDays, $3 failedDays, $4 entitlementDays. */
const INTENT_COUNT_SQL = `
  SELECT count(*)::int AS count FROM checkout_intents
  WHERE EXISTS (
    SELECT 1 FROM scan_jobs
    WHERE scan_jobs.id = checkout_intents.scan_id
      AND ${deletableJob("scan_jobs", "$1", "$2", "$3")})`;
/** Parameters: $1 job ids, $2 unpaidReportDays, $3 failedDays, $4 entitlementDays. */
const INTENT_DELETE_SQL = `
  DELETE FROM checkout_intents
  WHERE scan_id = ANY($1::text[])
    AND EXISTS (
      SELECT 1 FROM scan_jobs
      WHERE scan_jobs.id = checkout_intents.scan_id
        AND ${deletableJob("scan_jobs", "$2", "$3", "$4")})`;
/** Parameters: $1 job ids, $2 unpaidReportDays, $3 failedDays, $4 entitlementDays. */
const JOB_DELETE_SQL = `
  DELETE FROM scan_jobs
  WHERE id = ANY($1::text[])
    AND ${deletableJob("scan_jobs", "$2", "$3", "$4")}`;
const COUNTER_THRESHOLD_SQL = `
  floor(extract(epoch from clock_timestamp()))::bigint - $1 - $2`;
const COUNTER_CANDIDATES_SQL = `
  SELECT count(*)::int AS count FROM scan_quota_counters
  WHERE window_start <= ${COUNTER_THRESHOLD_SQL}`;
const COUNTER_DELETE_SQL = `
  DELETE FROM scan_quota_counters
  WHERE ctid IN (
    SELECT ctid FROM scan_quota_counters
    WHERE window_start <= ${COUNTER_THRESHOLD_SQL}
    LIMIT $3
    FOR UPDATE SKIP LOCKED
  )`;
// Only released rows whose cooldown deadline is long past are swept: held leases (recoverable
// at expiry) and rows still inside the cooldown window are never touched.
const ORIGIN_LEASE_CANDIDATES_SQL = `
  SELECT count(*)::int AS count FROM scan_origin_leases
  WHERE owner_token IS NULL AND next_allowed_at <= clock_timestamp() - $1 * interval '1 day'`;
const ORIGIN_LEASE_DELETE_SQL = `
  DELETE FROM scan_origin_leases
  WHERE ctid IN (
    SELECT ctid FROM scan_origin_leases
    WHERE owner_token IS NULL AND next_allowed_at <= clock_timestamp() - $1 * interval '1 day'
    LIMIT $2
    FOR UPDATE SKIP LOCKED
  )`;

/**
 * PostgreSQL-only retention sweep, never available on the memory adapter. Every batch selects
 * with FOR UPDATE SKIP LOCKED and deletes in the same transaction, re-checking state and cutoff
 * against the PostgreSQL clock, so concurrent sweeps across processes never double-process a row
 * and a state change between selection and deletion cannot be deleted. The dry-run performs a
 * single aggregate count and no mutation. Hard delete by design: reports and idempotency
 * records become unrecoverable and reads return not-found.
 */
export async function runScanRetention(
  pool: Pool,
  input: ScanRetentionConfig,
): Promise<ScanRetentionOutcome> {
  const config = parseScanRetentionConfig(input);
  const started = Date.now();
  if (config.dryRun) {
    const counted = await inTransaction(pool, async (client) => {
      const jobs = await client.query<{ count: string }>(JOB_COUNT_SQL, [
        config.unpaidReportDays,
        config.failedDays,
        config.entitlementDays,
      ]);
      const counters = await client.query<{ count: string }>(COUNTER_CANDIDATES_SQL, [
        config.quotaWindowSeconds,
        config.quotaMarginSeconds,
      ]);
      const originLeases = await client.query<{ count: string }>(ORIGIN_LEASE_CANDIDATES_SQL, [
        config.originLeaseDays,
      ]);
      const entitlements = await client.query<{ count: string }>(ENTITLEMENT_COUNT_SQL, [
        config.unpaidReportDays,
        config.failedDays,
        config.entitlementDays,
      ]);
      const intents = await client.query<{ count: string }>(INTENT_COUNT_SQL, [
        config.unpaidReportDays,
        config.failedDays,
        config.entitlementDays,
      ]);
      return {
        jobs: Number(jobs.rows[0]?.count ?? 0),
        counters: Number(counters.rows[0]?.count ?? 0),
        originLeases: Number(originLeases.rows[0]?.count ?? 0),
        entitlements: Number(entitlements.rows[0]?.count ?? 0),
        intents: Number(intents.rows[0]?.count ?? 0),
      };
    });
    return {
      batches: 0,
      jobCandidates: counted.jobs,
      entitlementCandidates: counted.entitlements,
      intentCandidates: counted.intents,
      counterCandidates: counted.counters,
      originLeaseCandidates: counted.originLeases,
      durationMs: Date.now() - started,
    };
  }
  let batches = 0;
  let jobCandidates = 0;
  let entitlementCandidates = 0;
  let intentCandidates = 0;
  for (; batches < config.maxBatches; batches++) {
    const processed = await inTransaction(pool, async (client) => {
      const selected = await client.query<{ id: string }>(JOB_CANDIDATES_SQL, [
        config.unpaidReportDays,
        config.failedDays,
        config.entitlementDays,
        config.batchSize,
      ]);
      if (selected.rows.length === 0) return { jobs: 0, entitlements: 0, intents: 0 };
      const ids = selected.rows.map((row) => row.id);
      // Both RESTRICT references go first: a remaining entitlement or purchase attempt would
      // otherwise fail the whole batch instead of just being carried with its scan.
      const entitlements = await client.query(ENTITLEMENT_DELETE_SQL, [
        ids,
        config.unpaidReportDays,
        config.failedDays,
        config.entitlementDays,
      ]);
      const intents = await client.query(INTENT_DELETE_SQL, [
        ids,
        config.unpaidReportDays,
        config.failedDays,
        config.entitlementDays,
      ]);
      const removed = await client.query(JOB_DELETE_SQL, [
        ids,
        config.unpaidReportDays,
        config.failedDays,
        config.entitlementDays,
      ]);
      return {
        jobs: removed.rowCount ?? 0,
        entitlements: entitlements.rowCount ?? 0,
        intents: intents.rowCount ?? 0,
      };
    });
    jobCandidates += processed.jobs;
    entitlementCandidates += processed.entitlements;
    intentCandidates += processed.intents;
    if (processed.jobs === 0) break;
  }
  let counterCandidates = 0;
  for (let counterBatches = 0; counterBatches < config.maxBatches; counterBatches++) {
    const processed = await inTransaction(pool, async (client) => {
      const removed = await client.query(COUNTER_DELETE_SQL, [
        config.quotaWindowSeconds,
        config.quotaMarginSeconds,
        config.batchSize,
      ]);
      return removed.rowCount ?? 0;
    });
    if (processed === 0) break;
    counterCandidates += processed;
  }
  let originLeaseCandidates = 0;
  for (let leaseBatches = 0; leaseBatches < config.maxBatches; leaseBatches++) {
    const processed = await inTransaction(pool, async (client) => {
      const removed = await client.query(ORIGIN_LEASE_DELETE_SQL, [
        config.originLeaseDays,
        config.batchSize,
      ]);
      return removed.rowCount ?? 0;
    });
    if (processed === 0) break;
    originLeaseCandidates += processed;
  }
  return {
    batches,
    jobCandidates,
    entitlementCandidates,
    intentCandidates,
    counterCandidates,
    originLeaseCandidates,
    durationMs: Date.now() - started,
  };
}
