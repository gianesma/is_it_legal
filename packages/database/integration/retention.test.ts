import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  AUDIT_DISCLAIMER,
  publicScanError,
  scanReportSchema,
  summarizeEvaluations,
} from "@site-compliance/shared";
import { migrate } from "../src/migrations.js";
import { createPostgresScanRepository, runScanRetention } from "../src/postgres.js";
import type { ScanRetentionConfig } from "../src/postgres.js";
import { createPostgresTestSandbox } from "../src/testing/postgres-sandbox.js";
import { job } from "../src/testing/fixtures.js";

// Fail closed before creating a pool. No fallback to DATABASE_URL or implicit pg environment.
const sandbox = createPostgresTestSandbox(process.env);
const admin = sandbox.pool;
const verifyTestDatabase = sandbox.verify;
beforeAll(async () => {
  await sandbox.initialize();
  await migrate(admin);
});
beforeEach(async () => {
  await verifyTestDatabase();
  await admin.query("TRUNCATE scan_jobs");
  await admin.query("TRUNCATE scan_quota_counters");
  await admin.query("TRUNCATE scan_origin_leases");
});
afterAll(async () => {
  await sandbox.close();
  expect(admin.totalCount).toBe(0);
});

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const base: ScanRetentionConfig = {
  completedDays: 1,
  failedDays: 1,
  quotaWindowSeconds: 60,
  quotaMarginSeconds: 3600,
  originLeaseDays: 30,
  batchSize: 100,
  maxBatches: 10,
  dryRun: false,
};

// Cooldown disabled: these sweeps exercise many sequential jobs of the same origin and
// never test coordination, so an immediate re-claim after a release must be possible.
const repository = createPostgresScanRepository(admin, { originLease: { cooldownMs: 0 } });
async function completeOld(
  id: string,
  finishedHoursAgo = 25,
  status: "completed" | "partial" = "completed",
  key?: string,
) {
  const finishedAt = hoursAgo(finishedHoursAgo);
  await repository.createJob({
    ...job(id, key, undefined),
    createdAt: finishedAt,
    updatedAt: finishedAt,
  });
  const claim = await repository.claimNext(finishedAt, `token-${id}`);
  if (!claim) throw new Error("Missing claim");
  for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
    await repository.updatePhase(id, `token-${id}`, phase, finishedAt);
  // Synthetic report aligned with this scan's timestamps; the shared fixture is historical.
  const source = scanReportSchema.parse({
    schemaVersion: "1.1.0",
    job: { ...claim.job, status, finishedAt },
    generatedAt: finishedAt,
    evidence: [],
    rules: [],
    evaluations: [],
    findings: [],
    limitations: ["Synthetic repository fixture, no collection"],
    disclaimer: AUDIT_DISCLAIMER,
    evaluationRun: {
      catalogVersion: claim.job.catalogVersion,
      engineVersion: "1.0.0",
      jurisdictionRegistryVersion: "1.0.0",
      evaluatedAt: finishedAt,
      applicability: [],
      consideredRules: [],
      appliedRules: [],
      notApplicableRules: [],
      undeterminedRules: [],
      evidenceIds: [],
      coverageWarnings: [],
      summary: summarizeEvaluations([], []),
    },
  });
  const result = await repository.completeJob(
    id,
    `token-${id}`,
    claim.origin.originHash,
    source,
    finishedAt,
  );
  if (result.status !== "updated") throw new Error("Missing terminal state");
}
async function failOld(id: string, finishedHoursAgo = 25) {
  const finishedAt = hoursAgo(finishedHoursAgo);
  await repository.createJob({
    ...job(id, undefined, undefined),
    createdAt: finishedAt,
    updatedAt: finishedAt,
  });
  const claim = await repository.claimNext(finishedAt, `token-${id}`);
  if (!claim) throw new Error("Missing claim");
  const result = await repository.failJob(
    id,
    `token-${id}`,
    claim.origin.originHash,
    publicScanError("timeout", "validating_target"),
    finishedAt,
  );
  if (result.status !== "updated") throw new Error("Missing terminal state");
}

