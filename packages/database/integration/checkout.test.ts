import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  AUDIT_DISCLAIMER,
  CHECKOUT_INTENT_ATTEMPT_SECONDS,
  ENTITLEMENT_PRODUCT_CODE,
  MIGRATION_EXPECTATIONS,
  scanReportSchema,
  summarizeEvaluations,
} from "@site-compliance/shared";
import { migrate } from "../src/migrations.js";
import { createPostgresScanRepository, runScanRetention } from "../src/postgres.js";
import type { ScanRetentionConfig } from "../src/postgres.js";
import type {
  CheckoutCompletionRequest,
  CheckoutEvent,
  CheckoutIntentDraft,
} from "../src/index.js";
import { createPostgresTestSandbox } from "../src/testing/postgres-sandbox.js";
import { job, time } from "../src/testing/fixtures.js";

/**
 * The purchase attempt and the notification inbox against a real PostgreSQL: the migration that
 * creates them, the state machine the database enforces around the repository, the locks two
 * simultaneous requests contend on, and the one transaction that turns a verified notification
 * into an entitlement. No provider is reached: the "transport" here is a repository call carrying
 * a value this file wrote.
 */

// Fail closed before creating a pool. No fallback to DATABASE_URL or implicit pg environment.
const sandbox = createPostgresTestSandbox(process.env);
const admin = sandbox.pool;
const verifyTestDatabase = sandbox.verify;
beforeAll(async () => {
  await sandbox.initialize();
  await migrate(admin); // applies 001-013: migration 013 is verified by this file
});
beforeEach(async () => {
  await verifyTestDatabase();
  // Three tables reference accounts and scan_jobs with ON DELETE RESTRICT, so every referencing
  // table is truncated in one statement instead of one table at a time.
  await admin.query(
    `TRUNCATE checkout_intents, paddle_webhook_events, scan_jobs, report_entitlements,
              account_identities, accounts`,
  );
  await admin.query("TRUNCATE scan_quota_counters");
  await admin.query("TRUNCATE scan_origin_leases");
});
afterAll(async () => {
  await sandbox.close();
  expect(admin.totalCount).toBe(0);
});

// Cooldown disabled: this file creates, claims and completes scans of the same origin and never
// exercises the distributed coordination the cooldown belongs to.
const repository = createPostgresScanRepository(admin, { originLease: { cooldownMs: 0 } });
const product = ENTITLEMENT_PRODUCT_CODE;
/** A second valid product key: the table itself pins only the canonical one. */
const otherProduct = "other_product_v1";
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

/** A digest unique per scan id: ownership requires the anonymous scope that created the scan. */
function scopeOf(id: string): string {
  return createHash("sha256").update(id).digest("hex");
}
/** A provider identifier of the exact shape the columns accept, derived from a readable tag. */
function identified(prefix: string, tag: string): string {
  return `${prefix}_${createHash("sha256").update(tag).digest("hex").slice(0, 26)}`;
}
const transactionId = (tag: string) => identified("txn", tag);
const eventId = (tag: string) => identified("evt", tag);
const digestOf = (text: string) => createHash("sha256").update(text).digest("hex");

/** An internal account. The external pair is derived from the id and never leaves the repository. */
async function account(id: string): Promise<string> {
  const resolved = await repository.createOrResolveAccount(
    { provider: "oidc", subject: `subject-${id}` },
    id,
    time,
  );
  return resolved.accountId;
}

/**
 * A scan in the one state that can be sold: terminal, with a report, and claimed by the account.
 * The claim is what binds it to the account, so the ownership a checkout checks is the ownership
 * the claim wrote.
 */
