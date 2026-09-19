import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { parseTestDatabaseEnv } from "@site-compliance/shared";
import { createPostgresPool, inTransaction } from "../src/postgres-pool.js";
import { createPostgresScanRepository } from "../src/postgres.js";
import { migrate, loadMigrations } from "../src/migrations.js";
import { job, time } from "../src/testing/fixtures.js";
import { repositoryContract } from "../src/testing/repository-contract.js";

// Fail closed before creating a pool. No fallback to DATABASE_URL or implicit pg environment.
const config = parseTestDatabaseEnv(process.env);
const admin = createPostgresPool(config);
async function verifyTestDatabase() {
  const result = await admin.query<{ name: string }>("SELECT current_database() AS name");
  if (result.rows[0]?.name !== "site_compliance_scanner_test")
    throw new Error("Test database verification failed");
}
async function clearSchema() {
  await verifyTestDatabase();
  await admin.query("DROP TABLE IF EXISTS scan_jobs");
  await admin.query("DROP FUNCTION IF EXISTS enforce_scan_job_transition()");
  await admin.query("DROP TABLE IF EXISTS schema_migrations");
}
beforeAll(async () => {
  await clearSchema();
  await migrate(admin);
});
beforeEach(async () => {
  await verifyTestDatabase();
  await admin.query("TRUNCATE scan_jobs");
});
afterAll(async () => {
  try {
    await clearSchema();
  } finally {
    await admin.end();
  }
  expect(admin.totalCount).toBe(0);
});

repositoryContract("PostgreSQL shared lifecycle contract", async () => {
  const pool = createPostgresPool(config);
  return {
    repository: createPostgresScanRepository(pool),
    async expire() {
      await verifyTestDatabase();
      await admin.query(
        "UPDATE scan_jobs SET lease_expires_at = clock_timestamp() - interval '1 second' WHERE status = 'running'",
      );
    },
    async close() {
      await pool.end();
      expect(pool.totalCount).toBe(0);
    },
  };
});

describe("PostgreSQL storage and SQL integrity", () => {
  it("migrates an empty database, repeats safely and serializes competing runners", async () => {
    await clearSchema();
    const second = createPostgresPool(config);
    try {
      await Promise.all([migrate(admin), migrate(second)]);
    } finally {
      await second.end();
    }
    const before = await admin.query("SELECT * FROM schema_migrations ORDER BY name");
    await migrate(admin);
    expect((await admin.query("SELECT * FROM schema_migrations ORDER BY name")).rows).toEqual(
      before.rows,
    );
    expect(before.rows).toHaveLength(2);
  });
  it("refuses modified checksums without changing history", async () => {
    const first = (await loadMigrations())[0];
    if (!first) throw new Error("Missing migration");
    await admin.query("UPDATE schema_migrations SET checksum = $1 WHERE name = $2", [
      "0".repeat(64),
      first.name,
    ]);
    try {
      await expect(migrate(admin)).rejects.toThrow("Migration history mismatch");
    } finally {
      await admin.query("UPDATE schema_migrations SET checksum = $1 WHERE name = $2", [
        first.checksum,
        first.name,
      ]);
    }
  });
  it("skips a row held by another connection and acquires the next oldest", async () => {
    const repository = createPostgresScanRepository(admin);
    await repository.createJob(job("a"));
    await repository.createJob(job("b"));
    const locker = await admin.connect();
    try {
      await locker.query("BEGIN");
      await locker.query("SELECT id FROM scan_jobs WHERE id = $1 FOR UPDATE", ["a"]);
      expect((await repository.claimNext(time, "other-connection"))?.job.id).toBe("b");
    } finally {
      await locker.query("ROLLBACK");
      locker.release();
    }
    expect((await repository.claimNext(time, "unlocked"))?.job.id).toBe("a");
  });
  it("renews from database time and never shortens an existing lease", async () => {
    const repository = createPostgresScanRepository(admin, { leaseMs: 1000 });
    await repository.createJob(job());
    await repository.claimNext(time, "owner");
    await admin.query(
      "UPDATE scan_jobs SET lease_expires_at = clock_timestamp() + interval '1 hour' WHERE id = $1",
      ["one"],
    );
    const before = await admin.query("SELECT lease_expires_at FROM scan_jobs WHERE id = $1", [
      "one",
    ]);
    expect(await repository.renewLease("one", "owner")).toMatchObject({ status: "updated" });
    expect(
      (await admin.query("SELECT lease_expires_at FROM scan_jobs WHERE id = $1", ["one"])).rows,
    ).toEqual(before.rows);
  });
  it("persists through closing and reopening a pool", async () => {
    const pool = createPostgresPool(config);
    try {
      await createPostgresScanRepository(pool).createJob(job());
    } finally {
      await pool.end();
    }
    expect(pool.totalCount).toBe(0);
    const reopened = createPostgresPool(config);
    try {
      expect(await createPostgresScanRepository(reopened).findJob("one")).toEqual(job());
    } finally {
      await reopened.end();
    }
  });
  it("rolls back transactional failures and returns only a safe error", async () => {
    const repository = createPostgresScanRepository(admin);
    await repository.createJob(job());
    await expect(
      inTransaction(admin, async (client) => {
        await client.query("DELETE FROM scan_jobs WHERE id = $1", ["one"]);
        await client.query("SELECT deliberately_missing_private_function()");
      }),
    ).rejects.toThrow(/^Database operation failed$/);
    expect(await repository.findJob("one")).toEqual(job());
    expect(admin.waitingCount).toBe(0);
    expect(admin.idleCount).toBe(admin.totalCount);
  });
  it.each([
    "status = 'completed', phase = 'completed', finished_at = updated_at, ownership_token = NULL, lease_expires_at = NULL",
    "status = 'partial', phase = 'completed', finished_at = updated_at, ownership_token = NULL, lease_expires_at = NULL",
    "status = 'failed', finished_at = updated_at, ownership_token = NULL, lease_expires_at = NULL",
    "ownership_token = NULL",
    "lease_expires_at = NULL",
    "report = '{}'::jsonb, public_error = '{}'::jsonb",
    "phase = 'waiting'",
    "attempt = 0",
    "status = 'queued'",
  ])("rejects invalid direct SQL state: %s", async (assignment) => {
    const repository = createPostgresScanRepository(admin);
    await repository.createJob(job());
    await repository.claimNext(time, "owner");
    // assignment is a closed, source-controlled fixture list, never external input.
    await expect(
      admin.query(`UPDATE scan_jobs SET ${assignment} WHERE id = $1`, ["one"]),
    ).rejects.toMatchObject({ code: "23514" });
    expect((await repository.findJob("one"))?.status).toBe("running");
  });
  it("rejects residual ownership in queued and terminal rows", async () => {
    const repository = createPostgresScanRepository(admin);
    await repository.createJob(job());
    await expect(
      admin.query(
        "UPDATE scan_jobs SET ownership_token = $1, lease_expires_at = clock_timestamp() WHERE id = $2",
        ["residual", "one"],
      ),
    ).rejects.toMatchObject({ code: "23514" });
    await repository.claimNext(time, "owner");
    await expect(
      admin.query(
        `UPDATE scan_jobs SET status = 'failed', finished_at = updated_at,
      public_error = '{"code":"timeout","message":"safe","retryable":true,"phase":"validating_target"}'::jsonb WHERE id = $1`,
        ["one"],
      ),
    ).rejects.toMatchObject({ code: "23514" });
  });
});
