import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { ENTITLEMENT_PRODUCT_CODE, MIGRATION_EXPECTATIONS } from "@site-compliance/shared";
import { loadMigrations, migrate } from "../src/migrations.js";
import { createPostgresScanRepository } from "../src/postgres.js";
import { createPostgresTestSandbox } from "../src/testing/postgres-sandbox.js";
import { job, time } from "../src/testing/fixtures.js";

// Fail closed before creating a pool. No fallback to DATABASE_URL or implicit pg environment.
const sandbox = createPostgresTestSandbox(process.env);
const admin = sandbox.pool;
const verifyTestDatabase = sandbox.verify;
beforeAll(async () => {
  await sandbox.initialize();
  await migrate(admin); // applies 001-012: migration 012 is verified by this file
});
beforeEach(async () => {
  await verifyTestDatabase();
  // report_entitlements and checkout_intents reference accounts and scan_jobs with ON DELETE
  // RESTRICT, so every referencing table is truncated in one statement instead of one at a time.
  await admin.query(
    "TRUNCATE scan_jobs, report_entitlements, checkout_intents, paddle_webhook_events, account_identities, accounts",
  );
  await admin.query("TRUNCATE scan_origin_leases");
});
afterAll(async () => {
  await sandbox.close();
  expect(admin.totalCount).toBe(0);
});

// Cooldown disabled: this file creates, claims and releases scans of the same origin and never
// exercises the distributed coordination the cooldown belongs to.
const repository = createPostgresScanRepository(admin, { originLease: { cooldownMs: 0 } });
const product = ENTITLEMENT_PRODUCT_CODE;
/** A second valid product key: the catalog is the only owner of the real list of values. */
const otherProduct = "other_product_v1";

/** A digest unique per scan id: ownership requires the anonymous scope that created the scan. */
function scopeOf(id: string): string {
  return createHash("sha256").update(id).digest("hex");
}

/** An internal account. The external pair is derived from the id and never leaves the repository. */
async function account(id: string): Promise<string> {
  const resolved = await repository.createOrResolveAccount(
    { provider: "oidc", subject: `subject-${id}` },
    id,
    time,
  );
  return resolved.accountId;
}

/** A queued scan carrying a client scope and owned by the account: the state a grant requires. */
async function ownedScan(id: string, accountId: string, url?: string): Promise<string> {
  await account(accountId);
  const scope = scopeOf(id);
  const created = await repository.createJob(job(id, undefined, scope, url));
  if (created.status !== "created") throw new Error("Missing scan creation");
  const claimed = await repository.claimAnonymousScan({
    scanId: id,
    clientScopeHash: scope,
    accountId,
  });
  if (claimed.status !== "claimed") throw new Error("Missing ownership claim");
  return scope;
}

/**
 * A row written straight to the table, so a grant or an end can be placed in the past: the update
 * trigger rejects every application write to an existing row, and a CHECK forbids an `expires_at`
 * that does not follow its own `granted_at`. Every value still passes the migration's constraints.
 */
interface InsertedEntitlement {
  id: string;
  accountId: string;
  scanId: string;
  productCode?: string;
  /** Widened on purpose: one test writes a status the CHECK forbids. */
  status?: string;
  provider?: string;
  externalReference?: string | null;
  grantedAgo?: string;
  expiresAgo?: string | null;
  revokedAgo?: string | null;
}
async function insertedEntitlement(input: InsertedEntitlement): Promise<void> {
  await admin.query(
    `INSERT INTO report_entitlements
       (id, account_id, scan_id, product_code, status, granted_at, expires_at, revoked_at,
        provider, external_reference, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5,
             clock_timestamp() - $6::interval,
             CASE WHEN $7::text IS NULL THEN NULL ELSE clock_timestamp() - $7::interval END,
             CASE WHEN $8::text IS NULL THEN NULL ELSE clock_timestamp() - $8::interval END,
             $9, $10, clock_timestamp() - $6::interval, clock_timestamp() - $6::interval)`,
    [
      input.id,
      input.accountId,
      input.scanId,
      input.productCode ?? product,
      input.status ?? "active",
      input.grantedAgo ?? "0 seconds",
      input.expiresAgo ?? null,
      input.revokedAgo ?? null,
      input.provider ?? "stripe",
      input.externalReference ?? null,
    ],
  );
}

