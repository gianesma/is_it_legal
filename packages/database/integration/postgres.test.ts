import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { inTransaction } from "../src/postgres-pool.js";
import { createPostgresScanRepository } from "../src/postgres.js";
import { migrate, loadMigrations } from "../src/migrations.js";
import { job, time } from "../src/testing/fixtures.js";
import { repositoryContract } from "../src/testing/repository-contract.js";
import { createPostgresTestSandbox } from "../src/testing/postgres-sandbox.js";

// Fail closed before creating a pool. No fallback to DATABASE_URL or implicit pg environment.
const sandbox = createPostgresTestSandbox(process.env);
const admin = sandbox.pool;
const verifyTestDatabase = sandbox.verify;
const clearSchema = sandbox.clear;
beforeAll(async () => {
  await sandbox.initialize();
  await migrate(admin);
});
beforeEach(async () => {
  await verifyTestDatabase();
  await admin.query("TRUNCATE scan_jobs");
});
afterAll(async () => {
  await sandbox.close();
  expect(admin.totalCount).toBe(0);
});

repositoryContract("PostgreSQL shared lifecycle contract", async () => {
  const pool = sandbox.createPool();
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
  it("migrates an empty isolated schema, repeats safely and serializes competing runners", async () => {
    await clearSchema();
    const second = sandbox.createPool();
    try {
      const outcomes = await Promise.allSettled([migrate(admin), migrate(second)]);
      expect(outcomes.map((result) => result.status)).toEqual(["fulfilled", "fulfilled"]);
    } finally {
      await second.end();
    }
    const before = await admin.query("SELECT * FROM schema_migrations ORDER BY name");
    await migrate(admin);
    expect((await admin.query("SELECT * FROM schema_migrations ORDER BY name")).rows).toEqual(
      before.rows,
    );
    expect(before.rows).toHaveLength(3);
  });
  it("rolls back all DDL and migration history when the second migration fails", async () => {
    await clearSchema();
    // A collision in 002, created by this test, forces a real SQL error after 001 ran.
    await admin.query(`CREATE FUNCTION enforce_scan_job_transition() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RETURN NEW; END; $$`);
    try {
      await expect(migrate(admin)).rejects.toThrow(/^Database operation failed$/);
      const tables = await admin.query(
        "SELECT to_regclass('scan_jobs') AS jobs, to_regclass('schema_migrations') AS migrations",
      );
      expect(tables.rows).toEqual([{ jobs: null, migrations: null }]);
    } finally {
      await clearSchema();
      await migrate(admin);
    }
  });
  it("preserves jobs and migration history in an independent pre-existing schema", async () => {
    const neighbor = createPostgresTestSandbox(process.env);
    try {
      await neighbor.initialize();
      await migrate(neighbor.pool);
      const repository = createPostgresScanRepository(neighbor.pool);
      await repository.createJob(job("preserve-me"));
      const history = await neighbor.pool.query("SELECT * FROM schema_migrations ORDER BY name");
      await clearSchema();
      await migrate(admin);
      expect(await repository.findJob("preserve-me")).toEqual(job("preserve-me"));
      expect(
        (await neighbor.pool.query("SELECT * FROM schema_migrations ORDER BY name")).rows,
      ).toEqual(history.rows);
    } finally {
      await neighbor.close();
    }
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
    await inTransaction(admin, async (locker) => {
      const first = await locker.query("SELECT pg_backend_pid() AS pid");
      const second = await admin.query("SELECT pg_backend_pid() AS pid");
      expect(first.rows[0]?.pid).not.toBe(second.rows[0]?.pid);
      await locker.query("SELECT id FROM scan_jobs WHERE id = $1 FOR UPDATE", ["a"]);
      expect((await repository.claimNext(time, "other-connection"))?.job.id).toBe("b");
    });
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
    const pool = sandbox.createPool();
    try {
      await createPostgresScanRepository(pool).createJob(job());
    } finally {
      await pool.end();
    }
    expect(pool.totalCount).toBe(0);
    const reopened = sandbox.createPool();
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
    "attempt = -1",
    "status = 'unknown'",
    "phase = 'unknown'",
    "status = 'queued'",
    "client_scope_hash = 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff'",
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
  it.each(["status", "phase", "attempt"] as const)(
    "rejects SQL NULL in required column %s",
    async (column) => {
      const repository = createPostgresScanRepository(admin);
      await repository.createJob(job());
      await repository.claimNext(time, "owner");
      // Column is a closed source-controlled allowlist, not external input.
      await expect(
        admin.query(`UPDATE scan_jobs SET ${column} = NULL WHERE id = $1`, ["one"]),
      ).rejects.toMatchObject({ code: "23502" });
    },
  );
});
