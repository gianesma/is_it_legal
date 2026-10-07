import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  AUDIT_DISCLAIMER,
  ENTITLEMENT_PRODUCT_CODE,
  MIGRATION_EXPECTATIONS,
  publicScanError,
  scanReportSchema,
  summarizeEvaluations,
} from "@site-compliance/shared";
import { migrate } from "../src/migrations.js";
import { createPostgresScanRepository, runScanRetention } from "../src/postgres.js";
import type { ScanRetentionConfig } from "../src/postgres.js";
import { createPostgresTestSandbox } from "../src/testing/postgres-sandbox.js";
import { job, time } from "../src/testing/fixtures.js";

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
  // report_entitlements and checkout_intents reference accounts and scan_jobs with ON DELETE
  // RESTRICT, so every referencing table is truncated in one statement instead of one at a time.
  await admin.query(
    "TRUNCATE scan_jobs, report_entitlements, checkout_intents, paddle_webhook_events, account_identities, accounts",
  );
  await admin.query("TRUNCATE scan_quota_counters");
  await admin.query("TRUNCATE scan_origin_leases");
});
afterAll(async () => {
  await sandbox.close();
  expect(admin.totalCount).toBe(0);
});

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const base: ScanRetentionConfig = {
  // One-day windows keep the fixtures fast; the policy defaults (7 and 365) are pinned by the
  // dedicated boundary tests below and by the shared environment tests.
  unpaidReportDays: 1,
  failedDays: 1,
  entitlementDays: 365,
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
      entitlementCandidates: 0,
      intentCandidates: 0,
      counterCandidates: 0,
      originLeaseCandidates: 0,
    });
    expect(Object.keys(counted).sort()).toEqual([
      "batches",
      "counterCandidates",
      "durationMs",
      "entitlementCandidates",
      "intentCandidates",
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
    // Counted against the published list, so a sweep can never be accused of rewriting history
    // while the set of migrations is free to grow.
    expect(after.rows[0]?.n).toBe(MIGRATION_EXPECTATIONS.length);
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

describe("PostgreSQL retention sweep with entitlements", () => {
  /** An internal account. The external pair is derived from the id and never leaves the repository. */
  async function owningAccount(id: string) {
    await repository.createOrResolveAccount(
      { provider: "oidc", subject: `subject-${id}` },
      id,
      time,
    );
  }
  /**
   * The same synthetic terminal scan the helpers above build, plus the client scope ownership
   * needs: a grant requires the scan to belong to the account.
   */
  async function completedOwnedScan(id: string, accountId: string, finishedHoursAgo = 25) {
    await owningAccount(accountId);
    const scope = createHash("sha256").update(id).digest("hex");
    const finishedAt = hoursAgo(finishedHoursAgo);
    const created = await repository.createJob({
      ...job(id, undefined, scope),
      createdAt: finishedAt,
      updatedAt: finishedAt,
    });
    if (created.status !== "created") throw new Error("Missing scan creation");
    const owned = await repository.claimAnonymousScan({
      scanId: id,
      clientScopeHash: scope,
      accountId,
    });
    if (owned.status !== "claimed") throw new Error("Missing ownership claim");
    const claim = await repository.claimNext(finishedAt, `token-${id}`);
    if (!claim) throw new Error("Missing claim");
    for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
      await repository.updatePhase(id, `token-${id}`, phase, finishedAt);
    const source = scanReportSchema.parse({
      schemaVersion: "1.1.0",
      job: { ...claim.job, status: "completed", finishedAt },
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
  /**
   * A row written straight to the table, so a grant or an end can be placed in the past: the
   * update trigger rejects every application write to an existing row. Every value still passes
   * the migration's constraints. `expiresAgo` may be negative to place `expires_at` in the
   * future (e.g. "-60 days" = expires in sixty days). `productCode` exists so a scan can carry
   * more than one historical row: the grant index is unique per account, scan and product.
   */
  async function insertedEntitlement(input: {
    id: string;
    accountId: string;
    scanId: string;
    productCode?: string;
    status?: "active" | "revoked";
    externalReference?: string | null;
    grantedAgo?: string;
    expiresAgo?: string | null;
    revokedAgo?: string | null;
  }) {
    await admin.query(
      `INSERT INTO report_entitlements
         (id, account_id, scan_id, product_code, status, granted_at, expires_at, revoked_at,
          provider, external_reference, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5,
               clock_timestamp() - $6::interval,
               CASE WHEN $7::text IS NULL THEN NULL ELSE clock_timestamp() - $7::interval END,
               CASE WHEN $8::text IS NULL THEN NULL ELSE clock_timestamp() - $8::interval END,
               'stripe', $9, clock_timestamp() - $6::interval, clock_timestamp() - $6::interval)`,
      [
        input.id,
        input.accountId,
        input.scanId,
        input.productCode ?? ENTITLEMENT_PRODUCT_CODE,
        input.status ?? "active",
        input.grantedAgo ?? "0 seconds",
        input.expiresAgo ?? null,
        input.revokedAgo ?? null,
        input.externalReference ?? null,
      ],
    );
  }
  const entitledScans = async () =>
    (await admin.query<{ n: number }>("SELECT count(*)::int AS n FROM report_entitlements")).rows[0]
      ?.n;

  it("deletes a free report after the ordinary window and keeps one under an active entitlement", async () => {
    await completeOld("free-report", 25);
    await completedOwnedScan("paid-report", "account-paid", 25);
    const granted = await repository.grantEntitlement("ent-paid", {
      accountId: "account-paid",
      scanId: "paid-report",
      productCode: ENTITLEMENT_PRODUCT_CODE,
      provider: "stripe",
      externalReference: "ref-paid",
    });
    if (granted.status !== "granted") throw new Error("Missing grant");
    const outcome = await runScanRetention(admin, base);
    expect(outcome).toMatchObject({ jobCandidates: 1, entitlementCandidates: 0 });
    // The free report is gone; the bought one outlives the ordinary window with its grant.
    expect(await repository.findJob("free-report")).toBeNull();
    expect(await repository.findJob("paid-report")).not.toBeNull();
    expect(
      await repository.findEntitlement("account-paid", "paid-report", ENTITLEMENT_PRODUCT_CODE),
    ).toMatchObject({ state: "active" });
  });

  it("applies the seven-day free window to completed scans and leaves the failed policy separate", async () => {
    await completeOld("free-at-seven", 7 * 24);
    await completeOld("free-past-seven", 8 * 24);
    await failOld("failed-past-seven", 8 * 24);
    // One second inside the window, created last so the sweep runs within the margin.
    await completeOld("free-inside-seven", 6 * 24 + 23 + 59 / 60 + 59 / 3600);
    const outcome = await runScanRetention(admin, {
      ...base,
      unpaidReportDays: 7,
      // Deliberately different from the free window: failed jobs must not move with it.
      failedDays: 30,
    });
    expect(outcome.jobCandidates).toBe(2);
    expect(await repository.findJob("free-inside-seven")).not.toBeNull();
    // Exactly seven days is one whole free window elapsed: deletable, same inclusive boundary
    // the failed window has always used.
    expect(await repository.findJob("free-at-seven")).toBeNull();
    expect(await repository.findJob("free-past-seven")).toBeNull();
    // The failed job is untouched: its own window is separate and unchanged.
    expect(await repository.findJob("failed-past-seven")).not.toBeNull();
  });

  it("keeps a report under an active entitlement past the free window, up to exactly its bought period", async () => {
    await completedOwnedScan("active-within", "account-within", 30 * 24);
    await insertedEntitlement({
      id: "ent-within",
      accountId: "account-within",
      scanId: "active-within",
      grantedAgo: "10 days",
    });
    // Granted exactly 365 days ago: the bought period is one whole window elapsed, so the grant
    // no longer holds the report even though its status is still active.
    await completedOwnedScan("active-lapsed", "account-lapsed", 400 * 24);
    await insertedEntitlement({
      id: "ent-lapsed",
      accountId: "account-lapsed",
      scanId: "active-lapsed",
      grantedAgo: "365 days",
    });
    // One second inside the bought period: still protected.
    await completedOwnedScan("active-inside", "account-inside", 400 * 24);
    await insertedEntitlement({
      id: "ent-inside",
      accountId: "account-inside",
      scanId: "active-inside",
      grantedAgo: "364 days 23:59:59",
    });
    const outcome = await runScanRetention(admin, base);
    expect(outcome).toMatchObject({ jobCandidates: 1, entitlementCandidates: 1 });
    expect(await repository.findJob("active-within")).not.toBeNull();
    expect(await repository.findJob("active-lapsed")).toBeNull();
    expect(await repository.findJob("active-inside")).not.toBeNull();
  });

  it("holds an expired entitlement to the later of its own expiry and the free window", async () => {
    // Expired before the free cutoff, with both windows closed: the report goes.
    await completedOwnedScan("expired-before-free", "account-ebf", 20 * 24);
    await insertedEntitlement({
      id: "ent-ebf",
      accountId: "account-ebf",
      scanId: "expired-before-free",
      grantedAgo: "10 days",
      expiresAgo: "8 days",
    });
    // Expired after the free cutoff: the hold lasted until the later expiry, which has passed.
    await completedOwnedScan("expired-after-free", "account-eaf", 20 * 24);
    await insertedEntitlement({
      id: "ent-eaf",
      accountId: "account-eaf",
      scanId: "expired-after-free",
      grantedAgo: "10 days",
      expiresAgo: "2 days",
    });
    // Expired early, but the free window is still open: the floor holds the report.
    await completedOwnedScan("expired-free-open", "account-efo", 3 * 24);
    await insertedEntitlement({
      id: "ent-efo",
      accountId: "account-efo",
      scanId: "expired-free-open",
      grantedAgo: "2 days",
      expiresAgo: "1 day",
    });
    // Run with the shipped seven-day free window: the third scan is only three days old, so its
    // open free window is the floor that holds it.
    const outcome = await runScanRetention(admin, { ...base, unpaidReportDays: 7 });
    expect(outcome).toMatchObject({ jobCandidates: 2, entitlementCandidates: 2 });
    expect(await repository.findJob("expired-before-free")).toBeNull();
    expect(await repository.findJob("expired-after-free")).toBeNull();
    expect(await repository.findJob("expired-free-open")).not.toBeNull();
  });

  it("never lets a revocation delete retroactively what was originally granted", async () => {
    // Revoked two days ago, but the grant bought the standard 365-day hold: still protected.
    // The old behaviour deleted this report; revocation must not shorten the bought period.
    await completedOwnedScan("revoked-inside", "account-ri", 25);
    await insertedEntitlement({
      id: "ent-ri",
      accountId: "account-ri",
      scanId: "revoked-inside",
      status: "revoked",
      grantedAgo: "30 days",
      revokedAgo: "2 days",
    });
    // The grant carried its own expiry, still ahead: that originally granted expiry is honoured.
    await completedOwnedScan("revoked-expiry-ahead", "account-rea", 400 * 24);
    await insertedEntitlement({
      id: "ent-rea",
      accountId: "account-rea",
      scanId: "revoked-expiry-ahead",
      status: "revoked",
      grantedAgo: "30 days",
      expiresAgo: "-60 days",
      revokedAgo: "2 days",
    });
    // Revoked long after the bought period elapsed, with the free window closed too: only then
    // does the report go.
    await completedOwnedScan("revoked-lapsed", "account-rl", 30 * 24);
    await insertedEntitlement({
      id: "ent-rl",
      accountId: "account-rl",
      scanId: "revoked-lapsed",
      status: "revoked",
      grantedAgo: "400 days",
      revokedAgo: "2 days",
    });
    // A revoked grant whose bought period elapsed never cuts below an open free window.
    await completedOwnedScan("revoked-free-open", "account-rfo", 1);
    await insertedEntitlement({
      id: "ent-rfo",
      accountId: "account-rfo",
      scanId: "revoked-free-open",
      status: "revoked",
      grantedAgo: "400 days",
      revokedAgo: "2 days",
    });
    const outcome = await runScanRetention(admin, base);
    expect(outcome).toMatchObject({ jobCandidates: 1, entitlementCandidates: 1 });
    expect(await repository.findJob("revoked-inside")).not.toBeNull();
    expect(await repository.findJob("revoked-expiry-ahead")).not.toBeNull();
    expect(await repository.findJob("revoked-lapsed")).toBeNull();
    expect(await repository.findJob("revoked-free-open")).not.toBeNull();
    expect(await entitledScans()).toBe(3);
  });

  it("takes the greatest protection among the scan's entitlements and none from another scan", async () => {
    // Two rows on one scan: the lapsed one alone would release it, the active one holds it.
    await completedOwnedScan("multi-grant", "account-multi", 8 * 24);
    await insertedEntitlement({
      id: "ent-multi-dead",
      accountId: "account-multi",
      scanId: "multi-grant",
      // The grant index is unique per account, scan and product: a historical row carries the
      // product code it was actually sold under.
      productCode: "full_report_single_v0",
      grantedAgo: "400 days",
    });
    await insertedEntitlement({
      id: "ent-multi-live",
      accountId: "account-multi",
      scanId: "multi-grant",
      grantedAgo: "3 days",
    });
    // The same lapsed grant alone on another scan protects nothing.
    await completedOwnedScan("multi-lapsed", "account-lapsed-only", 8 * 24);
    await insertedEntitlement({
      id: "ent-lapsed-only",
      accountId: "account-lapsed-only",
      scanId: "multi-lapsed",
      grantedAgo: "400 days",
    });
    // An active grant on a neighbouring scan never reaches a free one.
    await completedOwnedScan("neighbour-paid", "account-neighbour", 8 * 24);
    await insertedEntitlement({
      id: "ent-neighbour",
      accountId: "account-neighbour",
      scanId: "neighbour-paid",
      grantedAgo: "3 days",
    });
    await completeOld("neighbour-free", 8 * 24);
    const outcome = await runScanRetention(admin, { ...base, unpaidReportDays: 7 });
    expect(outcome.jobCandidates).toBe(2);
    expect(await repository.findJob("multi-grant")).not.toBeNull();
    expect(await repository.findJob("multi-lapsed")).toBeNull();
    expect(await repository.findJob("neighbour-paid")).not.toBeNull();
    expect(await repository.findJob("neighbour-free")).toBeNull();
  });

  it("ignores an entitlement that belongs to a different account than the scan", async () => {
    // The ownership trigger rejects such a row in normal operation. Disabling it only for the
    // insert proves the sweep predicate itself never lets an unrelated account hold a report.
    await completedOwnedScan("foreign-held", "account-owner", 8 * 24);
    await repository.createOrResolveAccount(
      { provider: "oidc", subject: "subject-foreign" },
      "account-foreign",
      time,
    );
    await admin.query("ALTER TABLE report_entitlements DISABLE TRIGGER report_entitlements_owner");
    try {
      await insertedEntitlement({
        id: "ent-foreign",
        accountId: "account-foreign",
        scanId: "foreign-held",
      });
    } finally {
      await admin.query("ALTER TABLE report_entitlements ENABLE TRIGGER report_entitlements_owner");
    }
    const outcome = await runScanRetention(admin, { ...base, unpaidReportDays: 7 });
    expect(outcome).toMatchObject({ jobCandidates: 1, entitlementCandidates: 1 });
    expect(await repository.findJob("foreign-held")).toBeNull();
    expect(await entitledScans()).toBe(0);
  });

  it("removes the entitlement rows of a scan before the scan itself, with no foreign-key failure", async () => {
    for (let index = 0; index < 3; index++) {
      await completedOwnedScan(`entitled-${index}`, `account-batch-${index}`, 25);
      await insertedEntitlement({
        id: `ent-batch-${index}`,
        accountId: `account-batch-${index}`,
        scanId: `entitled-${index}`,
        grantedAgo: "400 days",
      });
    }
    // Several batches, each deleting entitlements before the scans they reference: a RESTRICT key
    // met in the wrong order would fail the whole batch instead of reporting these counts.
    const outcome = await runScanRetention(admin, { ...base, batchSize: 2 });
    expect(outcome).toMatchObject({ batches: 2, jobCandidates: 3, entitlementCandidates: 3 });
    expect(
      (await admin.query<{ n: number }>("SELECT count(*)::int AS n FROM scan_jobs")).rows[0]?.n,
    ).toBe(0);
    expect(await entitledScans()).toBe(0);
  });

  it("never deletes a queued or running scan, even when it carries an entitlement", async () => {
    // A running scan: created, owned by the account and claimed by a worker.
    await owningAccount("account-running");
    const runningScope = createHash("sha256").update("running-with-grant").digest("hex");
    await repository.createJob({
      ...job("running-with-grant", undefined, runningScope, "https://running.example.com/"),
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(2),
    });
    const ownedRunning = await repository.claimAnonymousScan({
      scanId: "running-with-grant",
      clientScopeHash: runningScope,
      accountId: "account-running",
    });
    if (ownedRunning.status !== "claimed") throw new Error("Missing ownership claim");
    if (!(await repository.claimNext(hoursAgo(2), "token-running")))
      throw new Error("Missing claim");
    // A queued scan of the account, owned but never claimed by a worker.
    await owningAccount("account-queued");
    const queuedScope = createHash("sha256").update("queued-with-grant").digest("hex");
    await repository.createJob({
      ...job("queued-with-grant", undefined, queuedScope, "https://queued.example.com/"),
      createdAt: hoursAgo(2),
      updatedAt: hoursAgo(2),
    });
    const ownedQueued = await repository.claimAnonymousScan({
      scanId: "queued-with-grant",
      clientScopeHash: queuedScope,
      accountId: "account-queued",
    });
    if (ownedQueued.status !== "claimed") throw new Error("Missing ownership claim");
    // Both carry a grant whose own period has already lapsed.
    await insertedEntitlement({
      id: "ent-running",
      accountId: "account-running",
      scanId: "running-with-grant",
      grantedAgo: "400 days",
    });
    await insertedEntitlement({
      id: "ent-queued",
      accountId: "account-queued",
      scanId: "queued-with-grant",
      grantedAgo: "400 days",
    });
    const outcome = await runScanRetention(admin, base);
    expect(outcome).toMatchObject({ jobCandidates: 0, entitlementCandidates: 0 });
    expect(await repository.findJob("running-with-grant")).toMatchObject({ status: "running" });
    expect(await repository.findJob("queued-with-grant")).toMatchObject({ status: "queued" });
    expect(await entitledScans()).toBe(2);
  });

  it("counts the entitlements of deletable scans in dry-run and mutates nothing", async () => {
    await completedOwnedScan("dry-entitled", "account-dry", 25);
    await insertedEntitlement({
      id: "ent-dry",
      accountId: "account-dry",
      scanId: "dry-entitled",
      grantedAgo: "400 days",
    });
    // A kept scan whose entitlement must not be counted.
    await completedOwnedScan("dry-kept", "account-kept", 25);
    await insertedEntitlement({
      id: "ent-kept",
      accountId: "account-kept",
      scanId: "dry-kept",
      externalReference: "ref-kept",
    });
    const counted = await runScanRetention(admin, { ...base, dryRun: true });
    expect(counted).toMatchObject({
      batches: 0,
      jobCandidates: 1,
      entitlementCandidates: 1,
    });
    expect(await repository.findJob("dry-entitled")).not.toBeNull();
    expect(await entitledScans()).toBe(2);
    const swept = await runScanRetention(admin, base);
    expect(swept).toMatchObject({ jobCandidates: 1, entitlementCandidates: 1 });
    expect(await repository.findJob("dry-entitled")).toBeNull();
    expect(await repository.findJob("dry-kept")).not.toBeNull();
    expect(await entitledScans()).toBe(1);
  });

  it("rolls back entitlement and scan deletions together when a batch fails", async () => {
    await completedOwnedScan("rollback-entitled", "account-rb", 25);
    await insertedEntitlement({
      id: "ent-rb",
      accountId: "account-rb",
      scanId: "rollback-entitled",
      grantedAgo: "400 days",
    });
    await admin.query(`CREATE FUNCTION reject_retention_delete() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'retention delete rejected'; END; $$`);
    await admin.query(
      "CREATE TRIGGER reject_retention_delete BEFORE DELETE ON scan_jobs FOR EACH ROW EXECUTE FUNCTION reject_retention_delete()",
    );
    try {
      await expect(runScanRetention(admin, base)).rejects.toThrow(/^Database operation failed$/);
      // Entitlement rows are deleted first in the same transaction: the failure must restore
      // both the scan and its entitlement, with nothing half-removed.
      expect(await repository.findJob("rollback-entitled")).not.toBeNull();
      expect(await entitledScans()).toBe(1);
    } finally {
      await admin.query("DROP TRIGGER reject_retention_delete ON scan_jobs");
      await admin.query("DROP FUNCTION reject_retention_delete()");
    }
  });

  it("lets two concurrent sweepers share entitled scans without double counting", async () => {
    for (let index = 0; index < 6; index++) {
      await completedOwnedScan(`race-entitled-${index}`, `account-race-${index}`, 8 * 24);
      await insertedEntitlement({
        id: `ent-race-${index}`,
        accountId: `account-race-${index}`,
        scanId: `race-entitled-${index}`,
        grantedAgo: "400 days",
      });
    }
    const secondPool = sandbox.createPool();
    try {
      const [one, two] = await Promise.all([
        runScanRetention(admin, { ...base, unpaidReportDays: 7, batchSize: 2, maxBatches: 10 }),
        runScanRetention(secondPool, {
          ...base,
          unpaidReportDays: 7,
          batchSize: 2,
          maxBatches: 10,
        }),
      ]);
      // Every row is processed exactly once across both sweepers, entitlements included, and the
      // temporary schema is left with no residue.
      expect(one.jobCandidates + two.jobCandidates).toBe(6);
      expect(one.entitlementCandidates + two.entitlementCandidates).toBe(6);
      expect((await admin.query("SELECT count(*)::int AS n FROM scan_jobs")).rows[0]?.n).toBe(0);
      expect(await entitledScans()).toBe(0);
    } finally {
      await secondPool.end();
      expect(secondPool.totalCount).toBe(0);
    }
  });
});