async function sellableScan(id: string, accountId: string, finishedAt = time): Promise<void> {
  await account(accountId);
  const scope = scopeOf(id);
  const created = await repository.createJob({
    ...job(id, undefined, scope),
    createdAt: finishedAt,
    updatedAt: finishedAt,
  });
  if (created.status !== "created") throw new Error("Missing scan creation");
  const claimed = await repository.claimAnonymousScan({
    scanId: id,
    clientScopeHash: scope,
    accountId,
  });
  if (claimed.status !== "claimed") throw new Error("Missing ownership claim");
  const token = `token-${id}`;
  const claim = await repository.claimNext(finishedAt, token);
  if (!claim || claim.job.id !== id) throw new Error("Missing claim");
  for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
    await repository.updatePhase(id, token, phase, finishedAt);
  // Synthetic report aligned with this scan's timestamps; the shared fixture is historical.
  const source = scanReportSchema.parse({
    schemaVersion: "1.1.0",
    job: { ...claim.job, status: "partial", finishedAt },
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
  const finished = await repository.completeJob(
    id,
    token,
    claim.origin.originHash,
    source,
    finishedAt,
  );
  if (finished.status !== "updated") throw new Error("Missing terminal state");
}

function draft(
  id: string,
  accountId: string,
  scanId: string,
  overrides: Partial<CheckoutIntentDraft> = {},
): CheckoutIntentDraft {
  return {
    id,
    accountId,
    scanId,
    productCode: product,
    provider: "paddle",
    attemptSeconds: CHECKOUT_INTENT_ATTEMPT_SECONDS,
    ...overrides,
  };
}

/**
 * Moves an attempt's window into the past. This is the one column the repository itself moves, so
 * it stays writable; the update trigger still refuses to move `updated_at` backwards.
 */
async function closeWindow(id: string): Promise<void> {
  await admin.query(
    `UPDATE checkout_intents
        SET expires_at = created_at + interval '1 millisecond', updated_at = clock_timestamp()
      WHERE id = $1`,
    [id],
  );
}

/** An attempt that already holds a provider transaction: the only state a grant may start from. */
async function readyIntent(
  id: string,
  accountId: string,
  scanId: string,
  tag: string,
): Promise<string> {
  const opened = await repository.openCheckoutIntent(draft(id, accountId, scanId));
  if (opened.status !== "reserved") throw new Error("Missing reservation");
  const authorized = await repository.authorizeCheckoutIntent(id, CHECKOUT_INTENT_ATTEMPT_SECONDS);
  if (authorized.status !== "updated") throw new Error("Missing authorization");
  const transaction = transactionId(tag);
  const ready = await repository.recordCheckoutIntentReady(id, transaction);
  if (ready.status !== "updated") throw new Error("Missing ready state");
  return transaction;
}

function storedEvent(tag: string, eventType = "transaction.completed"): CheckoutEvent {
  return {
    provider: "paddle",
    eventId: eventId(tag),
    eventType,
    occurredAt: time,
    payloadSha256: digestOf(tag),
  };
}

/**
 * One verified `transaction.completed`, already reduced by the web layer: the body is gone, the
 * price, the quantity, the currency and the recurrence have been checked against this deployment's
 * configuration, and what is left is the identifier the notification names plus the row to write.
 */
function completion(overrides: Partial<CheckoutCompletionRequest> = {}): CheckoutCompletionRequest {
  return {
    event: storedEvent("grant"),
    transactionId: transactionId("grant"),
    intentId: "intent-grant",
    productCode: product,
    verdict: { status: "grantable" },
    entitlementId: "entitlement-grant",
    expiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString(),
    ...overrides,
  };
}

describe("Checkout intents and notification inbox migration (013)", () => {
  it("creates both designed tables with every declared column and CHECK constraint", async () => {
    const columns = await admin.query<{
      table_name: string;
      column_name: string;
      is_nullable: string;
    }>(
      `SELECT table_name, column_name, is_nullable
         FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name IN ('checkout_intents', 'paddle_webhook_events')
        ORDER BY table_name, ordinal_position`,
    );
    const byTable = new Map<string, { name: string; nullable: boolean }[]>();
    for (const row of columns.rows) {
      const list = byTable.get(row.table_name) ?? [];
      list.push({ name: row.column_name, nullable: row.is_nullable === "YES" });
      byTable.set(row.table_name, list);
    }
    const intents = byTable.get("checkout_intents") ?? [];
    expect(intents.map((column) => column.name)).toEqual([
      "id",
      "account_id",
      "scan_id",
      "product_code",
      "provider",
      "status",
      "provider_transaction_id",
      "error_code",
      "created_at",
      "updated_at",
      "expires_at",
    ]);
    // Only the provider's answer and the failure reason are optional; every identity is not.
    expect(intents.filter((column) => column.nullable).map((column) => column.name)).toEqual([
      "provider_transaction_id",
      "error_code",
    ]);
    const inbox = byTable.get("paddle_webhook_events") ?? [];
    expect(inbox.map((column) => column.name)).toEqual([
      "provider",
      "event_id",
      "event_type",
      "occurred_at",
      "received_at",
      "payload_sha256",
      "status",
      "processed_at",
      "result_code",
    ]);
    // The inbox is total: nothing about a notification is optional once it was verified. The
    // declared list is also the whole structure — a body, an address, a customer or a payment
    // detail has no column here to live in.
    expect(inbox.every((column) => !column.nullable)).toBe(true);

    const checks = await admin.query<{ table: string; definition: string }>(
      `SELECT conrelid::regclass::text AS table, pg_get_constraintdef(oid) AS definition
         FROM pg_constraint
        WHERE conrelid IN ('checkout_intents'::regclass, 'paddle_webhook_events'::regclass)
          AND contype = 'c'`,
    );
    const definitions = new Map<string, string>();
    for (const row of checks.rows)
      definitions.set(row.table, `${definitions.get(row.table) ?? ""}\n${row.definition}`);
    // id, product_code, provider, status, transaction format, error format, finite timestamps,
    // the ordering pair, the transaction/state equivalence and the error/state equivalence.
    expect(checks.rows.filter((row) => row.table === "checkout_intents")).toHaveLength(10);
    const intentChecks = definitions.get("checkout_intents") ?? "";
    for (const fragment of [
      "id ~",
      "product_code = 'full_report_single_v1'::text",
      "provider = 'paddle'::text",
      "provider_transaction_id ~",
      "error_code ~",
      "isfinite(created_at)",
      "updated_at >= created_at",
      "expires_at > created_at",
      "(provider_transaction_id IS NULL)",
      "(error_code IS NULL)",
    ])
      expect(intentChecks).toContain(fragment);
    expect(intentChecks).toMatch(/status\s*= ANY/);
    // provider, event_id, event_type, payload digest, status, result code, finite instants and the
    // arrival/decision ordering.
    expect(checks.rows.filter((row) => row.table === "paddle_webhook_events")).toHaveLength(8);
    const eventChecks = definitions.get("paddle_webhook_events") ?? "";
    for (const fragment of [
      "provider = 'paddle'::text",
      "event_id ~",
      "event_type ~",
      "payload_sha256 ~",
      "result_code ~",
      "isfinite(occurred_at)",
      "processed_at >= received_at",
    ])
      expect(eventChecks).toContain(fragment);
    expect(eventChecks).toMatch(/status\s*= ANY/);
  });

  it("creates the reuse key, the transaction key and the lookup index", async () => {
    const indexes = await admin.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef
         FROM pg_indexes
        WHERE schemaname = current_schema()
          AND tablename IN ('checkout_intents', 'paddle_webhook_events')`,
    );
    const byName = new Map(indexes.rows.map((row) => [row.indexname, row.indexdef]));
    expect([...byName.keys()].sort()).toEqual([
      "checkout_intents_pkey",
      "checkout_intents_reuse_idx",
      "checkout_intents_scan_idx",
      "checkout_intents_transaction_idx",
      "paddle_webhook_events_pkey",
    ]);
    // One attempt per account, scan and product: a second click addresses this same row.
    expect(byName.get("checkout_intents_reuse_idx")).toContain("UNIQUE INDEX");
    expect(byName.get("checkout_intents_reuse_idx")).toContain(
      "(account_id, scan_id, product_code)",
    );
    // A transaction belongs to one attempt, and only while it exists: the index is partial, so an
    // attempt that has not reached the provider yet is not constrained by its NULL.
    expect(byName.get("checkout_intents_transaction_idx")).toContain("UNIQUE INDEX");
    expect(byName.get("checkout_intents_transaction_idx")).toContain(
      "(provider, provider_transaction_id)",
    );
    expect(byName.get("checkout_intents_transaction_idx")).toContain(
      "WHERE (provider_transaction_id IS NOT NULL)",
    );
    expect(byName.get("checkout_intents_scan_idx")).toContain("(scan_id)");
    expect(byName.get("checkout_intents_scan_idx")).not.toContain("UNIQUE");
    // The inbox is keyed by the pair the provider guarantees is unique per notification.
    expect(byName.get("paddle_webhook_events_pkey")).toContain("UNIQUE INDEX");
    expect(byName.get("paddle_webhook_events_pkey")).toContain("(provider, event_id)");
  });

  it("rejects every intent the table's own vocabulary does not describe", async () => {
    await sellableScan("scan-vocabulary", "account-vocabulary");
    await account("account-stranger");
    await repository.createJob(job("scan-unowned", undefined, scopeOf("scan-unowned")));
    const insert = (input: Record<string, unknown>) =>
      admin.query(
        `INSERT INTO checkout_intents
           (id, account_id, scan_id, product_code, provider, status, provider_transaction_id,
            error_code, created_at, updated_at, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, clock_timestamp(), clock_timestamp(),
                 clock_timestamp() + interval '2 minutes')`,
        [
          input.id ?? "intent-vocabulary",
          input.accountId ?? "account-vocabulary",
          input.scanId ?? "scan-vocabulary",
          input.productCode ?? product,
          input.provider ?? "paddle",
          input.status ?? "pending",
          input.transaction ?? null,
          input.errorCode ?? null,
        ],
      );
    // The canonical row this build writes is accepted, as the contrast case.
    await insert({ id: "intent-valid" });
    for (const [name, override] of [
      ["product", { productCode: "Full-Report" }],
      ["unknown-product", { productCode: otherProduct }],
      ["provider", { provider: "stripe" }],
      ["status", { status: "paid" }],
      ["id", { id: "intent with spaces" }],
      ["transaction", { status: "ready", transaction: "txn_short" }],
      ["error", { status: "failed", errorCode: "Provider-Rejected" }],
      // The two equivalences: an answer without its state, and a state without its answer.
      ["ready-without-transaction", { status: "ready" }],
      ["pending-with-transaction", { transaction: transactionId("forbidden") }],
      ["failed-without-error", { status: "failed" }],
      [
        "ready-with-error",
        { status: "ready", transaction: transactionId("paired"), errorCode: "provider_rejected" },
      ],
      ["completed-without-transaction", { status: "completed" }],
    ] as const)
      await expect(insert({ id: `intent-${name}`, ...override }), name).rejects.toMatchObject({
        code: "23514",
      });
    // Ownership: the account of the row must be the account of the scan, and the two are not a
    // foreign-key pair, so an INSERT trigger is the only thing that can hold them together.
    for (const [name, accountId, scanId] of [
      ["stranger", "account-stranger", "scan-vocabulary"],
      ["anonymous", "account-vocabulary", "scan-unowned"],
      ["unknown", "account-vocabulary", "scan-absent"],
    ] as const)
      await expect(
        insert({ id: `intent-owner-${name}`, accountId, scanId }),
        name,
      ).rejects.toMatchObject({ code: "23514", message: "Invalid checkout intent ownership" });
    expect((await admin.query("SELECT count(*)::int AS n FROM checkout_intents")).rows[0]?.n).toBe(
      1,
    );
  });

  it("enforces one reusable attempt per account, scan and product", async () => {
    await sellableScan("scan-reuse", "account-reuse");
    await sellableScan("scan-reuse-other", "account-reuse");
    await sellableScan("scan-reuse-third", "account-reuse");
    await sellableScan("scan-reuse-fourth", "account-reuse");
    await sellableScan("scan-reuse-elsewhere", "account-reuse-elsewhere");
    const insert = (id: string, accountId: string, scanId: string, transaction: string | null) =>
      admin.query(
        `INSERT INTO checkout_intents
           (id, account_id, scan_id, product_code, provider, status, provider_transaction_id,
            error_code, created_at, updated_at, expires_at)
         VALUES ($1, $2, $3, $4, 'paddle',
                 CASE WHEN $5::text IS NULL THEN 'pending' ELSE 'ready' END, $5, NULL,
                 clock_timestamp(), clock_timestamp(), clock_timestamp() + interval '2 minutes')`,
        [id, accountId, scanId, product, transaction],
      );
    await insert("intent-reuse-1", "account-reuse", "scan-reuse", null);
    // A second attempt for the same account, scan and product is refused, whatever its identifier.
    await expect(
      insert("intent-reuse-2", "account-reuse", "scan-reuse", null),
    ).rejects.toMatchObject({
      code: "23505",
      constraint: "checkout_intents_reuse_idx",
    });
    // Another scan of the same account, and the same scan of another account, are different slots.
    await insert("intent-reuse-3", "account-reuse", "scan-reuse-other", null);
    await insert("intent-reuse-4", "account-reuse-elsewhere", "scan-reuse-elsewhere", null);
    // A transaction belongs to one attempt and can never be claimed twice.
    await insert("intent-reuse-5", "account-reuse", "scan-reuse-third", transactionId("unique"));
    await expect(
      insert("intent-reuse-6", "account-reuse", "scan-reuse-fourth", transactionId("unique")),
    ).rejects.toMatchObject({ code: "23505", constraint: "checkout_intents_transaction_idx" });
    // Two attempts that have not reached the provider carry NULL and do not collide.
    expect((await admin.query("SELECT count(*)::int AS n FROM checkout_intents")).rows[0]?.n).toBe(
      4,
    );
  });

  it("keeps an attempt's identity frozen and its life inside the declared machine", async () => {
    const triggers = await admin.query<{ tgname: string; definition: string }>(
      `SELECT tgname, pg_get_triggerdef(oid) AS definition
         FROM pg_trigger
        WHERE tgrelid = 'checkout_intents'::regclass AND NOT tgisinternal
        ORDER BY tgname`,
    );
    expect(triggers.rows.map((row) => row.tgname)).toEqual([
      "checkout_intents_owner",
      "checkout_intents_update",
    ]);
    expect(triggers.rows[0]?.definition).toContain("BEFORE INSERT");
    expect(triggers.rows[0]?.definition).toContain("enforce_checkout_intent_owner");
    expect(triggers.rows[1]?.definition).toContain("BEFORE UPDATE");
    expect(triggers.rows[1]?.definition).toContain("enforce_checkout_intent_update");

    await sellableScan("scan-machine", "account-machine");
    await account("account-machine-other");
    const opened = await repository.openCheckoutIntent(
      draft("intent-machine", "account-machine", "scan-machine"),
    );
    if (opened.status !== "reserved") throw new Error("Missing reservation");
    // Identity is not data: no statement may turn one attempt into another.
    for (const statement of [
      "UPDATE checkout_intents SET id = 'intent-moved' WHERE id = $1",
      "UPDATE checkout_intents SET account_id = 'account-machine-other' WHERE id = $1",
      "UPDATE checkout_intents SET scan_id = 'scan-elsewhere' WHERE id = $1",
      "UPDATE checkout_intents SET product_code = 'other_product_v1' WHERE id = $1",
      "UPDATE checkout_intents SET provider = 'other' WHERE id = $1",
      "UPDATE checkout_intents SET created_at = created_at - interval '1 day' WHERE id = $1",
    ])
      await expect(admin.query(statement, ["intent-machine"])).rejects.toMatchObject({
        code: "23514",
        message: "Invalid checkout intent update",
      });
    // A reservation has exactly two exits — being authorized, and running out of time — and the
    // machine has no shortcuts through either: no provider answer and no terminal state may be
    // written before the provider was called.
    for (const statement of [
      "UPDATE checkout_intents SET status = 'ready' WHERE id = $1",
      "UPDATE checkout_intents SET status = 'completed' WHERE id = $1",
    ])
      await expect(admin.query(statement, ["intent-machine"])).rejects.toMatchObject({
        code: "23514",
        message: "Invalid checkout intent transition",
      });
    const step = (statement: string) => () => admin.query(statement, ["intent-machine"]);
    // A closed window is the one way a reservation ends without a provider answer, and an expired
    // attempt may be started again...
    await expect(
      step(
        "UPDATE checkout_intents SET status = 'expired', updated_at = clock_timestamp() WHERE id = $1",
      )(),
    ).resolves.toMatchObject({ rowCount: 1 });
    await expect(
      step(
        `UPDATE checkout_intents SET status = 'creating', error_code = NULL,
           updated_at = clock_timestamp() WHERE id = $1`,
      )(),
    ).resolves.toMatchObject({ rowCount: 1 });
    // ...and so may a refusal that provably created nothing...
    await expect(
      step(
        `UPDATE checkout_intents SET status = 'failed', error_code = 'provider_rejected',
           updated_at = clock_timestamp() WHERE id = $1`,
      )(),
    ).resolves.toMatchObject({ rowCount: 1 });
    await expect(
      step(
        `UPDATE checkout_intents SET status = 'creating', error_code = NULL,
           updated_at = clock_timestamp() WHERE id = $1`,
      )(),
    ).resolves.toMatchObject({ rowCount: 1 });
    // ...but an ambiguous creation is not a state this build can leave: it may already hold a
    // transaction, and only an operator who checked the provider's dashboard may say otherwise.
    await expect(
      step(
        `UPDATE checkout_intents SET status = 'failed', error_code = 'ambiguous_creation',
           updated_at = clock_timestamp() WHERE id = $1`,
      )(),
    ).resolves.toMatchObject({ rowCount: 1 });
    await expect(
      step(
        `UPDATE checkout_intents SET status = 'creating', error_code = NULL,
           updated_at = clock_timestamp() WHERE id = $1`,
      )(),
    ).rejects.toMatchObject({ code: "23514", message: "Invalid checkout intent transition" });
    // Reconciliation ends it instead, and the repository may then start the row again. Ending an
    // ambiguous attempt erases the conclusion itself: `expired` means there is no transaction, and
    // the state may only pair with the absence of a reason — which is why the error code is
    // cleared here and nowhere else but on the way back to `creating`.
    await expect(
      step(
        `UPDATE checkout_intents SET status = 'expired', error_code = NULL,
           updated_at = clock_timestamp() WHERE id = $1`,
      )(),
    ).resolves.toMatchObject({ rowCount: 1 });
    expect(
      (
        await admin.query("SELECT status, error_code FROM checkout_intents WHERE id = $1", [
          "intent-machine",
        ])
      ).rows[0],
    ).toEqual({ status: "expired", error_code: null });
    expect(
      await repository.authorizeCheckoutIntent("intent-machine", CHECKOUT_INTENT_ATTEMPT_SECONDS),
    ).toMatchObject({ status: "updated", intent: { status: "creating", errorCode: null } });
    // The transaction is written at most once, from nothing, and never cleared or moved.
    await repository.recordCheckoutIntentReady("intent-machine", transactionId("machine"));
    for (const statement of [
      `UPDATE checkout_intents SET provider_transaction_id = 'txn_moved' WHERE id = $1`,
      "UPDATE checkout_intents SET provider_transaction_id = NULL WHERE id = $1",
    ])
      await expect(admin.query(statement, ["intent-machine"])).rejects.toMatchObject({
        code: "23514",
        message: "Invalid checkout intent transaction",
      });
    // The one permitted continuation from `ready`, and it ends the row.
    await expect(
      step(
        "UPDATE checkout_intents SET status = 'completed', updated_at = clock_timestamp() WHERE id = $1",
      )(),
    ).resolves.toMatchObject({ rowCount: 1 });
    for (const statement of [
      "UPDATE checkout_intents SET status = 'ready' WHERE id = $1",
      "UPDATE checkout_intents SET status = 'creating' WHERE id = $1",
      "UPDATE checkout_intents SET status = 'expired' WHERE id = $1",
    ])
      await expect(admin.query(statement, ["intent-machine"])).rejects.toMatchObject({
        code: "23514",
        message: "Invalid checkout intent transition",
      });
  });

  it("keeps the notification inbox append-only and closed to anything but its six facts", async () => {
    const triggers = await admin.query<{ tgname: string; definition: string }>(
      `SELECT tgname, pg_get_triggerdef(oid) AS definition
         FROM pg_trigger
        WHERE tgrelid = 'paddle_webhook_events'::regclass AND NOT tgisinternal`,
    );
    expect(triggers.rows.map((row) => row.tgname)).toEqual(["paddle_webhook_events_update"]);
    expect(triggers.rows[0]?.definition).toContain("BEFORE UPDATE");
    expect(triggers.rows[0]?.definition).toContain("reject_paddle_webhook_event_update");
    const insert = (input: Record<string, unknown> = {}) =>
      admin.query(
        `INSERT INTO paddle_webhook_events
           (provider, event_id, event_type, occurred_at, payload_sha256, status, result_code)
         VALUES ($1, $2, $3, $4::timestamptz, $5, $6, $7)`,
        [
          input.provider ?? "paddle",
          input.eventId ?? eventId("inbox"),
          input.eventType ?? "transaction.completed",
          input.occurredAt ?? time,
          input.payloadSha256 ?? digestOf("inbox"),
          input.status ?? "processed",
          input.resultCode ?? "granted",
        ],
      );
    await insert();
    // The pair is the whole idempotency mechanism: a replay finds this row, not a second one.
    await expect(insert()).rejects.toMatchObject({
      code: "23505",
      constraint: "paddle_webhook_events_pkey",
    });
    for (const [name, override] of [
      ["provider", { provider: "stripe" }],
      ["event-id", { eventId: "event-1" }],
      ["event-type", { eventType: "Transaction.Completed" }],
      ["payload", { payloadSha256: digestOf("inbox").toUpperCase() }],
      ["status", { status: "pending" }],
      ["result", { resultCode: "Granted" }],
    ] as const)
      await expect(
        insert({ eventId: eventId(`inbox-${name}`), ...override }),
        name,
      ).rejects.toMatchObject({ code: "23514" });
    // Evidence, not data: the conclusion is written once and can never be rewritten.
    for (const statement of [
      "UPDATE paddle_webhook_events SET status = 'ignored' WHERE event_id = $1",
      "UPDATE paddle_webhook_events SET result_code = 'granted' WHERE event_id = $1",
      `UPDATE paddle_webhook_events SET received_at = received_at - interval '1 day'
        WHERE event_id = $1`,
    ])
      await expect(admin.query(statement, [eventId("inbox")])).rejects.toMatchObject({
        code: "23514",
        message: "Webhook events are immutable",
      });
    const rows = await admin.query<Record<string, unknown>>("SELECT * FROM paddle_webhook_events");
    expect(rows.rows).toHaveLength(1);
    // The whole row is the six facts of the event plus the decision taken about it: nothing that
    // arrived in the body survives here, because the body never reached this layer.
    expect(JSON.stringify(rows.rows[0])).not.toContain("@");
  });

  it("applies the packaged migrations a second time with an unchanged history", async () => {
    const before = await admin.query("SELECT name, checksum FROM schema_migrations ORDER BY name");
    expect(before.rows).toHaveLength(13);
    await migrate(admin);
    const after = await admin.query("SELECT name, checksum FROM schema_migrations ORDER BY name");
    expect(after.rows).toEqual(before.rows);
    // The published checksum is the packaged file's, and 013 is the last of them.
    const expected = MIGRATION_EXPECTATIONS.find(
      (migration) => migration.name === "013_checkout_intents_and_webhook_inbox.sql",
    );
    if (!expected) throw new Error("Missing migration expectation");
    expect(after.rows.at(-1)).toEqual(expected);
  });
});

describe("PostgreSQL checkout intents", () => {
  it("reserves, authorizes and stores the transaction of one attempt, then reuses it", async () => {
    await sellableScan("scan-life", "account-life");
    const opened = await repository.openCheckoutIntent(
      draft("intent-life", "account-life", "scan-life"),
    );
    if (opened.status !== "reserved") throw new Error("Missing reservation");
    // A reservation holds no provider answer and no failure: it is a claim on a slot and nothing
    // else, and it is exactly what the caller must authorize before it may call the provider.
    expect(opened.intent).toMatchObject({
      id: "intent-life",
      accountId: "account-life",
      scanId: "scan-life",
      productCode: product,
      provider: "paddle",
      status: "pending",
      providerTransactionId: null,
      errorCode: null,
    });
    const authorized = await repository.authorizeCheckoutIntent(
      "intent-life",
      CHECKOUT_INTENT_ATTEMPT_SECONDS,
    );
    expect(authorized).toMatchObject({ status: "updated", intent: { status: "creating" } });
    const ready = await repository.recordCheckoutIntentReady("intent-life", transactionId("life"));
    expect(ready).toMatchObject({
      status: "updated",
      intent: { status: "ready", providerTransactionId: transactionId("life") },
    });
    // A second click, a concurrent request or a retried purchase all address this same row: it is
    // returned with the transaction already created, never carried forward a second time.
    for (const id of ["intent-life-again", "intent-life-third"])
      expect(
        await repository.openCheckoutIntent(draft(id, "account-life", "scan-life")),
      ).toMatchObject({
        status: "reusable",
        intent: { id: "intent-life", providerTransactionId: transactionId("life") },
      });
    expect((await admin.query("SELECT count(*)::int AS n FROM checkout_intents")).rows[0]?.n).toBe(
      1,
    );
  });

  it("hides a foreign or unknown scan, and refuses to sell a scan with no report", async () => {
    await sellableScan("scan-mine", "account-mine");
    await sellableScan("scan-theirs", "account-theirs");
    await account("account-mine");
    // A scan nobody claimed exists, but belongs to no account a purchase could be stored for.
    await repository.createJob(job("scan-anonymous", undefined, scopeOf("scan-anonymous")));
    // A scan that is this account's and is not finished yet: there is nothing to unlock.
    await repository.createJob(job("scan-running", undefined, scopeOf("scan-running")));
    await repository.claimAnonymousScan({
      scanId: "scan-running",
      clientScopeHash: scopeOf("scan-running"),
      accountId: "account-mine",
    });
    for (const [accountId, scanId] of [
      ["account-mine", "scan-theirs"],
      ["account-theirs", "scan-mine"],
      ["account-mine", "scan-anonymous"],
      ["account-mine", "scan-unknown"],
    ] as const)
      expect(
        await repository.openCheckoutIntent(draft(`intent-${scanId}`, accountId, scanId)),
      ).toEqual({ status: "not_found" });
    expect(
      await repository.openCheckoutIntent(draft("intent-running", "account-mine", "scan-running")),
    ).toEqual({ status: "not_sellable" });
  });

  it("answers a repeated request while the attempt is live, and reuses it once it is payable", async () => {
    await sellableScan("scan-repeat", "account-repeat");
    const opened = await repository.openCheckoutIntent(
      draft("intent-repeat", "account-repeat", "scan-repeat"),
    );
    if (opened.status !== "reserved") throw new Error("Missing reservation");
    // A double click that arrives while the first attempt is still working starts no second one.
    expect(
      await repository.openCheckoutIntent(
        draft("intent-repeat-two", "account-repeat", "scan-repeat"),
      ),
    ).toEqual({ status: "in_progress" });
    // A reservation that ran out of time holds no provider answer, so the next request takes the
    // same row over instead of leaving the account without a way to buy the report.
    await closeWindow("intent-repeat");
    expect(
      await repository.openCheckoutIntent(
        draft("intent-repeat-three", "account-repeat", "scan-repeat"),
      ),
    ).toMatchObject({ status: "reserved", intent: { id: "intent-repeat", status: "pending" } });
    // Once authorized the attempt is the one working again, and only one of them may be.
    expect(
      await repository.authorizeCheckoutIntent("intent-repeat", CHECKOUT_INTENT_ATTEMPT_SECONDS),
    ).toMatchObject({ status: "updated", intent: { status: "creating" } });
    expect(
      await repository.openCheckoutIntent(
        draft("intent-repeat-four", "account-repeat", "scan-repeat"),
      ),
    ).toEqual({ status: "in_progress" });
    // And once it holds a transaction there is nothing left to create: the same row is handed back
    // with its identifier, which is the only thing a checkout would need to open.
    const stored = await repository.recordCheckoutIntentReady(
      "intent-repeat",
      transactionId("repeat"),
    );
    if (stored.status !== "updated") throw new Error("Missing ready state");
    expect(
      await repository.openCheckoutIntent(
        draft("intent-repeat-five", "account-repeat", "scan-repeat"),
      ),
    ).toMatchObject({
      status: "reusable",
      intent: { id: "intent-repeat", providerTransactionId: transactionId("repeat") },
    });
    expect((await admin.query("SELECT count(*)::int AS n FROM checkout_intents")).rows[0]?.n).toBe(
      1,
    );
  });

  it("closes an authorization that outlived its window as ambiguous and never retries it", async () => {
    await sellableScan("scan-ambiguous", "account-ambiguous");
    const opened = await repository.openCheckoutIntent(
      draft("intent-ambiguous", "account-ambiguous", "scan-ambiguous"),
    );
    if (opened.status !== "reserved") throw new Error("Missing reservation");
    await repository.authorizeCheckoutIntent("intent-ambiguous", CHECKOUT_INTENT_ATTEMPT_SECONDS);
    // An authorization may have reached the provider, so a window that closes on it closes for
    // good: this build cannot tell a refused call from one that created a transaction.
    await closeWindow("intent-ambiguous");
    const ambiguous = await repository.openCheckoutIntent(
      draft("intent-ambiguous-again", "account-ambiguous", "scan-ambiguous"),
    );
    expect(ambiguous).toMatchObject({
      status: "ambiguous",
      intent: { id: "intent-ambiguous", status: "failed", errorCode: "ambiguous_creation" },
    });
    // Sticky: it stays closed however many times it is asked about.
    expect(
      await repository.openCheckoutIntent(
        draft("intent-ambiguous-third", "account-ambiguous", "scan-ambiguous"),
      ),
    ).toMatchObject({ status: "ambiguous" });
    // And it is not a state the repository can restart, whatever the clock now says.
    await expect(
      repository.authorizeCheckoutIntent("intent-ambiguous", CHECKOUT_INTENT_ATTEMPT_SECONDS),
    ).resolves.toEqual({ status: "invalid_state" });
    expect(
      (
        await admin.query("SELECT status, error_code FROM checkout_intents WHERE id = $1", [
          "intent-ambiguous",
        ])
      ).rows[0],
    ).toEqual({ status: "failed", error_code: "ambiguous_creation" });
  });

  it("answers a state a transition may not leave, and unknown attempts, without inventing a row", async () => {
    await sellableScan("scan-states", "account-states");
    const opened = await repository.openCheckoutIntent(
      draft("intent-states", "account-states", "scan-states"),
    );
    if (opened.status !== "reserved") throw new Error("Missing reservation");
    // Nothing may write a provider answer into a reservation, and an unknown attempt is simply
    // not there — never a row created to have something to fail on.
    expect(
      await repository.recordCheckoutIntentReady("intent-states", transactionId("premature")),
    ).toEqual({ status: "invalid_state" });
    expect(await repository.failCheckoutIntent("intent-states", "ambiguous_creation")).toEqual({
      status: "invalid_state",
    });
    expect(
      await repository.authorizeCheckoutIntent("intent-absent", CHECKOUT_INTENT_ATTEMPT_SECONDS),
    ).toEqual({ status: "not_found" });
    expect(
      await repository.recordCheckoutIntentReady("intent-absent", transactionId("absent")),
    ).toEqual({ status: "not_found" });
    expect(await repository.failCheckoutIntent("intent-absent", "provider_rejected")).toEqual({
      status: "not_found",
    });
    // A refusal that provably created nothing leaves the attempt retryable: the row keeps its slot
    // and names the reason, and no transaction identifier was ever written into it.
    await repository.authorizeCheckoutIntent("intent-states", CHECKOUT_INTENT_ATTEMPT_SECONDS);
    expect(await repository.failCheckoutIntent("intent-states", "provider_rejected")).toMatchObject(
      {
        status: "updated",
        intent: { status: "failed", errorCode: "provider_rejected", providerTransactionId: null },
      },
    );
    expect(
      await repository.openCheckoutIntent(
        draft("intent-states-again", "account-states", "scan-states"),
      ),
    ).toMatchObject({ status: "reserved", intent: { id: "intent-states", status: "failed" } });
    expect(
      await repository.authorizeCheckoutIntent("intent-states", CHECKOUT_INTENT_ATTEMPT_SECONDS),
    ).toMatchObject({ status: "updated", intent: { status: "creating", errorCode: null } });
  });

  it("lets exactly one of two simultaneous requests reserve the attempt", async () => {
    await sellableScan("scan-race", "account-race");
    const secondPool = sandbox.createPool();
    try {
      const second = createPostgresScanRepository(secondPool, { originLease: { cooldownMs: 0 } });
      // Two real pools, two transactions, one slot: the reuse key decides the race, so the loser
      // observes the attempt that is already in flight instead of buying the report twice.
      const outcomes = await Promise.all([
        repository.openCheckoutIntent(draft("intent-race-one", "account-race", "scan-race")),
        second.openCheckoutIntent(draft("intent-race-two", "account-race", "scan-race")),
      ]);
      expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(["in_progress", "reserved"]);
      const winner = outcomes.find((outcome) => outcome.status === "reserved");
      if (winner?.status !== "reserved") throw new Error("Missing winner");
      const rows = await admin.query<{ id: string }>("SELECT id FROM checkout_intents");
      expect(rows.rows).toEqual([{ id: winner.intent.id }]);
      // Only the winner's attempt exists, so only one of the two authorizations can move it; the
      // other observes a state the transition may not leave.
      const authorized = await Promise.all([
        repository.authorizeCheckoutIntent(winner.intent.id, CHECKOUT_INTENT_ATTEMPT_SECONDS),
        second.authorizeCheckoutIntent(winner.intent.id, CHECKOUT_INTENT_ATTEMPT_SECONDS),
      ]);
      expect(authorized.map((outcome) => outcome.status).sort()).toEqual([
        "invalid_state",
        "updated",
      ]);
    } finally {
      await secondPool.end();
      expect(secondPool.totalCount).toBe(0);
    }
  });
});

describe("PostgreSQL checkout completion from a verified notification", () => {
  it("grants the report, finishes the attempt and records the event, all at once", async () => {
    await sellableScan("scan-grant", "account-grant");
    const transaction = await readyIntent("intent-grant", "account-grant", "scan-grant", "grant");
    const request = completion({ transactionId: transaction });
    const result = await repository.completeCheckoutFromWebhook(request);
    if (result.status !== "granted") throw new Error("Missing grant");
    expect(result.entitlement).toMatchObject({
      id: "entitlement-grant",
      accountId: "account-grant",
      scanId: "scan-grant",
      productCode: product,
      state: "active",
      provider: "paddle",
      externalReference: transaction,
      revokedAt: null,
      expiresAt: request.expiresAt,
    });
    // The attempt is finished by the grant, never the other way round.
    expect(
      (
        await admin.query(
          "SELECT status, provider_transaction_id FROM checkout_intents WHERE id = $1",
          ["intent-grant"],
        )
      ).rows[0],
    ).toEqual({ status: "completed", provider_transaction_id: transaction });
    // The inbox holds the decision and the six facts of the event, and nothing else: no body, no
    // address, no customer, no payment detail. This is the whole row.
    const inbox = await admin.query<Record<string, unknown>>(
      "SELECT * FROM paddle_webhook_events WHERE provider = 'paddle' AND event_id = $1",
      [eventId("grant")],
    );
    expect(Object.keys(inbox.rows[0] ?? {}).sort()).toEqual([
      "event_id",
      "event_type",
      "occurred_at",
      "payload_sha256",
      "processed_at",
      "provider",
      "received_at",
      "result_code",
      "status",
    ]);
    expect(inbox.rows[0]).toMatchObject({
      provider: "paddle",
      event_id: eventId("grant"),
      event_type: "transaction.completed",
      payload_sha256: digestOf("grant"),
      status: "processed",
      result_code: "granted",
    });
    expect(JSON.stringify(inbox.rows[0])).not.toContain("@");

    // A replay of the exact same notification is answered by what was already concluded.
    expect(await repository.completeCheckoutFromWebhook(request)).toEqual({
      status: "duplicate",
      code: "granted",
    });
    // A second notification naming the same transaction finds the row the first one wrote.
    const retried = completion({
      transactionId: transaction,
      event: storedEvent("grant-retried"),
      entitlementId: "entitlement-grant-retried",
    });
    expect(await repository.completeCheckoutFromWebhook(retried)).toMatchObject({
      status: "already_granted",
      entitlement: { id: "entitlement-grant" },
    });
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM report_entitlements")).rows[0]?.n,
    ).toBe(1);
    expect(
      (await admin.query("SELECT status, result_code FROM paddle_webhook_events ORDER BY event_id"))
        .rows,
    ).toEqual([
      { status: "processed", result_code: "granted" },
      { status: "processed", result_code: "already_granted" },
    ]);
    // The entitlement is the only access this transaction can ever buy, and it is readable by the
    // account that owns the scan — and by nobody else.
    expect(await repository.findEntitlement("account-grant", "scan-grant", product)).toEqual(
      result.entitlement,
    );
  });

  it("grants once when two notifications for the same payment arrive together", async () => {
    await sellableScan("scan-parallel", "account-parallel");
    const transaction = await readyIntent(
      "intent-parallel",
      "account-parallel",
      "scan-parallel",
      "parallel",
    );
    const secondPool = sandbox.createPool();
    try {
      const second = createPostgresScanRepository(secondPool, { originLease: { cooldownMs: 0 } });
      // Two deliveries of the same payment, on two connections: the provider retried while the
      // first was still being handled. The winner locks the attempt; the loser waits on that lock,
      // reads the committed conclusion and finds the entitlement the winner already wrote.
      const outcomes = await Promise.all([
        repository.completeCheckoutFromWebhook(
          completion({
            transactionId: transaction,
            intentId: "intent-parallel",
            event: storedEvent("parallel-one"),
            entitlementId: "entitlement-parallel-one",
          }),
        ),
        second.completeCheckoutFromWebhook(
          completion({
            transactionId: transaction,
            intentId: "intent-parallel",
            event: storedEvent("parallel-two"),
            entitlementId: "entitlement-parallel-two",
          }),
        ),
      ]);
      expect(outcomes.map((outcome) => outcome.status).sort()).toEqual([
        "already_granted",
        "granted",
      ]);
      const granted = outcomes.find((outcome) => outcome.status === "granted");
      const existing = outcomes.find((outcome) => outcome.status === "already_granted");
      if (granted?.status !== "granted" || existing?.status !== "already_granted")
        throw new Error("Missing grant pair");
      // One access, whichever notification wrote it: the second one names the first one's row.
      expect(existing.entitlement.id).toBe(granted.entitlement.id);
      expect(
        (await admin.query("SELECT count(*)::int AS n FROM report_entitlements")).rows[0]?.n,
      ).toBe(1);
      expect(
        (
          await admin.query(
            "SELECT status, result_code FROM paddle_webhook_events ORDER BY event_id",
          )
        ).rows,
      ).toEqual([
        { status: "processed", result_code: "already_granted" },
        { status: "processed", result_code: "granted" },
      ]);
    } finally {
      await secondPool.end();
      expect(secondPool.totalCount).toBe(0);
    }
  });

  it("records a payment that may never unlock anything, and stays out of the way", async () => {
    await sellableScan("scan-rejected", "account-rejected");
    const transaction = await readyIntent(
      "intent-rejected",
      "account-rejected",
      "scan-rejected",
      "rejected",
    );
    // The payload's conclusion is decided before any row is read, and a payment that is not this
    // catalogue's is recorded as understood and deliberately not acted on.
    expect(
      await repository.completeCheckoutFromWebhook(
        completion({
          transactionId: transaction,
          intentId: "intent-rejected",
          verdict: { status: "rejected", code: "amount_mismatch" },
        }),
      ),
    ).toEqual({ status: "ignored", code: "amount_mismatch" });
    expect(
      (
        await admin.query(
          "SELECT status, result_code FROM paddle_webhook_events WHERE event_id = $1",
          [eventId("grant")],
        )
      ).rows[0],
    ).toEqual({ status: "ignored", result_code: "amount_mismatch" });
    // Nothing was granted and nothing moved: the attempt still holds its transaction, waiting for
    // a notification that does describe a purchase of this product.
    expect(
      (await admin.query("SELECT status FROM checkout_intents WHERE id = $1", ["intent-rejected"]))
        .rows[0],
    ).toEqual({ status: "ready" });
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM report_entitlements")).rows[0]?.n,
    ).toBe(0);
  });

  it("refuses a notification that does not match the stored attempt, and grants nothing", async () => {
    await sellableScan("scan-mismatch", "account-mismatch");
    await sellableScan("scan-mismatch-other", "account-mismatch");
    const transaction = await readyIntent(
      "intent-mismatch",
      "account-mismatch",
      "scan-mismatch",
      "mismatch",
    );
    // Another attempt of this deployment already holds the transaction the payload may name.
    await readyIntent(
      "intent-mismatch-other",
      "account-mismatch",
      "scan-mismatch-other",
      "mismatch-other",
    );
    const cases: [string, Partial<CheckoutCompletionRequest>, string][] = [
      // The payload names an attempt this deployment does not have, and a transaction nobody stored.
      [
        "unknown",
        { intentId: "intent-absent", transactionId: transactionId("nobody") },
        "unknown_transaction",
      ],
      // The custom data names an attempt we do not have, but the transaction is another's.
      [
        "foreign-transaction",
        { intentId: "intent-absent", transactionId: transactionId("mismatch-other") },
        "intent_conflict",
      ],
      // The stored attempt exists and holds a different transaction than the one paid.
      ["other-transaction", { transactionId: transactionId("somebody-else") }, "intent_conflict"],
      // A product this deployment does not sell, or one this attempt was not written for.
      [
        "other-product",
        { transactionId: transaction, productCode: otherProduct },
        "product_mismatch",
      ],
    ];
    for (const [tag, overrides, code] of cases)
      expect(
        await repository.completeCheckoutFromWebhook(
          completion({
            transactionId: transaction,
            intentId: "intent-mismatch",
            event: storedEvent(tag),
            ...overrides,
          }),
        ),
        tag,
      ).toEqual({ status: "ignored", code });
    // Ownership is re-read from the scan, never trusted to the attempt: an account that no longer
    // owns the scan is granted nothing by the transaction it once started.
    await admin.query("ALTER TABLE scan_jobs DISABLE TRIGGER scan_job_transition");
    try {
      await admin.query("UPDATE scan_jobs SET account_id = NULL WHERE id = $1", ["scan-mismatch"]);
    } finally {
      await admin.query("ALTER TABLE scan_jobs ENABLE TRIGGER scan_job_transition");
    }
    expect(
      await repository.completeCheckoutFromWebhook(
        completion({
          transactionId: transaction,
          intentId: "intent-mismatch",
          event: storedEvent("lost-ownership"),
        }),
      ),
    ).toEqual({ status: "ignored", code: "product_mismatch" });
    expect(
      (await admin.query("SELECT status FROM checkout_intents WHERE id = $1", ["intent-mismatch"]))
        .rows[0],
    ).toEqual({ status: "ready" });
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM report_entitlements")).rows[0]?.n,
    ).toBe(0);
  });

  it("defers while the attempt may still be storing its transaction, and stores nothing while it does", async () => {
    await sellableScan("scan-deferred", "account-deferred");
    const opened = await repository.openCheckoutIntent(
      draft("intent-deferred", "account-deferred", "scan-deferred"),
    );
    if (opened.status !== "reserved") throw new Error("Missing reservation");
    await repository.authorizeCheckoutIntent("intent-deferred", CHECKOUT_INTENT_ATTEMPT_SECONDS);
    // The caller committed to the provider but has not stored an answer yet. This notification is
    // not recorded at all, so the provider's own retry starts from a clean slate.
    const request = completion({
      transactionId: transactionId("deferred"),
      intentId: "intent-deferred",
    });
    expect(await repository.completeCheckoutFromWebhook(request)).toEqual({
      status: "deferred",
      code: "intent_not_grantable",
    });
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM paddle_webhook_events")).rows[0]?.n,
    ).toBe(0);
    // Once the window is over the attempt can never be granted by this build, and the same event
    // is now recorded — as an event that was understood and changed nothing.
    await closeWindow("intent-deferred");
    expect(await repository.completeCheckoutFromWebhook(request)).toEqual({
      status: "ignored",
      code: "intent_not_grantable",
    });
    expect(
      (
        await admin.query(
          "SELECT status, result_code FROM paddle_webhook_events WHERE event_id = $1",
          [eventId("grant")],
        )
      ).rows[0],
    ).toEqual({ status: "ignored", result_code: "intent_not_grantable" });
    expect(
      (await admin.query("SELECT status FROM checkout_intents WHERE id = $1", ["intent-deferred"]))
        .rows[0],
    ).toEqual({ status: "creating" });
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM report_entitlements")).rows[0]?.n,
    ).toBe(0);
  });

  it("rolls the whole completion back when the grant fails inside it", async () => {
    await sellableScan("scan-rollback", "account-rollback");
    // Another purchase already owns the identifier this grant would be written with: the insert
    // collides on the primary key, which is a real error raised by the database mid-transaction.
    await sellableScan("scan-rollback-other", "account-rollback-other");
    const existing = await repository.grantEntitlement("entitlement-collision", {
      accountId: "account-rollback-other",
      scanId: "scan-rollback-other",
      productCode: otherProduct,
      provider: "paddle",
      externalReference: transactionId("rollback-other"),
    });
    if (existing.status !== "granted") throw new Error("Missing collision grant");
    const transaction = await readyIntent(
      "intent-rollback",
      "account-rollback",
      "scan-rollback",
      "rollback",
    );
    await expect(
      repository.completeCheckoutFromWebhook(
        completion({
          transactionId: transaction,
          intentId: "intent-rollback",
          entitlementId: "entitlement-collision",
        }),
      ),
    ).rejects.toThrow(/^Database operation failed$/);
    // The event was not recorded, so the provider's retry is not silently swallowed...
    expect(
      (await admin.query("SELECT count(*)::int AS n FROM paddle_webhook_events")).rows[0]?.n,
    ).toBe(0);
    // ...the attempt still holds its transaction and is still grantable...
    expect(
      (
        await admin.query(
          "SELECT status, provider_transaction_id FROM checkout_intents WHERE id = $1",
          ["intent-rollback"],
        )
      ).rows[0],
    ).toEqual({ status: "ready", provider_transaction_id: transaction });
    // ...nothing was granted to the buyer, and the unrelated purchase is untouched.
    expect(
      await repository.findEntitlement("account-rollback", "scan-rollback", product),
    ).toBeNull();
    expect(
      await repository.findEntitlement(
        "account-rollback-other",
        "scan-rollback-other",
        otherProduct,
      ),
    ).toEqual(existing.entitlement);
    // With a free identifier the same notification completes normally: the failure was the row's,
    // not the notification's.
    expect(
      await repository.completeCheckoutFromWebhook(
        completion({
          transactionId: transaction,
          intentId: "intent-rollback",
          entitlementId: "entitlement-retried",
        }),
      ),
    ).toMatchObject({ status: "granted", entitlement: { id: "entitlement-retried" } });
  });
});

describe("PostgreSQL checkout intents and the retention sweep", () => {
  const base: ScanRetentionConfig = {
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

  it("holds a scan whose attempt is live, and removes the attempt before the scan once it is not", async () => {
    await sellableScan("scan-swept", "account-swept", hoursAgo(48));
    const opened = await repository.openCheckoutIntent(
      draft("intent-swept", "account-swept", "scan-swept"),
    );
    if (opened.status !== "reserved") throw new Error("Missing reservation");
    // A live attempt protects the scan it belongs to: deleting the scan would erase the very
    // report the payment is being made for.
    expect(await runScanRetention(admin, base)).toMatchObject({
      jobCandidates: 0,
      intentCandidates: 0,
    });
    expect(await repository.findJob("scan-swept")).not.toBeNull();
    // A closed one protects nothing, and the sweep removes it in the same transaction and before
    // the scan it references: the reference is a RESTRICT key, so the order is not optional.
    await closeWindow("intent-swept");
    const swept = await runScanRetention(admin, base);
    expect(swept).toMatchObject({ jobCandidates: 1, intentCandidates: 1 });
    expect(await repository.findJob("scan-swept")).toBeNull();
    expect((await admin.query("SELECT count(*)::int AS n FROM checkout_intents")).rows[0]?.n).toBe(
      0,
    );
  });
});

describe("PostgreSQL checkout references", () => {
  it("restricts deletion of an account or a scan that still carries an attempt", async () => {
    const foreignKeys = await admin.query<{ target: string; onDelete: string }>(
      `SELECT confrelid::regclass::text AS target, confdeltype AS "onDelete"
         FROM pg_constraint
        WHERE conrelid = 'checkout_intents'::regclass AND contype = 'f'
        ORDER BY 1`,
    );
    // Both keys are RESTRICT: deleting an account or a scan can neither erase nor orphan a
    // purchase attempt, whatever it had concluded.
    expect(foreignKeys.rows).toEqual([
      { target: "accounts", onDelete: "r" },
      { target: "scan_jobs", onDelete: "r" },
    ]);
    await sellableScan("scan-restrict", "account-restrict");
    const transaction = await readyIntent(
      "intent-restrict",
      "account-restrict",
      "scan-restrict",
      "restrict",
    );
    // RESTRICT answers with 23001 (a NO ACTION key would answer 23503), naming the key that held.
    await expect(
      admin.query("DELETE FROM scan_jobs WHERE id = $1", ["scan-restrict"]),
    ).rejects.toMatchObject({
      code: "23001",
      constraint: "checkout_intents_scan_id_fkey",
    });
    // An account is referenced by more than one RESTRICT key, so only the refusal is named here.
    await expect(
      admin.query("DELETE FROM accounts WHERE id = $1", ["account-restrict"]),
    ).rejects.toMatchObject({ code: "23001" });
    // Nothing cascaded away: the account, the scan and its attempt all remain.
    expect((await admin.query("SELECT count(*)::int AS n FROM accounts")).rows[0]?.n).toBe(1);
    expect(await repository.findJob("scan-restrict")).not.toBeNull();
    expect(
      (
        await admin.query(
          "SELECT status, provider_transaction_id FROM checkout_intents WHERE id = $1",
          ["intent-restrict"],
        )
      ).rows[0],
    ).toEqual({ status: "ready", provider_transaction_id: transaction });
  });
});
