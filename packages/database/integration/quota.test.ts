import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migrate } from "../src/migrations.js";
import { createPostgresScanRepository } from "../src/postgres.js";
import { quotaContract, QUOTA_BASE_LIMITS } from "../src/testing/quota-contract.js";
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
  // Every table referencing scan_jobs is truncated with it: RESTRICT keys refuse a partial set.
  await admin.query(
    "TRUNCATE scan_jobs, report_entitlements, checkout_intents, paddle_webhook_events",
  );
  await admin.query("TRUNCATE scan_quota_counters");
});
afterAll(async () => {
  await sandbox.close();
  expect(admin.totalCount).toBe(0);
});

quotaContract("PostgreSQL creation quotas", async () => ({
  build(overrides) {
    return createPostgresScanRepository(admin, {
      quotas: { enabled: true, limits: { ...QUOTA_BASE_LIMITS, ...overrides } },
    });
  },
  close: async () => {},
}));

describe("PostgreSQL quota persistence and atomicity", () => {
  it("persists only SHA-256 keys, never a URL, cookie or IP address", async () => {
    const repository = createPostgresScanRepository(admin, {
      quotas: { enabled: true, limits: QUOTA_BASE_LIMITS },
    });
    const scope = "a".repeat(64);
    await repository.createJob(job("hash-1", undefined, scope));
    const rows = await admin.query("SELECT scope, key FROM scan_quota_counters ORDER BY scope");
    expect(rows.rows).toHaveLength(2);
    for (const row of rows.rows)
      expect(row).toMatchObject({ key: expect.stringMatching(/^[0-9a-f]{64}$/) });
    const client = rows.rows.find((row) => row.scope === "client");
    const origin = rows.rows.find((row) => row.scope === "origin");
    expect(client?.key).toBe(scope);
    expect(origin?.key).not.toContain("example.com");
    expect(JSON.stringify(rows.rows)).not.toContain("https://example.com");
    // No IP column or value exists anywhere in the quota structure. The system catalog is not
    // filtered by search_path, so the sandbox schema is named explicitly: a migrated public
    // schema can hold a different table with the same name, and it is not the one under test.
    const columns = await admin.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'scan_quota_counters'",
    );
    expect(columns.rows.map((row) => row.column_name).sort()).toEqual([
      "count",
      "key",
      "scope",
      "window_start",
    ]);
  });
  it("rolls back the job when a counter increment fails, leaving nothing behind", async () => {
    const repository = createPostgresScanRepository(admin, {
      quotas: { enabled: true, limits: QUOTA_BASE_LIMITS },
    });
    // A real SQL error after the insert: the whole transaction must roll back together.
    await admin.query(`CREATE FUNCTION reject_quota_counters() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'counter rejected'; END; $$`);
    await admin.query(
      "CREATE TRIGGER reject_quota_counters BEFORE INSERT ON scan_quota_counters FOR EACH ROW EXECUTE FUNCTION reject_quota_counters()",
    );
    try {
      await expect(
        repository.createJob(job("rollback", undefined, "a".repeat(64))),
      ).rejects.toThrow(/^Database operation failed$/);
      expect(await repository.findJob("rollback")).toBeNull();
      expect(
        (await admin.query("SELECT count(*)::int AS n FROM scan_quota_counters")).rows[0]?.n,
      ).toBe(0);
    } finally {
      await admin.query("DROP TRIGGER reject_quota_counters ON scan_quota_counters");
      await admin.query("DROP FUNCTION reject_quota_counters()");
    }
  });
  it("cleans only expired windows of the touched keys", async () => {
    const repository = createPostgresScanRepository(admin, {
      quotas: { enabled: true, limits: QUOTA_BASE_LIMITS },
    });
    const now = Math.floor(Date.now() / 1000);
    const stale = now - 10_000;
    const touched = "a".repeat(64);
    const untouched = "b".repeat(64);
    await admin.query(
      "INSERT INTO scan_quota_counters (scope, window_start, key, count) VALUES ('client', $1, $2, 7), ('client', $1, $3, 7), ('origin', $1, $4, 7)",
      [stale, touched, untouched, "f".repeat(64)],
    );
    await repository.createJob(job("cleanup", undefined, touched));
    const remaining = await admin.query("SELECT key, count FROM scan_quota_counters ORDER BY key");
    // The touched client key keeps only the current window; the untouched one is preserved.
    expect(remaining.rows.filter((row) => row.key === touched)).toHaveLength(1);
    expect(remaining.rows.filter((row) => row.key === untouched)).toHaveLength(1);
    expect(remaining.rows.some((row) => row.key === "f".repeat(64))).toBe(true);
  });
  it("serializes concurrent creations across processes with real shared state", async () => {
    const secondPool = sandbox.createPool();
    try {
      const first = createPostgresScanRepository(admin, {
        quotas: {
          enabled: true,
          limits: {
            ...QUOTA_BASE_LIMITS,
            originPerWindow: 3,
            clientPerWindow: 100,
            globalActiveLimit: 100,
          },
        },
      });
      const second = createPostgresScanRepository(secondPool, {
        quotas: {
          enabled: true,
          limits: {
            ...QUOTA_BASE_LIMITS,
            originPerWindow: 3,
            clientPerWindow: 100,
            globalActiveLimit: 100,
          },
        },
      });
      const submissions = Array.from({ length: 8 }, (_, index) =>
        (index % 2 ? second : first).createJob(
          job(`shared-${index}`, undefined, (index % 2 ? "b" : "a").repeat(64)),
        ),
      );
      const results = await Promise.all(submissions);
      expect(results.filter((item) => item.status === "created")).toHaveLength(3);
      expect(results.filter((item) => item.status === "rate_limited")).toHaveLength(5);
      expect((await admin.query("SELECT count(*)::int AS n FROM scan_jobs")).rows[0]?.n).toBe(3);
    } finally {
      await secondPool.end();
      expect(secondPool.totalCount).toBe(0);
    }
  });
});