describe("Report entitlements migration (012)", () => {
  it("creates the designed table with every declared CHECK constraint", async () => {
    const columns = await admin.query<{ column_name: string; is_nullable: string }>(
      `SELECT column_name, is_nullable
         FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'report_entitlements'
        ORDER BY ordinal_position`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      "id",
      "account_id",
      "scan_id",
      "product_code",
      "status",
      "granted_at",
      "expires_at",
      "revoked_at",
      "provider",
      "external_reference",
      "created_at",
      "updated_at",
    ]);
    // Only the three optional values are nullable; every identifier and timestamp is not.
    expect(
      columns.rows.filter((row) => row.is_nullable === "YES").map((row) => row.column_name),
    ).toEqual(["expires_at", "revoked_at", "external_reference"]);

    const checks = await admin.query<{ definition: string }>(
      `SELECT pg_get_constraintdef(oid) AS definition
         FROM pg_constraint
        WHERE conrelid = 'report_entitlements'::regclass AND contype = 'c'`,
    );
    // id, product_code, status, provider, external_reference, the three finite timestamps,
    // the expiry, the revocation date and the status/revoked_at equivalence.
    expect(checks.rows).toHaveLength(9);
    const definitions = checks.rows.map((row) => row.definition).join("\n");
    for (const fragment of [
      "isfinite(granted_at)",
      "isfinite(created_at)",
      "isfinite(updated_at)",
      "(expires_at IS NULL)",
      "(revoked_at IS NULL)",
      "(status = 'revoked'::text) = (revoked_at IS NOT NULL)",
      "product_code ~",
      "provider ~",
      "external_reference ~",
    ])
      expect(definitions).toContain(fragment);
    expect(definitions).toMatch(/status\s*=\s*ANY/);
  });

  it("rejects every value the CHECK constraints forbid", async () => {
    await ownedScan("scan-checks", "account-checks");
    const row = { accountId: "account-checks", scanId: "scan-checks" };
    await insertedEntitlement({ id: "ent-valid", ...row });
    // An unknown status, an invalid product key, a revoked_at without revocation and a
    // revocation that predates its grant are each refused by the closed schema.
    await expect(
      insertedEntitlement({ id: "ent-bad-status", ...row, status: "expired" }),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      insertedEntitlement({ id: "ent-bad-product", ...row, productCode: "Full-Report" }),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      insertedEntitlement({
        id: "ent-orphan-revocation",
        ...row,
        revokedAgo: null,
        status: "revoked",
      }),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      insertedEntitlement({
        id: "ent-early-revocation",
        ...row,
        grantedAgo: "2 days",
        revokedAgo: "3 days",
        status: "revoked",
      }),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      insertedEntitlement({
        id: "ent-early-expiry",
        ...row,
        grantedAgo: "2 days",
        expiresAgo: "3 days",
      }),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      insertedEntitlement({ id: "ent-bad-provider", ...row, provider: "Stripe" }),
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      insertedEntitlement({ id: "ent-bad-reference", ...row, externalReference: "not printable" }),
    ).rejects.toMatchObject({ code: "23514" });
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM report_entitlements")).rows[0]?.n,
    ).toBe(1);
  });

  it("creates both unique indexes and constrains the provider reference only when present", async () => {
    const indexes = await admin.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef
         FROM pg_indexes
        WHERE schemaname = current_schema() AND tablename = 'report_entitlements'`,
    );
    const byName = new Map(indexes.rows.map((row) => [row.indexname, row.indexdef]));
    expect([...byName.keys()].sort()).toEqual([
      "report_entitlements_grant_idx",
      "report_entitlements_pkey",
      "report_entitlements_provider_reference_idx",
      "report_entitlements_scan_idx",
    ]);
    expect(byName.get("report_entitlements_grant_idx")).toContain("UNIQUE INDEX");
    expect(byName.get("report_entitlements_grant_idx")).toContain(
      "(account_id, scan_id, product_code)",
    );
    expect(byName.get("report_entitlements_provider_reference_idx")).toContain("UNIQUE INDEX");
    expect(byName.get("report_entitlements_provider_reference_idx")).toContain(
      "(provider, external_reference)",
    );
    // Partial: a provider that supplies no reference stores NULL and is not constrained by it.
    expect(byName.get("report_entitlements_provider_reference_idx")).toContain(
      "WHERE (external_reference IS NOT NULL)",
    );
    expect(byName.get("report_entitlements_scan_idx")).toContain("(scan_id)");
    expect(byName.get("report_entitlements_scan_idx")).not.toContain("UNIQUE");
  });

  it("enforces one product per account and scan, and one row per provider reference", async () => {
    await ownedScan("scan-indexes", "account-indexes");
    await account("account-indexes-other");
    await ownedScan("scan-indexes-other", "account-indexes-other");
    await insertedEntitlement({
      id: "ent-index-1",
      accountId: "account-indexes",
      scanId: "scan-indexes",
      externalReference: "ref-index-1",
    });
    // A second grant of the same product for the same account and scan is refused.
    await expect(
      insertedEntitlement({
        id: "ent-index-2",
        accountId: "account-indexes",
        scanId: "scan-indexes",
        externalReference: "ref-index-2",
      }),
    ).rejects.toMatchObject({ code: "23505" });
    // So is a second row carrying a reference that already exists somewhere else.
    await expect(
      insertedEntitlement({
        id: "ent-index-3",
        accountId: "account-indexes-other",
        scanId: "scan-indexes-other",
        externalReference: "ref-index-1",
      }),
    ).rejects.toMatchObject({ code: "23505" });
    // Two rows without any reference are allowed: the partial index does not cover NULL.
    await insertedEntitlement({
      id: "ent-index-4",
      accountId: "account-indexes-other",
      scanId: "scan-indexes-other",
      externalReference: null,
    });
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM report_entitlements")).rows[0]?.n,
    ).toBe(2);
  });

  it("enforces the owner of the scan on insert and rejects every later mutation", async () => {
    const triggers = await admin.query<{ tgname: string; definition: string }>(
      `SELECT tgname, pg_get_triggerdef(oid) AS definition
         FROM pg_trigger
        WHERE tgrelid = 'report_entitlements'::regclass AND NOT tgisinternal
        ORDER BY tgname`,
    );
    expect(triggers.rows.map((row) => row.tgname)).toEqual([
      "report_entitlements_owner",
      "report_entitlements_update",
    ]);
    expect(triggers.rows[0]?.definition).toContain("BEFORE INSERT");
    expect(triggers.rows[0]?.definition).toContain("enforce_report_entitlement_owner");
    expect(triggers.rows[1]?.definition).toContain("BEFORE UPDATE");
    expect(triggers.rows[1]?.definition).toContain("enforce_report_entitlement_update");
    await ownedScan("scan-owner", "account-owner");
    await account("account-stranger");
    await insertedEntitlement({
      id: "ent-owner",
      accountId: "account-owner",
      scanId: "scan-owner",
    });
    // An account that does not own the scan is refused, even though it exists.
    await expect(
      insertedEntitlement({
        id: "ent-stranger",
        accountId: "account-stranger",
        scanId: "scan-owner",
        externalReference: "ref-stranger",
      }),
    ).rejects.toMatchObject({ code: "23514", message: "Invalid report entitlement ownership" });
    // An unowned scan, an unknown scan and another account's scan are all refused the same way.
    await repository.createJob(job("scan-unowned", undefined, scopeOf("scan-unowned")));
    for (const scanId of ["scan-unowned", "scan-absent"])
      await expect(
        insertedEntitlement({
          id: `ent-${scanId}`,
          accountId: "account-owner",
          scanId,
          externalReference: `ref-${scanId}`,
        }),
      ).rejects.toMatchObject({ code: "23514", message: "Invalid report entitlement ownership" });
    // The frozen grant: no column but the revocation may ever change.
    for (const statement of [
      "UPDATE report_entitlements SET expires_at = clock_timestamp() + interval '30 days' WHERE id = $1",
      "UPDATE report_entitlements SET account_id = 'account-stranger' WHERE id = $1",
      "UPDATE report_entitlements SET scan_id = 'scan-other' WHERE id = $1",
      "UPDATE report_entitlements SET product_code = 'other_product_v1' WHERE id = $1",
      "UPDATE report_entitlements SET provider = 'other' WHERE id = $1",
      "UPDATE report_entitlements SET external_reference = 'ref-moved' WHERE id = $1",
      "UPDATE report_entitlements SET granted_at = granted_at - interval '1 day' WHERE id = $1",
      "UPDATE report_entitlements SET created_at = created_at - interval '1 day' WHERE id = $1",
    ])
      await expect(admin.query(statement, ["ent-owner"])).rejects.toMatchObject({
        code: "23514",
        message: "Invalid report entitlement update",
      });
    // A no-op write that would keep the row active is refused as an invalid transition too.
    await expect(
      admin.query("UPDATE report_entitlements SET updated_at = clock_timestamp() WHERE id = $1", [
        "ent-owner",
      ]),
    ).rejects.toMatchObject({ code: "23514", message: "Invalid report entitlement transition" });
    // Revocation is the one permitted transition, and it is irreversible.
    const revoked = await repository.revokeEntitlement("ent-owner");
    expect(revoked.status).toBe("revoked");
    for (const statement of [
      "UPDATE report_entitlements SET status = 'active' WHERE id = $1",
      "UPDATE report_entitlements SET status = 'active', revoked_at = NULL WHERE id = $1",
      "UPDATE report_entitlements SET revoked_at = revoked_at - interval '1 day' WHERE id = $1",
    ])
      await expect(admin.query(statement, ["ent-owner"])).rejects.toMatchObject({ code: "23514" });
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM report_entitlements")).rows[0]?.n,
    ).toBe(1);
  });

  it("applies the packaged migrations a second time with an unchanged history", async () => {
    const before = await admin.query("SELECT name, checksum FROM schema_migrations ORDER BY name");
    // Counted against the published list rather than a number: appending a migration must not make
    // this file fail, while applying the wrong set must.
    expect(before.rows).toHaveLength(MIGRATION_EXPECTATIONS.length);
    await migrate(admin);
    const after = await admin.query("SELECT name, checksum FROM schema_migrations ORDER BY name");
    expect(after.rows).toEqual(before.rows);
  });

  it("records the checksum of 012 published in the shared expectations", async () => {
    const expected = MIGRATION_EXPECTATIONS.find(
      (migration) => migration.name === "012_report_entitlements.sql",
    );
    if (!expected) throw new Error("Missing migration expectation");
    const rows = await admin.query<{ name: string; checksum: string }>(
      'SELECT name, checksum FROM schema_migrations ORDER BY name COLLATE "C"',
    );
    expect(rows.rows.map((row) => row.name)).toEqual(
      MIGRATION_EXPECTATIONS.map((migration) => migration.name),
    );
    // The row this file is about, wherever it now sits in the history.
    expect(rows.rows.find((row) => row.name === expected.name)).toEqual(expected);
    // The packaged file still hashes to that same published checksum.
    const packaged = await loadMigrations();
    expect(packaged.find((migration) => migration.name === expected.name)).toMatchObject({
      name: expected.name,
      checksum: expected.checksum,
    });
  });
});

describe("PostgreSQL report entitlement grants", () => {
  const grantFor = (reference: string) => ({
    accountId: "account-race",
    scanId: "scan-race",
    productCode: product,
    provider: "stripe",
    externalReference: reference,
  });

  it("lets exactly one of two concurrent grants win across two pools", async () => {
    await ownedScan("scan-race", "account-race");
    const secondPool = sandbox.createPool();
    try {
      const second = createPostgresScanRepository(secondPool, { originLease: { cooldownMs: 0 } });
      // Two real pools, two transactions, one product: the advisory locks serialize them, so the
      // second observes the committed winner instead of inserting a second row.
      const outcomes = await Promise.all([
        repository.grantEntitlement("ent-race-1", grantFor("ref-race-1")),
        second.grantEntitlement("ent-race-2", grantFor("ref-race-2")),
      ]);
      expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(["existing", "granted"]);
      const winner = outcomes.find((outcome) => outcome.status === "granted");
      if (winner?.status !== "granted") throw new Error("Missing winning grant");
      const loser = outcomes.find((outcome) => outcome.status === "existing");
      // The loser answers with the winner's row, never a second entitlement.
      expect(loser?.status === "existing" ? loser.entitlement.id : null).toBe(
        winner.entitlement.id,
      );
      expect(await admin.query("SELECT id, status FROM report_entitlements")).toMatchObject({
        rows: [{ id: winner.entitlement.id, status: "active" }],
      });
    } finally {
      await secondPool.end();
      expect(secondPool.totalCount).toBe(0);
    }
  });

  it("replays a provider reference idempotently and reports a conflict when it moves", async () => {
    await ownedScan("scan-first", "account-first");
    // A second scan of the same account and one of a different account, so the reference can be
    // moved onto a valid ownership pair while still describing a different purchase.
    await ownedScan("scan-first-two", "account-first");
    await ownedScan("scan-second", "account-second");
    const first = {
      accountId: "account-first",
      scanId: "scan-first",
      productCode: product,
      provider: "stripe",
    };
    const granted = await repository.grantEntitlement("ent-first", {
      ...first,
      externalReference: "ref-shared",
    });
    if (granted.status !== "granted") throw new Error("Missing grant");
    expect(granted.entitlement).toMatchObject({
      state: "active",
      externalReference: "ref-shared",
      expiresAt: null,
      revokedAt: null,
    });
    // The same reference replays to the same row, whatever the new internal id.
    const replayed = await repository.grantEntitlement("ent-replay", {
      ...first,
      externalReference: "ref-shared",
    });
    if (replayed.status !== "existing") throw new Error("Missing replay");
    expect(replayed.entitlement).toEqual(granted.entitlement);
    // The same product of the same account and scan is the same purchase even without a reference.
    const repeated = await repository.grantEntitlement("ent-repeat", first);
    expect(repeated.status === "existing" ? repeated.entitlement.id : null).toBe("ent-first");
    // A reference may not be reused for a different product, scan or account.
    expect(
      await repository.grantEntitlement("ent-other-product", {
        ...first,
        productCode: otherProduct,
        externalReference: "ref-shared",
      }),
    ).toEqual({ status: "conflict" });
    expect(
      await repository.grantEntitlement("ent-other-scan", {
        ...first,
        scanId: "scan-first-two",
        externalReference: "ref-shared",
      }),
    ).toEqual({ status: "conflict" });
    expect(
      await repository.grantEntitlement("ent-other-account", {
        accountId: "account-second",
        scanId: "scan-second",
        productCode: product,
        provider: "stripe",
        externalReference: "ref-shared",
      }),
    ).toEqual({ status: "conflict" });
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM report_entitlements")).rows[0]?.n,
    ).toBe(1);
  });

  it("hides a foreign or unknown scan behind the same not-found answer", async () => {
    await ownedScan("scan-mine", "account-mine");
    await ownedScan("scan-theirs", "account-theirs");
    // A scan nobody claimed exists but is claimable by no grant either.
    await repository.createJob(job("scan-anonymous", undefined, scopeOf("scan-anonymous")));
    const granted = await repository.grantEntitlement("ent-mine", {
      accountId: "account-mine",
      scanId: "scan-mine",
      productCode: product,
      provider: "stripe",
      externalReference: "ref-mine",
    });
    if (granted.status !== "granted") throw new Error("Missing grant");
    for (const [accountId, scanId] of [
      ["account-mine", "scan-theirs"],
      ["account-theirs", "scan-mine"],
      ["account-mine", "scan-anonymous"],
      ["account-mine", "scan-unknown"],
    ] as const)
      expect(
        await repository.grantEntitlement(`ent-${scanId}-${accountId}`, {
          accountId,
          scanId,
          productCode: product,
          provider: "stripe",
          externalReference: `ref-${scanId}-${accountId}`,
        }),
      ).toEqual({ status: "not_found" });
    // Another account can never read the row, through any of the three keys.
    expect(await repository.findEntitlement("account-theirs", "scan-mine", product)).toBeNull();
    expect(await repository.findEntitlement("account-mine", "scan-theirs", product)).toBeNull();
    expect(await repository.findEntitlement("account-mine", "scan-mine", otherProduct)).toBeNull();
    // The owner reads exactly its own row.
    expect(await repository.findEntitlement("account-mine", "scan-mine", product)).toEqual(
      granted.entitlement,
    );
  });

  it("revokes once and forever, and an unknown id is not found", async () => {
    await ownedScan("scan-revoke", "account-revoke");
    const granted = await repository.grantEntitlement("ent-revoke", {
      accountId: "account-revoke",
      scanId: "scan-revoke",
      productCode: product,
      provider: "stripe",
      externalReference: "ref-revoke",
    });
    if (granted.status !== "granted") throw new Error("Missing grant");
    const revoked = await repository.revokeEntitlement("ent-revoke");
    if (revoked.status !== "revoked") throw new Error("Missing revocation");
    expect(revoked.entitlement).toMatchObject({ state: "revoked", revokedAt: expect.any(String) });
    expect(await repository.findEntitlement("account-revoke", "scan-revoke", product)).toEqual(
      revoked.entitlement,
    );
    // Repeating the revocation is idempotent: the same row with the same timestamp.
    expect(await repository.revokeEntitlement("ent-revoke")).toEqual({
      status: "revoked",
      entitlement: revoked.entitlement,
    });
    // No grant can bring it back or add a second row, even with a fresh reference and id.
    expect(
      await repository.grantEntitlement("ent-revive", {
        accountId: "account-revoke",
        scanId: "scan-revoke",
        productCode: product,
        provider: "stripe",
        externalReference: "ref-revive",
      }),
    ).toEqual({ status: "existing", entitlement: revoked.entitlement });
    expect(await repository.revokeEntitlement("ent-absent")).toEqual({ status: "not_found" });
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM report_entitlements")).rows[0]?.n,
    ).toBe(1);
  });

  it("rejects an expiry already in the past and resolves an elapsed one as expired", async () => {
    await ownedScan("scan-expiry", "account-expiry");
    const grant = {
      accountId: "account-expiry",
      scanId: "scan-expiry",
      productCode: product,
      provider: "stripe",
    };
    await expect(
      repository.grantEntitlement("ent-past", {
        ...grant,
        externalReference: "ref-past",
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      }),
    ).rejects.toThrow(/^Database operation failed$/);
    // The table refuses it as well, independently of the repository's coarse pre-check: a grant
    // always carries its own `granted_at`, so a past expiry cannot follow it.
    await expect(
      insertedEntitlement({
        id: "ent-check",
        accountId: "account-expiry",
        scanId: "scan-expiry",
        externalReference: "ref-check",
        expiresAgo: "1 hour",
      }),
    ).rejects.toMatchObject({ code: "23514" });
    // An already-lapsed grant is only representable with a granted_at that precedes it, which is
    // exactly the historical row the retention sweep has to be able to delete.
    await insertedEntitlement({
      id: "ent-lapsed",
      accountId: "account-expiry",
      scanId: "scan-expiry",
      grantedAgo: "2 hours",
      expiresAgo: "1 hour",
    });
    expect(
      await repository.findEntitlement("account-expiry", "scan-expiry", product),
    ).toMatchObject({ state: "expired" });
    await admin.query("DELETE FROM report_entitlements WHERE id = $1", ["ent-lapsed"]);

    const granted = await repository.grantEntitlement("ent-future", {
      ...grant,
      externalReference: "ref-future",
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    if (granted.status !== "granted") throw new Error("Missing grant");
    expect(granted.entitlement.state).toBe("active");
    expect(
      await repository.findEntitlement("account-expiry", "scan-expiry", product),
    ).toMatchObject({ state: "active", revokedAt: null, expiresAt: expect.any(String) });
    // `expires_at` is data, never an application update: the trigger rejects every write.
    await expect(
      admin.query(
        "UPDATE report_entitlements SET expires_at = clock_timestamp() - interval '1 second' WHERE id = $1",
        ["ent-future"],
      ),
    ).rejects.toMatchObject({ code: "23514", message: "Invalid report entitlement update" });
    // So the elapsed state is written with the guard disabled for this single statement, which is
    // the only way any write can move `expires_at` at all.
    await admin.query("ALTER TABLE report_entitlements DISABLE TRIGGER report_entitlements_update");
    try {
      await admin.query(
        `UPDATE report_entitlements
            SET expires_at = GREATEST(granted_at + interval '1 millisecond',
                                      clock_timestamp() - interval '1 second')
          WHERE id = $1`,
        ["ent-future"],
      );
    } finally {
      await admin.query(
        "ALTER TABLE report_entitlements ENABLE TRIGGER report_entitlements_update",
      );
    }
    // The clock, not a stored status, is what makes the entitlement expired.
    expect(
      await repository.findEntitlement("account-expiry", "scan-expiry", product),
    ).toMatchObject({ state: "expired", revokedAt: null });
    // Revocation wins over expiry and stays one-way.
    expect(await repository.revokeEntitlement("ent-future")).toMatchObject({ status: "revoked" });
    expect(
      await repository.findEntitlement("account-expiry", "scan-expiry", product),
    ).toMatchObject({ state: "revoked" });
  });

  it("restricts deletion of a scan or an account that still carries an entitlement", async () => {
    const foreignKeys = await admin.query<{ target: string; onDelete: string }>(
      `SELECT confrelid::regclass::text AS target, confdeltype AS "onDelete"
         FROM pg_constraint
        WHERE conrelid = 'report_entitlements'::regclass AND contype = 'f'
        ORDER BY 1`,
    );
    // Both keys are RESTRICT: deleting an account or a scan can neither erase nor orphan a grant.
    expect(foreignKeys.rows).toEqual([
      { target: "accounts", onDelete: "r" },
      { target: "scan_jobs", onDelete: "r" },
    ]);
    await ownedScan("scan-restrict", "account-restrict");
    const granted = await repository.grantEntitlement("ent-restrict", {
      accountId: "account-restrict",
      scanId: "scan-restrict",
      productCode: product,
      provider: "stripe",
      externalReference: "ref-restrict",
    });
    if (granted.status !== "granted") throw new Error("Missing grant");
    // RESTRICT answers with 23001 (a NO ACTION key would answer 23503), naming the key that held.
    await expect(
      admin.query("DELETE FROM scan_jobs WHERE id = $1", ["scan-restrict"]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "report_entitlements_scan_id_fkey",
    });
    // An account is referenced by more than one RESTRICT key (its identity and its entitlement),
    // so only the refusal itself is named here.
    await expect(
      admin.query("DELETE FROM accounts WHERE id = $1", ["account-restrict"]),
    ).rejects.toMatchObject({ code: "23001" });
    // Nothing cascaded away: the account, the scan, its report row and the grant all remain.
    expect((await admin.query("SELECT count(*)::int AS n FROM accounts")).rows[0]?.n).toBe(1);
    expect(await repository.findJob("scan-restrict")).not.toBeNull();
    expect(await repository.findEntitlement("account-restrict", "scan-restrict", product)).toEqual(
      granted.entitlement,
    );
  });
});
