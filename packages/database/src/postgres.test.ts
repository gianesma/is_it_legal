import { describe, expect, it } from "vitest";
import {
  MIGRATION_EXPECTATIONS,
  parsePostgresEnv,
  parseTestDatabaseEnv,
} from "@site-compliance/shared";
import { decodeJobRow, submissionFingerprint } from "./postgres-mapping.js";
import { prepareMigrations, loadMigrations } from "./migrations.js";
import { createPostgresPool } from "./postgres-pool.js";
import { job, report, time } from "./testing/fixtures.js";

function row() {
  const input = job();
  return {
    id: input.id,
    request: input.request,
    request_fingerprint: submissionFingerprint(input),
    catalog_version: input.catalogVersion,
    status: "queued",
    phase: "waiting",
    attempt: 0,
    created_at: new Date(time),
    updated_at: new Date(time),
    ownership_token: null,
    lease_expires_at: null,
  };
}
describe("PostgreSQL boundary offline", () => {
  it.each(["1.0.0", "1.1.0"] as const)(
    "reads and isolates a valid managed report with historical schema %s",
    (schemaVersion) => {
      const input = {
        ...job(),
        catalogVersion: schemaVersion,
        status: "running" as const,
        phase: "finalizing" as const,
        attempt: 1,
        startedAt: time,
      };
      const source = { ...report(input, "completed"), schemaVersion };
      const saved = {
        ...row(),
        catalog_version: schemaVersion,
        request_fingerprint: submissionFingerprint(input),
        request: Object.fromEntries(Object.entries(input.request).reverse()),
        status: "completed",
        phase: "completed",
        attempt: 1,
        started_at: new Date(time),
        finished_at: new Date(time),
        report: Object.fromEntries(Object.entries(source).reverse()),
      };
      const decoded = decodeJobRow(saved);
      expect(decoded.report).toEqual(source);
      decoded.report?.limitations.push("changed returned copy");
      expect(source.limitations).toEqual(["Synthetic repository fixture, no collection"]);
    },
  );
  it("maps dates and canonical JSON through the existing schemas without exposing ownership", () => {
    expect(decodeJobRow(row())).toEqual(job());
    const running = decodeJobRow({
      ...row(),
      status: "running",
      phase: "validating_target",
      attempt: 1,
      started_at: new Date(time),
      ownership_token: "secret-token",
      lease_expires_at: new Date(time),
    });
    expect(running.status).toBe("running");
    expect(JSON.stringify(running)).not.toContain("secret-token");
    expect(running).not.toHaveProperty("leaseExpiresAt");
  });
  it.each([
    { request: { url: "http://localhost" } },
    { report: { raw: "private" } },
    { public_error: { code: "internal_error", message: "secret" } },
    { request_fingerprint: "0".repeat(64) },
    { created_at: "bad-date" },
    { status: "running", attempt: 1, phase: "validating_target", started_at: new Date(time) },
    { ownership_token: "residual" },
  ])("rejects invalid persisted data with a fixed safe error", (change) => {
    expect(() => decodeJobRow({ ...row(), ...change })).toThrow(/^Database operation failed$/);
  });
  it("fingerprints canonical requests including catalog, excluding IDs and keys", () => {
    expect(submissionFingerprint(job("a", "x"))).toBe(submissionFingerprint(job("b", "y")));
    expect(submissionFingerprint({ ...job(), catalogVersion: "1.0.0" })).not.toBe(
      submissionFingerprint(job()),
    );
  });
  it("requires explicit valid configuration and a dedicated test database opt-in", () => {
    for (const DATABASE_URL of [
      undefined,
      "",
      "postgresql://host/",
      "https://user:secret@host/db",
      "postgresql://host/db?host=elsewhere",
    ])
      expect(() => parsePostgresEnv({ DATABASE_URL })).toThrow("DATABASE_URL");
    for (const SCAN_LEASE_MS of [0, -1, 999, 3600001, "bad"])
      expect(() =>
        parsePostgresEnv({ DATABASE_URL: "postgresql://localhost/dev", SCAN_LEASE_MS }),
      ).toThrow("SCAN_LEASE_MS");
    expect(() =>
      parseTestDatabaseEnv({
        TEST_DATABASE_URL: "postgresql://localhost/site_compliance_scanner_test",
      }),
    ).toThrow();
    expect(() =>
      parseTestDatabaseEnv({
        TEST_DATABASE_URL: "postgresql://localhost/production",
        ALLOW_TEST_DATABASE_RESET: "1",
      }),
    ).toThrow();
    expect(
      parseTestDatabaseEnv({
        TEST_DATABASE_URL: "postgresql://localhost/site_compliance_scanner_test",
        ALLOW_TEST_DATABASE_RESET: "1",
      }).DATABASE_URL,
    ).toContain("scanner_test");
  });
  it("orders migrations deterministically and hashes exact UTF-8 bytes", async () => {
    const result = prepareMigrations([
      { name: "002_next.sql", sql: "SELECT 2;" },
      { name: "001_first.sql", sql: "abc" },
    ]);
    expect(result.map((item) => item.name)).toEqual(["001_first.sql", "002_next.sql"]);
    expect(result[0]?.checksum).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(prepareMigrations([{ name: "001_first.sql", sql: "abc\n" }])[0]?.checksum).not.toBe(
      result[0]?.checksum,
    );
    expect(() => prepareMigrations([{ name: "../001_bad.sql", sql: "SELECT 1" }])).toThrow();
    expect(() =>
      prepareMigrations([
        { name: "001_a.sql", sql: "x" },
        { name: "001_b.sql", sql: "y" },
      ]),
    ).toThrow();
    expect((await loadMigrations()).map((item) => item.name)).toEqual([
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
  });
  it("keeps the shared readiness snapshot byte-identical to the packaged migrations", async () => {
    const packaged = (await loadMigrations()).map(({ name, checksum }) => ({ name, checksum }));
    expect(packaged).toEqual([...MIGRATION_EXPECTATIONS]);
  });
  it("creates a bounded lazy pool and closes without making a database connection", async () => {
    const pool = createPostgresPool({ DATABASE_URL: "postgresql://localhost/offline" });
    expect(pool.options.max).toBe(4);
    expect(pool.options.connectionTimeoutMillis).toBe(5000);
    expect(pool.totalCount).toBe(0);
    await pool.end();
    expect(pool.totalCount).toBe(0);
  });
});