describe("PostgreSQL retention sweep", () => {
  it("deletes only terminal jobs past their cutoff and never touches the others", async () => {
    await completeOld("old-completed", 25);
    await completeOld("old-partial", 26, "partial");
    await failOld("old-failed", 25);
    await completeOld("recent-completed", 23);
    await failOld("recent-failed", 23);
    await repository.createJob(job("running"));
    await repository.claimNext(hoursAgo(1), "running-token");
    // Expired lease still means running: retention must never delete it.
    await admin.query(
      "UPDATE scan_jobs SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE id = $1",
      ["running"],
    );
    await repository.createJob(job("queued"));
    const outcome = await runScanRetention(admin, base);
    expect(outcome.jobCandidates).toBe(3);
    for (const gone of ["old-completed", "old-partial", "old-failed"])
      expect(await repository.findJob(gone)).toBeNull();
    for (const kept of ["recent-completed", "recent-failed", "queued", "running"])
      expect(await repository.findJob(kept)).not.toBeNull();
    // Hard delete: the idempotency record is unrecoverable too.
    expect(outcome).toMatchObject({ batches: 1, counterCandidates: 0 });
  });
  it("respects the exact cutoff boundary for every terminal state", async () => {
    await completeOld("just-before", 25);
    await completeOld("just-after", 23);
    await failOld("failed-before", 25);
    await failOld("failed-after", 23);
    const outcome = await runScanRetention(admin, base);
    expect(outcome.jobCandidates).toBe(2);
    expect(await repository.findJob("just-before")).toBeNull();
    expect(await repository.findJob("failed-before")).toBeNull();
    expect(await repository.findJob("just-after")).not.toBeNull();
    expect(await repository.findJob("failed-after")).not.toBeNull();
  });
  it("dry-run returns aggregate counts only and mutates nothing", async () => {
    await completeOld("dry-1");
    await completeOld("dry-2");
    const counted = await runScanRetention(admin, { ...base, dryRun: true });
    expect(counted).toMatchObject({
      batches: 0,
      jobCandidates: 2,
      counterCandidates: 0,
      originLeaseCandidates: 0,
    });
    expect(Object.keys(counted).sort()).toEqual([
      "batches",
      "counterCandidates",
      "durationMs",
      "jobCandidates",
      "originLeaseCandidates",
    ]);
    expect(await repository.findJob("dry-1")).not.toBeNull();
    expect(await repository.findJob("dry-2")).not.toBeNull();
    const swept = await runScanRetention(admin, base);
    expect(swept.jobCandidates).toBe(2);
    expect(await repository.findJob("dry-1")).toBeNull();
  });
  it("honors batch size and the maximum number of batches per execution", async () => {
    for (let index = 0; index < 250; index++) await completeOld(`batch-${index}`, 25);
    const first = await runScanRetention(admin, { ...base, batchSize: 100, maxBatches: 2 });
    expect(first.jobCandidates).toBe(200);
    expect(first.batches).toBe(2);
    let remaining = 0;
    for (let index = 0; index < 250; index++)
      if ((await repository.findJob(`batch-${index}`)) !== null) remaining++;
    expect(remaining).toBe(50);
    const second = await runScanRetention(admin, { ...base, batchSize: 100, maxBatches: 10 });
    expect(second.jobCandidates).toBe(50);
    expect(await repository.findJob("batch-0")).toBeNull();
    expect(await repository.findJob("batch-249")).toBeNull();
  });
  it("lets two concurrent sweepers delete disjoint rows without double counting", async () => {
    for (let index = 0; index < 12; index++) await completeOld(`race-${index}`, 25);
    const secondPool = sandbox.createPool();
    try {
      const [one, two] = await Promise.all([
        runScanRetention(admin, { ...base, batchSize: 5, maxBatches: 10 }),
        runScanRetention(secondPool, { ...base, batchSize: 5, maxBatches: 10 }),
      ]);
      expect(one.jobCandidates + two.jobCandidates).toBe(12);
      expect((await admin.query("SELECT count(*)::int AS n FROM scan_jobs")).rows[0]?.n).toBe(0);
    } finally {
      await secondPool.end();
      expect(secondPool.totalCount).toBe(0);
    }
  });
  it("rolls back the whole batch when a deletion fails", async () => {
    await completeOld("rollback-1");
    await completeOld("rollback-2");
    await admin.query(`CREATE FUNCTION reject_retention_delete() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'retention delete rejected'; END; $$`);
    await admin.query(
      "CREATE TRIGGER reject_retention_delete BEFORE DELETE ON scan_jobs FOR EACH ROW EXECUTE FUNCTION reject_retention_delete()",
    );
    try {
      await expect(runScanRetention(admin, base)).rejects.toThrow(/^Database operation failed$/);
      expect(await repository.findJob("rollback-1")).not.toBeNull();
      expect(await repository.findJob("rollback-2")).not.toBeNull();
    } finally {
      await admin.query("DROP TRIGGER reject_retention_delete ON scan_jobs");
      await admin.query("DROP FUNCTION reject_retention_delete()");
    }
  });
  it("cleans expired quota counters after the window plus margin, keeping active ones", async () => {
    const nowSeconds = Math.floor(Date.now() / 1000);
    const expired = nowSeconds - 60 - 3600 - 10;
    const withinMargin = nowSeconds - 60 - 3600 + 5;
    const active = nowSeconds - 60;
    await admin.query(
      "INSERT INTO scan_quota_counters (scope, window_start, key, count) VALUES ('client', $1, $4, 1), ('client', $2, $5, 1), ('origin', $3, $6, 1)",
      [expired, withinMargin, active, "a".repeat(64), "b".repeat(64), "c".repeat(64)],
    );
    const outcome = await runScanRetention(admin, base);
    expect(outcome.counterCandidates).toBe(1);
    const rows = await admin.query(
      "SELECT window_start FROM scan_quota_counters ORDER BY window_start",
    );
    expect(rows.rows.map((row) => Number(row.window_start))).toEqual([withinMargin, active]);
  });
  it("keeps migration history intact through every sweep", async () => {
    const before = await admin.query("SELECT count(*)::int AS n FROM schema_migrations");
    await completeOld("history-1", 25);
    await runScanRetention(admin, base);
    await runScanRetention(admin, { ...base, dryRun: true });
    const after = await admin.query("SELECT count(*)::int AS n FROM schema_migrations");
    expect(after.rows[0]?.n).toBe(before.rows[0]?.n);
    expect(after.rows[0]?.n).toBe(11);
  });
  it("leaves reads as not-found after the hard delete, including idempotent lookups", async () => {
    await completeOld("gone-with-key", 25, "completed", "retention-key");
    expect(await repository.findJob("gone-with-key")).not.toBeNull();
    await runScanRetention(admin, base);
    expect(await repository.findJob("gone-with-key")).toBeNull();
    expect(await repository.findByIdempotencyKey(null, "retention-key")).toBeNull();
    expect(await repository.findReport("gone-with-key")).toBeNull();
  });
});
