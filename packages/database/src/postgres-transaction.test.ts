import { beforeEach, describe, expect, it, vi } from "vitest";
import { Pool } from "pg";
import { publicScanError } from "@site-compliance/shared";
import { inTransaction } from "./postgres-pool.js";
import { createPostgresScanRepository } from "./postgres.js";
import { submissionFingerprint } from "./postgres-mapping.js";
import { migrate } from "./migrations.js";
import { job, report, time } from "./testing/fixtures.js";
import { createPostgresTestSandbox } from "./testing/postgres-sandbox.js";

const driver = vi.hoisted(() => ({
  query: vi.fn<(sql: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>>(),
  connect: vi.fn(),
  release: vi.fn(),
  end: vi.fn(),
}));
vi.mock("pg", () => ({
  Pool: class {
    options = {};
    connect = driver.connect;
    query = driver.query;
    end = driver.end;
    on() {}
  },
}));

beforeEach(() => {
  vi.resetAllMocks();
  driver.connect.mockResolvedValue({ query: driver.query, release: driver.release });
  driver.query.mockResolvedValue({ rows: [] });
});

describe("integration cleanup ownership, offline", () => {
  const config = {
    TEST_DATABASE_URL: "postgresql://localhost/site_compliance_scanner_test",
    ALLOW_TEST_DATABASE_RESET: "1",
  };
  it("does not issue DDL or cleanup if the actual database is different", async () => {
    const sandbox = createPostgresTestSandbox(config);
    driver.query.mockResolvedValue({ rows: [{ name: "production", schema: null }] });
    await expect(sandbox.initialize()).rejects.toThrow("Test database verification failed");
    await sandbox.close();
    expect(driver.query.mock.calls.every(([sql]) => sql.startsWith("SELECT"))).toBe(true);
    expect(driver.end).toHaveBeenCalledTimes(1);
  });
  it("does not delete a schema if CREATE SCHEMA failed", async () => {
    const sandbox = createPostgresTestSandbox(config);
    driver.query.mockImplementation(async (sql) => {
      if (sql.startsWith("CREATE SCHEMA")) throw new Error("existing schema");
      return { rows: [{ name: "site_compliance_scanner_test", schema: null }] };
    });
    await expect(sandbox.initialize()).rejects.toThrow();
    await sandbox.close();
    expect(driver.query.mock.calls.some(([sql]) => sql.startsWith("DROP"))).toBe(false);
    expect(driver.end).toHaveBeenCalledTimes(1);
  });
  it("only drops its successfully created, verified schema", async () => {
    const sandbox = createPostgresTestSandbox(config);
    expect(sandbox.schema).toMatch(/^scan_test_[a-f0-9]{32}$/);
    driver.query.mockResolvedValue({
      rows: [{ name: "site_compliance_scanner_test", schema: sandbox.schema }],
    });
    await sandbox.initialize();
    await sandbox.close();
    expect(driver.query.mock.calls.filter(([sql]) => sql.startsWith("DROP"))).toEqual([
      [`DROP SCHEMA ${sandbox.schema} CASCADE`],
    ]);
    expect(driver.end).toHaveBeenCalledTimes(1);
  });
  it("refuses cleanup if the active schema changes and still closes its pool", async () => {
    const sandbox = createPostgresTestSandbox(config);
    driver.query.mockResolvedValue({
      rows: [{ name: "site_compliance_scanner_test", schema: sandbox.schema }],
    });
    await sandbox.initialize();
    driver.query.mockResolvedValue({
      rows: [{ name: "site_compliance_scanner_test", schema: "public" }],
    });
    await expect(sandbox.close()).rejects.toThrow("Test database verification failed");
    expect(driver.query.mock.calls.some(([sql]) => sql.startsWith("DROP"))).toBe(false);
    expect(driver.end).toHaveBeenCalledTimes(1);
  });
});

describe("PostgreSQL transaction protocol, offline driver double", () => {
  it("commits on the acquired client and releases it only after completion", async () => {
    const result = await inTransaction(new Pool(), async (client) => {
      await client.query("SELECT 1");
      expect(driver.release).not.toHaveBeenCalled();
      return "saved";
    });
    expect(result).toBe("saved");
    expect(driver.query.mock.calls.map(([sql]) => sql)).toEqual([
      "BEGIN ISOLATION LEVEL READ COMMITTED",
      "SELECT 1",
      "COMMIT",
    ]);
    expect(driver.connect).toHaveBeenCalledTimes(1);
    expect(driver.release).toHaveBeenCalledExactlyOnceWith(false);
  });
  it.each(["BEGIN ISOLATION LEVEL READ COMMITTED", "SELECT 1", "COMMIT"])(
    "rolls back and sanitizes a failure during %s",
    async (failed) => {
      driver.query.mockImplementation(async (sql) => {
        if (sql === failed) throw new Error("native credential detail");
        return { rows: [] };
      });
      await expect(
        inTransaction(new Pool(), async (client) => {
          await client.query("SELECT 1");
        }),
      ).rejects.toThrow(/^Database operation failed$/);
      expect(driver.query.mock.calls.at(-1)?.[0]).toBe("ROLLBACK");
      expect(driver.release).toHaveBeenCalledExactlyOnceWith(false);
    },
  );
  it("discards the client if rollback fails, without leaking either native error", async () => {
    driver.query.mockImplementation(async (sql) => {
      if (sql === "ROLLBACK") throw new Error("private rollback detail");
      return { rows: [] };
    });
    await expect(
      inTransaction(new Pool(), async () => {
        throw new Error("private operation detail");
      }),
    ).rejects.toThrow(/^Database operation failed$/);
    expect(driver.release).toHaveBeenCalledExactlyOnceWith(true);
  });
  it("does not attempt rollback or release when acquisition fails", async () => {
    driver.connect.mockRejectedValue(new Error("private connection detail"));
    await expect(inTransaction(new Pool(), async () => undefined)).rejects.toThrow(
      /^Database operation failed$/,
    );
    expect(driver.query).not.toHaveBeenCalled();
    expect(driver.release).not.toHaveBeenCalled();
  });
  it("keeps migration locking, DDL and history on one transaction and rolls back a failed batch", async () => {
    driver.query.mockImplementation(async (sql) => {
      if (sql.includes("CREATE FUNCTION enforce_scan_job_transition"))
        throw new Error("DDL failed");
      return { rows: [] };
    });
    await expect(migrate(new Pool())).rejects.toThrow(/^Database operation failed$/);
    const sql = driver.query.mock.calls.map(([text]) => text);
    expect(sql.slice(0, 2)).toEqual([
      "BEGIN ISOLATION LEVEL READ COMMITTED",
      "SELECT pg_advisory_xact_lock(1935892846, 1)",
    ]);
    expect(sql.filter((text) => text.startsWith("INSERT INTO schema_migrations"))).toHaveLength(1);
    expect(sql.at(-1)).toBe("ROLLBACK");
    expect(sql).not.toContain("COMMIT");
    expect(driver.connect).toHaveBeenCalledTimes(1);
    expect(driver.release).toHaveBeenCalledExactlyOnceWith(false);
  });
});

describe("PostgreSQL mutation timestamp boundary", () => {
  it.each(["phase", "complete", "fail"] as const)(
    "rejects a non-ISO timestamp for %s before sending an UPDATE",
    async (operation) => {
      const running = {
        ...job(),
        status: "running" as const,
        phase: "finalizing" as const,
        attempt: 1,
        startedAt: time,
      };
      const row = {
        id: running.id,
        request: running.request,
        request_fingerprint: submissionFingerprint(running),
        catalog_version: running.catalogVersion,
        status: running.status,
        phase: running.phase,
        attempt: 1,
        created_at: new Date(time),
        updated_at: new Date(time),
        started_at: new Date(time),
        ownership_token: "owner",
        lease_expires_at: new Date("2031-01-01T00:00:00Z"),
      };
      driver.query.mockImplementation(async (sql, values) => {
        if (sql.startsWith("SELECT *")) return { rows: [row] };
        if (sql.startsWith("SELECT ownership_token")) return { rows: [{ valid: true }] };
        if (sql.startsWith("UPDATE") && values)
          return {
            rows: [
              {
                ...row,
                status: values[2],
                phase: values[3],
                updated_at: values[4],
                finished_at: values[5],
                report: typeof values[6] === "string" ? JSON.parse(values[6]) : null,
                public_error: typeof values[7] === "string" ? JSON.parse(values[7]) : null,
                ownership_token: operation === "phase" ? "owner" : null,
                lease_expires_at: operation === "phase" ? row.lease_expires_at : null,
              },
            ],
          };
        return { rows: [] };
      });
      const repository = createPostgresScanRepository(new Pool());
      const invalid = "2030-01-01"; // Date accepts this, z.iso.datetime() does not.
      const action =
        operation === "phase"
          ? repository.updatePhase("one", "owner", "finalizing", invalid)
          : operation === "complete"
            ? repository.completeJob("one", "owner", "0".repeat(64), report(running), invalid)
            : repository.failJob(
                "one",
                "owner",
                "0".repeat(64),
                publicScanError("timeout", "finalizing"),
                invalid,
              );
      await expect(action).rejects.toThrow();
      expect(driver.query.mock.calls.some(([sql]) => sql.startsWith("UPDATE"))).toBe(false);
      expect(driver.query.mock.calls.at(-1)?.[0]).toBe("ROLLBACK");
    },
  );
});
