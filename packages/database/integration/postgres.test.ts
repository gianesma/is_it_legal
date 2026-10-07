import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Pool } from "pg";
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
  // One statement: scan_jobs and account_identities reference accounts, report_entitlements and
  // checkout_intents reference both scan_jobs and accounts, and the authentication tables reference
  // auth_users, so every referencing table is truncated together rather than with CASCADE. The
  // webhook inbox references nothing but is cleaned with the rest so each test starts from no
  // recorded event.
  await admin.query(
    "TRUNCATE scan_jobs, report_entitlements, checkout_intents, paddle_webhook_events, scan_origin_leases, account_identities, accounts, auth_sessions, auth_accounts, auth_verifications, auth_users",
  );
});
afterAll(async () => {
  await sandbox.close();
  expect(admin.totalCount).toBe(0);
});

repositoryContract("PostgreSQL shared lifecycle contract", async () => {
  const pool = sandbox.createPool();
  return {
    repository: createPostgresScanRepository(pool, {
      leaseMs: 5000,
      originLease: { leaseMs: 1000, cooldownMs: 500 },
    }),
    async expire() {
      await verifyTestDatabase();
      await admin.query(
        "UPDATE scan_jobs SET lease_expires_at = clock_timestamp() - interval '6 second' WHERE status = 'running'",
      );
      await admin.query(
        "UPDATE scan_origin_leases SET expires_at = clock_timestamp() - interval '6 second' WHERE owner_token IS NOT NULL",
      );
    },
    async advance(ms) {
      await admin.query(
        `UPDATE scan_origin_leases SET
         acquired_at = acquired_at - $1 * interval '1 millisecond',
         expires_at = expires_at - $1 * interval '1 millisecond',
         released_at = released_at - $1 * interval '1 millisecond',
         next_allowed_at = next_allowed_at - $1 * interval '1 millisecond'`,
        [ms],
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
    expect(before.rows).toHaveLength(13);
  });
  it("applies 006 incrementally on a schema at 005, preserving historical rows and history", async () => {
    await clearSchema();
    const all = await loadMigrations();
    expect(all.map((migration) => migration.name)).toEqual([
      "001_scan_jobs.sql",
      "002_monotone_transitions.sql",
      "003_client_scope.sql",
      "004_consent_catalog.sql",
      "005_business_catalog.sql",
      "006_contact_form_catalog.sql",
      "007_scan_quota_counters.sql",
      "008_retention_indexes.sql",
      "009_origin_leases.sql",
      "010_accounts.sql",
      "011_authentication.sql",
      "012_report_entitlements.sql",
      "013_checkout_intents_and_webhook_inbox.sql",
    ]);
    // A schema migrated with the historical runner at 005 keeps a persisted 1.3.0 job.
    await inTransaction(admin, async (client) => {
      for (const migration of all.slice(0, 5)) {
        await client.query(migration.sql);
        await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [
          migration.name,
          migration.checksum,
        ]);
      }
    });
    const repository = createPostgresScanRepository(admin);
    await repository.createJob({ ...job("historical-1-3-0"), catalogVersion: "1.3.0" });
    await migrate(admin);
    expect((await admin.query("SELECT name FROM schema_migrations ORDER BY name")).rows).toEqual(
      all.map((migration) => ({ name: migration.name })),
    );
    // The historical row keeps its persisted version and the CHECK now admits 1.4.0.
    expect(await repository.findJob("historical-1-3-0")).toMatchObject({
      id: "historical-1-3-0",
      catalogVersion: "1.3.0",
    });
    const modern = await repository.createJob({ ...job("modern-1-4-0"), catalogVersion: "1.4.0" });
    if (modern.status !== "created" && modern.status !== "existing")
      throw new Error("Unexpected repository result");
    expect(modern.job.catalogVersion).toBe("1.4.0");
    // Idempotence: migrating again changes nothing.
    const before = await admin.query("SELECT * FROM schema_migrations ORDER BY name");
    await migrate(admin);
    expect((await admin.query("SELECT * FROM schema_migrations ORDER BY name")).rows).toEqual(
      before.rows,
    );
  });
  it("applies 010 and 011 incrementally on a schema at 009, preserving historical rows and history", async () => {
    await clearSchema();
    const all = await loadMigrations();
    expect(all.map((migration) => migration.name)).toEqual([
      "001_scan_jobs.sql",
      "002_monotone_transitions.sql",
      "003_client_scope.sql",
      "004_consent_catalog.sql",
      "005_business_catalog.sql",
      "006_contact_form_catalog.sql",
      "007_scan_quota_counters.sql",
      "008_retention_indexes.sql",
      "009_origin_leases.sql",
      "010_accounts.sql",
      "011_authentication.sql",
      "012_report_entitlements.sql",
      "013_checkout_intents_and_webhook_inbox.sql",
    ]);
    // A schema migrated with the historical runner at 009 keeps one job per published catalog.
    await inTransaction(admin, async (client) => {
      for (const migration of all.slice(0, 9)) {
        await client.query(migration.sql);
        await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [
          migration.name,
          migration.checksum,
        ]);
      }
    });
    const repository = createPostgresScanRepository(admin);
    // One published catalog per historical row; the ID stays dot-free to remain a valid opaque ID.
    const historical = (["1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0"] as const).map(
      (catalogVersion, index) => ({
        catalogVersion,
        id: `historical-${index}`,
        scope: `${index}`.repeat(64),
      }),
    );
    for (const row of historical)
      await repository.createJob({
        ...job(row.id, undefined, row.scope),
        catalogVersion: row.catalogVersion,
      });
    const before = await Promise.all(historical.map((row) => repository.findJob(row.id)));
    await migrate(admin);
    expect((await admin.query("SELECT name FROM schema_migrations ORDER BY name")).rows).toEqual(
      all.map((migration) => ({ name: migration.name })),
    );
    // Every historical row survives the ownership column untouched and still unscoped.
    expect(await Promise.all(historical.map((row) => repository.findJob(row.id)))).toEqual(before);
    const newest = historical.at(-1);
    if (!newest) throw new Error("Missing historical fixture");
    const account = await repository.createOrResolveAccount(
      { provider: "oidc", subject: "historical-subject" },
      "account-historical",
      time,
    );
    if (account.status !== "created") throw new Error("Unexpected repository result");
    expect(
      await repository.claimAnonymousScan({
        scanId: newest.id,
        clientScopeHash: newest.scope,
        accountId: "account-historical",
      }),
    ).toEqual({ status: "claimed" });
    expect((await repository.findJob(newest.id))?.accountId).toBe("account-historical");
    // Idempotence: migrating again changes nothing.
    const history = await admin.query("SELECT * FROM schema_migrations ORDER BY name");
    await migrate(admin);
    expect((await admin.query("SELECT * FROM schema_migrations ORDER BY name")).rows).toEqual(
      history.rows,
    );
  });
  it("applies 011 on a schema at 010 without touching scans, accounts or jobs", async () => {
    await clearSchema();
    const all = await loadMigrations();
    // The historical state: everything up to the account tables, applied by the historical runner.
    await inTransaction(admin, async (client) => {
      for (const migration of all.slice(0, 10)) {
        await client.query(migration.sql);
        await client.query("INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)", [
          migration.name,
          migration.checksum,
        ]);
      }
    });
    const repository = createPostgresScanRepository(admin);
    const created = await repository.createJob(job("kept-across-011"));
    if (created.status !== "created") throw new Error("Unexpected repository result");
    const account = await repository.createOrResolveAccount(
      { provider: "oidc", subject: "kept-subject" },
      "account-kept",
      time,
    );
    if (account.status !== "created") throw new Error("Unexpected repository result");
    expect((await admin.query("SELECT to_regclass('auth_users') AS present")).rows).toEqual([
      { present: null },
    ]);

    await migrate(admin);
    expect((await admin.query("SELECT name FROM schema_migrations ORDER BY name")).rows).toEqual(
      all.map((migration) => ({ name: migration.name })),
    );
    // Only additions: the scan and the internal account are exactly what they were.
    expect(await repository.findJob("kept-across-011")).toEqual(created.job);
    expect(await repository.findAccountId({ provider: "oidc", subject: "kept-subject" })).toEqual({
      status: "found",
      accountId: "account-kept",
    });
    // Nothing in the authentication namespace reaches a scan or an account: its only foreign keys
    // point at auth_users, and its only cascade stays inside the namespace.
    const foreignKeys = await admin.query(
      `SELECT c.conrelid::regclass::text AS "table",
              c.confrelid::regclass::text AS target,
              c.confdeltype AS "onDelete"
         FROM pg_constraint c
        WHERE c.contype = 'f'
          AND c.connamespace = current_schema()::regnamespace
          AND c.conrelid::regclass::text LIKE 'auth%'
        ORDER BY 1, 2`,
    );
    expect(foreignKeys.rows).toEqual([
      { table: "auth_accounts", target: "auth_users", onDelete: "c" },
      { table: "auth_sessions", target: "auth_users", onDelete: "c" },
    ]);
    // The invariant single use needs: at most one live verification row per identifier.
    const unique = await admin.query(
      `SELECT indexdef FROM pg_indexes
        WHERE schemaname = current_schema() AND indexname = 'auth_verifications_identifier_idx'`,
    );
    expect(unique.rows[0]?.indexdef).toContain("UNIQUE");
    // Idempotence: the runner applies nothing twice and the history does not move.
    const history = await admin.query("SELECT * FROM schema_migrations ORDER BY name");
    await migrate(admin);
    expect((await admin.query("SELECT * FROM schema_migrations ORDER BY name")).rows).toEqual(
      history.rows,
    );
  });
  it("cascades only inside the authentication namespace and keeps the scan", async () => {
    const repository = createPostgresScanRepository(admin);
    const scope = "a".repeat(64);
    await repository.createJob(job("survives-credential-removal", undefined, scope));
    const account = await repository.createOrResolveAccount(
      { provider: "email-code", subject: "library-user-1" },
      "account-1",
      time,
    );
    if (account.status !== "created") throw new Error("Unexpected repository result");
    expect(
      await repository.claimAnonymousScan({
        scanId: "survives-credential-removal",
        clientScopeHash: scope,
        accountId: "account-1",
      }),
    ).toEqual({ status: "claimed" });
    await admin.query(
      "INSERT INTO auth_users (id, email) VALUES ('auth-user-1', 'person@example.com')",
    );
    await admin.query(
      `INSERT INTO auth_sessions (id, token, "expiresAt", "userId")
       VALUES ('auth-session-1', 'session-token-1', clock_timestamp() + interval '1 day', 'auth-user-1')`,
    );
    await admin.query(
      `INSERT INTO auth_accounts (id, "accountId", "providerId", "userId")
       VALUES ('auth-account-1', 'credential', 'credential', 'auth-user-1')`,
    );
    // A reissued code has to replace the previous one; the unique index makes the race impossible.
    await admin.query(
      `INSERT INTO auth_verifications (id, identifier, value, "expiresAt")
       VALUES ('auth-verification-1', 'sign-in-otp-person@example.com', 'digest:0',
               clock_timestamp() + interval '10 minutes')`,
    );
    await expect(
      admin.query(
        `INSERT INTO auth_verifications (id, identifier, value, "expiresAt")
         VALUES ('auth-verification-2', 'sign-in-otp-person@example.com', 'digest:0',
                 clock_timestamp() + interval '10 minutes')`,
      ),
    ).rejects.toMatchObject({ code: "23505" });

    await admin.query("DELETE FROM auth_users WHERE id = 'auth-user-1'");
    expect((await admin.query("SELECT * FROM auth_sessions")).rows).toEqual([]);
    expect((await admin.query("SELECT * FROM auth_accounts")).rows).toEqual([]);
    // A verification row has no owner: it is dropped by expiry or by consumption, never by this.
    expect((await admin.query("SELECT * FROM auth_verifications")).rows).toHaveLength(1);
    // The scan, its ownership and the internal account outlive the credential that opened them:
    // the linkage is the pair in account_identities, never a foreign key into the auth tables.
    expect(await repository.findJob("survives-credential-removal")).toMatchObject({
      id: "survives-credential-removal",
      accountId: "account-1",
    });
    expect(
      await repository.findAccountId({ provider: "email-code", subject: "library-user-1" }),
    ).toEqual({ status: "found", accountId: "account-1" });
  });
  it("admits 1.4.0 and rejects future catalog versions at the CHECK level", async () => {
    const repository = createPostgresScanRepository(admin);
    await repository.createJob(job("version-1-4-0"));
    expect(await repository.findJob("version-1-4-0")).toMatchObject({
      catalogVersion: "1.4.0",
    });
    await expect(
      admin.query("UPDATE scan_jobs SET catalog_version = '1.5.0' WHERE id = $1", [
        "version-1-4-0",
      ]),
    ).rejects.toMatchObject({ code: "23514" });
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
    await repository.createJob(job("a", undefined, undefined, "https://a.example.com/"));
    await repository.createJob(job("b", undefined, undefined, "https://b.example.com/"));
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
    const claim = await repository.claimNext(time, "owner");
    if (!claim) throw new Error("Missing claim");
    await admin.query(
      "UPDATE scan_jobs SET lease_expires_at = clock_timestamp() + interval '1 hour' WHERE id = $1",
      ["one"],
    );
    const before = await admin.query("SELECT lease_expires_at FROM scan_jobs WHERE id = $1", [
      "one",
    ]);
    expect(await repository.renewLease("one", "owner", claim.origin.originHash)).toMatchObject({
      status: "updated",
    });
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

describe("PostgreSQL ownership concurrency across independent pools", () => {
  const scope = "c".repeat(64);
  /** Runs one body with two real, independent pools and closes both under all outcomes. */
  async function withTwoPools(run: (first: Pool, second: Pool) => Promise<void>): Promise<void> {
    const first = sandbox.createPool();
    const second = sandbox.createPool();
    try {
      await run(first, second);
    } finally {
      await Promise.all([first.end(), second.end()]);
      expect(first.totalCount).toBe(0);
      expect(second.totalCount).toBe(0);
    }
  }
  it("lets exactly one of two accounts win a concurrent claim from two pools", async () => {
    await withTwoPools(async (poolA, poolB) => {
      const a = createPostgresScanRepository(poolA);
      const b = createPostgresScanRepository(poolB);
      await a.createJob(job("contended", undefined, scope));
      for (const [repository, subject, accountId] of [
        [a, "racer-1", "account-racer-1"],
        [b, "racer-2", "account-racer-2"],
      ] as const)
        expect(
          await repository.createOrResolveAccount({ provider: "oidc", subject }, accountId, time),
        ).toEqual({ status: "created", accountId });
      const outcomes = await Promise.all([
        a.claimAnonymousScan({
          scanId: "contended",
          clientScopeHash: scope,
          accountId: "account-racer-1",
        }),
        b.claimAnonymousScan({
          scanId: "contended",
          clientScopeHash: scope,
          accountId: "account-racer-2",
        }),
      ]);
      expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(["claimed", "not_found"]);
      // Exactly the winner owns it, and the loser's replay keeps answering not_found.
      const owner = outcomes[0]?.status === "claimed" ? "account-racer-1" : "account-racer-2";
      const loser = owner === "account-racer-1" ? "account-racer-2" : "account-racer-1";
      expect((await a.findJob("contended"))?.accountId).toBe(owner);
      expect(
        await b.claimAnonymousScan({
          scanId: "contended",
          clientScopeHash: scope,
          accountId: loser,
        }),
      ).toEqual({ status: "not_found" });
      expect((await a.findJob("contended"))?.accountId).toBe(owner);
    });
  });
  it("resolves one identity once and replays a concurrent claim idempotently from two pools", async () => {
    await withTwoPools(async (poolA, poolB) => {
      const a = createPostgresScanRepository(poolA);
      const b = createPostgresScanRepository(poolB);
      await a.createJob(job("replayed", undefined, scope));
      const resolutions = await Promise.all([
        a.createOrResolveAccount({ provider: "oidc", subject: "shared" }, "account-shared", time),
        b.createOrResolveAccount({ provider: "oidc", subject: "shared" }, "account-shared", time),
      ]);
      expect(resolutions.map((resolution) => resolution.status).sort()).toEqual([
        "created",
        "existing",
      ]);
      expect(
        (await admin.query("SELECT count(*)::int AS count FROM account_identities")).rows,
      ).toEqual([{ count: 1 }]);
      const outcomes = await Promise.all([
        a.claimAnonymousScan({
          scanId: "replayed",
          clientScopeHash: scope,
          accountId: "account-shared",
        }),
        b.claimAnonymousScan({
          scanId: "replayed",
          clientScopeHash: scope,
          accountId: "account-shared",
        }),
      ]);
      expect(outcomes).toEqual([{ status: "claimed" }, { status: "claimed" }]);
      expect(await a.findJob("replayed")).toMatchObject({ accountId: "account-shared" });
    });
  });
});
