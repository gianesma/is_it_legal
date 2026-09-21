import type { Pool } from "pg";
import { inTransaction } from "./postgres-pool.js";

export interface ScanRetentionConfig {
  /** completed|partial jobs are deleted after this many days. */
  completedDays: number;
  /** failed jobs are deleted after this many days. */
  failedDays: number;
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
    completedDays: value(input.completedDays, 1, 3650),
    failedDays: value(input.failedDays, 1, 3650),
    quotaWindowSeconds: value(input.quotaWindowSeconds, 60, 86400),
    quotaMarginSeconds: value(input.quotaMarginSeconds, 0, 86400),
    originLeaseDays: value(input.originLeaseDays, 1, 3650),
    batchSize: value(input.batchSize, 1, 1000),
    maxBatches: value(input.maxBatches, 1, 100),
    dryRun: input.dryRun === true,
  };
}

const JOB_CANDIDATES_SQL = `
  SELECT id FROM scan_jobs
  WHERE (status IN ('completed', 'partial') AND finished_at <= clock_timestamp() - $1 * interval '1 day')
     OR (status = 'failed' AND finished_at <= clock_timestamp() - $2 * interval '1 day')
  ORDER BY finished_at
  LIMIT $3
  FOR UPDATE SKIP LOCKED`;
const JOB_COUNT_SQL = `
  SELECT count(*)::int AS count FROM scan_jobs
  WHERE (status IN ('completed', 'partial') AND finished_at <= clock_timestamp() - $1 * interval '1 day')
     OR (status = 'failed' AND finished_at <= clock_timestamp() - $2 * interval '1 day')`;
const JOB_DELETE_SQL = `
  DELETE FROM scan_jobs
  WHERE id = ANY($1::text[])
    AND ((status IN ('completed', 'partial') AND finished_at <= clock_timestamp() - $2 * interval '1 day')
      OR (status = 'failed' AND finished_at <= clock_timestamp() - $3 * interval '1 day'))`;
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
        config.completedDays,
        config.failedDays,
      ]);
      const counters = await client.query<{ count: string }>(COUNTER_CANDIDATES_SQL, [
        config.quotaWindowSeconds,
        config.quotaMarginSeconds,
      ]);
      const originLeases = await client.query<{ count: string }>(ORIGIN_LEASE_CANDIDATES_SQL, [
        config.originLeaseDays,
      ]);
      return {
        jobs: Number(jobs.rows[0]?.count ?? 0),
        counters: Number(counters.rows[0]?.count ?? 0),
        originLeases: Number(originLeases.rows[0]?.count ?? 0),
      };
    });
    return {
      batches: 0,
      jobCandidates: counted.jobs,
      counterCandidates: counted.counters,
      originLeaseCandidates: counted.originLeases,
      durationMs: Date.now() - started,
    };
  }
  let batches = 0;
  let jobCandidates = 0;
  for (; batches < config.maxBatches; batches++) {
    const processed = await inTransaction(pool, async (client) => {
      const selected = await client.query<{ id: string }>(JOB_CANDIDATES_SQL, [
        config.completedDays,
        config.failedDays,
        config.batchSize,
      ]);
      if (selected.rows.length === 0) return 0;
      const removed = await client.query(JOB_DELETE_SQL, [
        selected.rows.map((row) => row.id),
        config.completedDays,
        config.failedDays,
      ]);
      return removed.rowCount ?? 0;
    });
    jobCandidates += processed;
    if (processed === 0) break;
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
    counterCandidates,
    originLeaseCandidates,
    durationMs: Date.now() - started,
  };
}
