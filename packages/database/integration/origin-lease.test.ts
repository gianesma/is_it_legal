import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { publicScanError } from "@site-compliance/shared";
import { migrate } from "../src/migrations.js";
import { createPostgresScanRepository, runScanRetention } from "../src/postgres.js";
import { submissionFingerprint } from "../src/postgres-mapping.js";
import { originKeySha256 } from "../src/quotas.js";
import { createPostgresTestSandbox } from "../src/testing/postgres-sandbox.js";
import { job, report, time } from "../src/testing/fixtures.js";

// Fail closed before creating a pool. No fallback to DATABASE_URL or implicit pg environment.
const sandbox = createPostgresTestSandbox(process.env);
const admin = sandbox.pool;
const verifyTestDatabase = sandbox.verify;
beforeAll(async () => {
  await sandbox.initialize();
  await migrate(admin); // applies 001-009: migration 009 is verified here
});
beforeEach(async () => {
  await verifyTestDatabase();
  // Every table referencing scan_jobs is truncated with it: RESTRICT keys refuse a partial set.
  await admin.query(
    "TRUNCATE scan_jobs, report_entitlements, checkout_intents, paddle_webhook_events",
  );
  await admin.query("TRUNCATE scan_origin_leases");
});
afterAll(async () => {
  await sandbox.close();
  expect(admin.totalCount).toBe(0);
});

const originA = "https://coord-a.example.com/";
const originB = "https://coord-b.example.com/";
const originOptions = { originLease: { leaseMs: 5000, cooldownMs: 500 } };

