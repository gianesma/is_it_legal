import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { parsePostgresEnv, parseRetentionEnv } from "@site-compliance/shared";
import { createPostgresPool } from "./postgres-pool.js";
import { runScanRetention } from "./retention.js";

/**
 * Maintenance command for the hard-delete retention sweep, completely separate from the
 * repository runtime: PostgreSQL only, disabled by default, explicit opt-in through
 * SCAN_RETENTION_ENABLED=true, dry-run counts with SCAN_RETENTION_DRY_RUN=true. No memory
 * fallback exists, nothing runs automatically on import, and logs carry only aggregate
 * counts, duration and event names — never job ids, URLs, hashes, cookies, reports or
 * credentials. The pool is closed in finally and any error exits non-zero.
 */
if (existsSync(".env")) loadEnvFile(".env");
const env = parseRetentionEnv(process.env);
if (!env.SCAN_RETENTION_ENABLED) {
  console.error("Retention sweep requires SCAN_RETENTION_ENABLED=true");
  process.exitCode = 1;
} else {
  const config = parsePostgresEnv(process.env);
  const pool = createPostgresPool(config);
  try {
    const outcome = await runScanRetention(pool, {
      unpaidReportDays: env.SCAN_RETENTION_UNPAID_REPORT_DAYS,
      failedDays: env.SCAN_RETENTION_FAILED_DAYS,
      quotaWindowSeconds: env.SCAN_RETENTION_QUOTA_WINDOW_SECONDS,
      quotaMarginSeconds: env.SCAN_RETENTION_QUOTA_MARGIN_SECONDS,
      entitlementDays: env.SCAN_RETENTION_ENTITLEMENT_DAYS,
      originLeaseDays: env.SCAN_RETENTION_ORIGIN_LEASE_DAYS,
      batchSize: env.SCAN_RETENTION_BATCH_SIZE,
      maxBatches: env.SCAN_RETENTION_MAX_BATCHES,
      dryRun: env.SCAN_RETENTION_DRY_RUN,
    });
    console.info(
      JSON.stringify({
        process: "retention",
        event: env.SCAN_RETENTION_DRY_RUN ? "retention_dry_run" : "retention_swept",
        batches: outcome.batches,
        jobCandidates: outcome.jobCandidates,
        entitlementCandidates: outcome.entitlementCandidates,
        intentCandidates: outcome.intentCandidates,
        counterCandidates: outcome.counterCandidates,
        originLeaseCandidates: outcome.originLeaseCandidates,
        durationMs: outcome.durationMs,
      }),
    );
  } catch {
    console.error("Retention sweep failed");
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