describe("PostgreSQL distributed per-origin coordination", () => {
  it("stores only the canonical-origin digest in the designed columns", async () => {
    const repository = createPostgresScanRepository(admin, originOptions);
    await repository.createJob(job("cols", undefined, undefined, originA));
    await repository.claimNext(time, "worker");
    const columns = await admin.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'scan_origin_leases'",
    );
    expect(columns.rows.map((row) => row.column_name).sort()).toEqual([
      "acquired_at",
      "expires_at",
      "next_allowed_at",
      "origin_hash",
      "owner_token",
      "released_at",
      "scan_job_id",
    ]);
    const rows = await admin.query("SELECT * FROM scan_origin_leases");
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]?.origin_hash).toBe(originKeySha256(originA));
    expect(JSON.stringify(rows.rows)).not.toContain("coord-a.example.com");
    expect(JSON.stringify(await repository.findJob("cols"))).not.toContain(
      originKeySha256(originA),
    );
  });
  it("claims a pre-009 legacy job without any lease row (prudent transition)", async () => {
    // A historical row inserted exactly as migrations 001-008 shaped it: no origin lease.
    const legacy = job("legacy-job");
    await admin.query(
      `INSERT INTO scan_jobs (id, request, request_fingerprint, catalog_version, status, phase, attempt, created_at, updated_at)
       VALUES ($1, $2::jsonb, $3, $4, 'queued', 'waiting', 0, $5, $5)`,
      [
        "legacy-job",
        JSON.stringify(legacy.request),
        submissionFingerprint(legacy),
        legacy.catalogVersion,
        new Date(time),
      ],
    );
    const repository = createPostgresScanRepository(admin, originOptions);
    const claim = await repository.claimNext(time, "worker");
    expect(claim?.job.id).toBe("legacy-job");
    expect(claim?.origin.originHash).toBe(originKeySha256("https://example.com/"));
  });
  it("gives one active owner per origin across two real pools and lets origins run in parallel", async () => {
    const repository = createPostgresScanRepository(admin, originOptions);
    await repository.createJob(job("a-1", undefined, undefined, originA));
    await repository.createJob(job("a-2", undefined, undefined, originA));
    await repository.createJob(job("b-1", undefined, undefined, originB));
    const secondPool = sandbox.createPool();
    try {
      const second = createPostgresScanRepository(secondPool, originOptions);
      const [one, two] = await Promise.all([
        repository.claimNext(time, "worker-1"),
        second.claimNext(time, "worker-2"),
      ]);
      // Exactly one worker owns origin A; the other skips the busy head and takes origin B.
      expect([one?.job.id, two?.job.id].sort()).toEqual(["a-1", "b-1"]);
      expect(await repository.claimNext(time, "worker-3")).toBeNull();
      const held = await admin.query(
        "SELECT origin_hash, owner_token FROM scan_origin_leases ORDER BY origin_hash",
      );
      expect(held.rows).toHaveLength(2);
      for (const row of held.rows) expect(row.owner_token).not.toBeNull();
    } finally {
      await secondPool.end();
      expect(secondPool.totalCount).toBe(0);
    }
  });
  it("recovers a crashed lease only after expiry and fences the stale owner across pools", async () => {
    const repository = createPostgresScanRepository(admin, originOptions);
    await repository.createJob(job("a-1", undefined, undefined, originA));
    await repository.createJob(job("a-2", undefined, undefined, originA));
    const first = await repository.claimNext(time, "worker-1");
    if (!first) throw new Error("Missing claim");
    for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
      await repository.updatePhase("a-1", "worker-1", phase, time);
    expect(await repository.claimNext(time, "worker-2")).toBeNull();
    // Crash: the lease stays held until expiry, then another pool recovers the origin.
    await admin.query(
      "UPDATE scan_origin_leases SET expires_at = clock_timestamp() - interval '1 second' WHERE owner_token IS NOT NULL",
    );
    const secondPool = sandbox.createPool();
    try {
      const second = createPostgresScanRepository(secondPool, originOptions);
      const takeover = await second.claimNext(time, "worker-2");
      expect(takeover?.job.id).toBe("a-2");
      if (!takeover) throw new Error("Missing take-over");
      // The stale owner can neither renew, release nor finalize anything.
      expect(await repository.renewLease("a-1", "worker-1", first.origin.originHash)).toEqual({
        status: "ownership_lost",
      });
      expect(
        await repository.completeJob(
          "a-1",
          "worker-1",
          first.origin.originHash,
          report(first.job),
          time,
        ),
      ).toEqual({ status: "ownership_lost" });
      expect(
        await repository.failJob(
          "a-1",
          "worker-1",
          first.origin.originHash,
          publicScanError("timeout", "finalizing"),
          time,
        ),
      ).toEqual({ status: "ownership_lost" });
      expect(await repository.findJob("a-1")).toMatchObject({ status: "running" });
      // The take-over owner finalizes cleanly: terminal state and cooldown release together.
      for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
        await second.updatePhase("a-2", "worker-2", phase, time);
      expect(
        await second.completeJob(
          "a-2",
          "worker-2",
          takeover.origin.originHash,
          report(takeover.job),
          time,
        ),
      ).toMatchObject({ status: "updated" });
      const released = await admin.query(
        "SELECT owner_token, next_allowed_at FROM scan_origin_leases WHERE origin_hash = $1",
        [first.origin.originHash],
      );
      expect(released.rows[0]?.owner_token).toBeNull();
      expect(await repository.claimNext(time, "worker-3")).toBeNull();
    } finally {
      await secondPool.end();
      expect(secondPool.totalCount).toBe(0);
    }
  });
  it("applies the cooldown around the boundary with the PostgreSQL clock", async () => {
    const repository = createPostgresScanRepository(admin, originOptions);
    await repository.createJob(job("a-1", undefined, undefined, originA));
    await repository.createJob(job("a-2", undefined, undefined, originA));
    const first = await repository.claimNext(time, "worker-1");
    if (!first) throw new Error("Missing claim");
    for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
      await repository.updatePhase("a-1", "worker-1", phase, time);
    expect(
      await repository.completeJob(
        "a-1",
        "worker-1",
        first.origin.originHash,
        report(first.job),
        time,
      ),
    ).toMatchObject({ status: "updated" });
    // Inside the 500 ms cooldown: blocked. Shift the deadline back past the boundary: claimable.
    expect(await repository.claimNext(time, "worker-2")).toBeNull();
    await admin.query(
      "UPDATE scan_origin_leases SET next_allowed_at = next_allowed_at - interval '400 milliseconds'",
    );
    expect(await repository.claimNext(time, "worker-2")).toBeNull();
    await admin.query(
      "UPDATE scan_origin_leases SET next_allowed_at = next_allowed_at - interval '200 milliseconds'",
    );
    expect((await repository.claimNext(time, "worker-2"))?.job.id).toBe("a-2");
  });
  it("rolls the whole finalization back when the job update fails, keeping the lease held", async () => {
    const repository = createPostgresScanRepository(admin, originOptions);
    await repository.createJob(job("a-1", undefined, undefined, originA));
    const first = await repository.claimNext(time, "worker-1");
    if (!first) throw new Error("Missing claim");
    for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
      await repository.updatePhase("a-1", "worker-1", phase, time);
    await admin.query(`CREATE FUNCTION reject_origin_finalize() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'finalize rejected'; END; $$`);
    await admin.query(
      "CREATE TRIGGER reject_origin_finalize BEFORE UPDATE OF status ON scan_jobs FOR EACH ROW EXECUTE FUNCTION reject_origin_finalize()",
    );
    try {
      await expect(
        repository.completeJob("a-1", "worker-1", first.origin.originHash, report(first.job), time),
      ).rejects.toThrow(/^Database operation failed$/);
      // Nothing persisted: the job is still running and the origin lease is still held.
      expect(await repository.findJob("a-1")).toMatchObject({ status: "running" });
      const held = await admin.query(
        "SELECT owner_token FROM scan_origin_leases WHERE origin_hash = $1",
        [first.origin.originHash],
      );
      expect(held.rows[0]?.owner_token).toBe("worker-1");
    } finally {
      await admin.query("DROP TRIGGER reject_origin_finalize ON scan_jobs");
      await admin.query("DROP FUNCTION reject_origin_finalize()");
    }
  });
  it("sweeps only very expired released lease rows, never held or cooling-down ones", async () => {
    const repository = createPostgresScanRepository(admin, originOptions);
    await repository.createJob(job("a-1", undefined, undefined, originA));
    const claim = await repository.claimNext(time, "worker-1");
    if (!claim) throw new Error("Missing claim");
    await repository.completeJob(
      "a-1",
      "worker-1",
      claim.origin.originHash,
      report(claim.job),
      time,
    );
    await admin.query(
      `INSERT INTO scan_origin_leases (origin_hash, acquired_at, released_at, next_allowed_at)
       VALUES ($1, clock_timestamp(), clock_timestamp(), clock_timestamp() - interval '31 days'),
              ($2, clock_timestamp(), clock_timestamp(), clock_timestamp() - interval '1 day')`,
      ["a".repeat(64), "b".repeat(64)],
    );
    const outcome = await runScanRetention(admin, {
      unpaidReportDays: 1,
      failedDays: 1,
      entitlementDays: 365,
      quotaWindowSeconds: 60,
      quotaMarginSeconds: 3600,
      originLeaseDays: 30,
      batchSize: 100,
      maxBatches: 10,
      dryRun: false,
    });
    expect(outcome.originLeaseCandidates).toBe(1);
    const rows = await admin.query(
      "SELECT origin_hash FROM scan_origin_leases ORDER BY origin_hash",
    );
    // The very expired released row is gone; the recent release and the held row remain.
    expect(rows.rows.map((row) => row.origin_hash).sort()).toEqual(
      ["b".repeat(64), claim.origin.originHash].sort(),
    );
  });
});
