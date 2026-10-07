import { createHash, randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  checkScanDatabaseReadiness,
  createPostgresPool,
  createPostgresScanRepository,
} from "@site-compliance/database/postgres";
import { migrate } from "@site-compliance/database/migrations";
import {
  createScanApplication,
  ScanExecutionError,
} from "@site-compliance/scanner-core/application";
import {
  EMAIL_CODE_AUTH_PROVIDER,
  MIGRATION_EXPECTATIONS,
  parseTestDatabaseEnv,
} from "@site-compliance/shared";
import type { ScanApiPoolEntry } from "../lib/scan-api/compose";
import { createSharedScanApiComposition } from "../lib/scan-api/compose";
import { SCAN_CLIENT_COOKIE_NAME } from "../lib/scan-api/scan-api";
import { createAuthApiHandlers } from "../lib/auth/auth-api";
import type { AuthApiHandlers } from "../lib/auth/auth-api";
import { createAuthGate } from "../lib/auth/composition";
import { createCapturingEmailSender } from "../lib/auth/email-sender";
import type { CapturingEmailSender } from "../lib/auth/email-sender";

/**
 * The whole authentication layer over the real PostgreSQL of the test environment: the pinned
 * library, its own adapter, the shared pool of the process and migration 011. The suite owns an
 * isolated schema of the dedicated test database (created and dropped here), so it never touches
 * a public object, and it sends nothing: the injected capturing adapter is the only delivery.
 *
 * Without the dedicated test database nothing here runs; the offline suites cover the same flows
 * against the library's in-memory adapter.
 */
const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL);

const SECRET = "9f2c7a41d6b03e58a7c14f9d2b60e83a7c14f9d2b60e83a5";
const PUBLIC_URL = "https://app.example.com";
const EMAIL = "person@example.com";
const CLIENT_TOKEN = "A".repeat(43);
const TIME_MS = Date.parse("2026-10-06T09:00:00.000Z");
const COOLDOWN_MS = 60_000;

type Pool = ReturnType<typeof createPostgresPool>;

describe.skipIf(!hasTestDatabase)("authentication over real PostgreSQL", () => {
  let adminPool: Pool | undefined;
  let pool: Pool | undefined;
  let schema = "";
  let entry: ScanApiPoolEntry | undefined;
  let composition: ReturnType<typeof createSharedScanApiComposition> | undefined;
  let sender: CapturingEmailSender;
  let handlers: AuthApiHandlers;
  let entryCreations = 0;
  let clockMs = TIME_MS;

  const advance = (ms: number) => {
    clockMs += ms;
  };

  /** The one pool every statement of this file uses; it exists from beforeAll on. */
  function poolOrThrow(): Pool {
    if (!pool) throw new Error("The isolated schema is not initialized");
    return pool;
  }

  /** Counts rows of one of the tables this file names as a literal; never a caller-supplied name. */
  async function countRows(table: string): Promise<number> {
    const result = await poolOrThrow().query<{ n: number }>(
      `SELECT count(*)::int AS n FROM ${table}`,
    );
    return result.rows[0]?.n ?? -1;
  }

  function post(
    body: unknown,
    options: { readonly cookie?: string; readonly origin?: string } = {},
  ): Request {
    const headers = new Headers({
      origin: options.origin ?? PUBLIC_URL,
      "content-type": "application/json",
    });
    if (options.cookie !== undefined) headers.set("cookie", options.cookie);
    return new Request(`${PUBLIC_URL}/api/v1/auth`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  }

  function get(cookie?: string): Request {
    const headers = new Headers();
    if (cookie !== undefined) headers.set("cookie", cookie);
    return new Request(`${PUBLIC_URL}/api/v1/auth/session`, { headers });
  }

  async function readStatus(cookie?: string): Promise<unknown> {
    const response = await handlers.readSession(get(cookie));
    return ((await response.json()) as { status?: unknown }).status;
  }

  /** Requests a code and returns it, as the capturing sender received it. */
  async function requestCode(email = EMAIL): Promise<string> {
    const response = await handlers.requestCode(post({ email }));
    expect(response.status).toBe(202);
    const message = sender.captured().at(-1);
    if (message === undefined) throw new Error("No authentication message was captured");
    return message.code;
  }

  async function verify(code: string, email = EMAIL): Promise<Response> {
    return handlers.verifyCode(post({ email, code }));
  }

  /** The session cookie line, whichever security prefix the deployment uses. */
  function sessionCookieOf(response: Response): string {
    const line = response.headers.getSetCookie().find((value) => value.includes("session_token="));
    if (line === undefined) throw new Error("No session cookie was set");
    return line.split(";")[0] ?? "";
  }

  async function signIn(
    email = EMAIL,
  ): Promise<{ readonly cookie: string; readonly userId: string }> {
    const code = await requestCode(email);
    const response = await verify(code, email);
    expect(response.status).toBe(200);
    const users = await poolOrThrow().query<{ id: string }>(
      'SELECT id FROM auth_users ORDER BY "createdAt" DESC, id DESC LIMIT 1',
    );
    return { cookie: sessionCookieOf(response), userId: String(users.rows[0]?.id) };
  }

  beforeAll(async () => {
    const testConfig = parseTestDatabaseEnv(process.env);
    schema = `auth_test_${randomUUID().replaceAll("-", "")}`;
    adminPool = createPostgresPool({
      DATABASE_URL: testConfig.DATABASE_URL,
      DATABASE_SSL: testConfig.DATABASE_SSL,
    });
    try {
      // No IF NOT EXISTS: cleanup is authorized only by a creation this run performed.
      await adminPool.query(`CREATE SCHEMA ${schema}`);
      pool = createPostgresPool({ DATABASE_URL: testConfig.DATABASE_URL, DATABASE_SSL: "disable" });
      // Set before the first connection: the production factory pins the public schema, and this
      // suite scopes exactly one pool to its own, as the database package's sandbox does.
      pool.options.options = `-c search_path=${schema}`;
      // Explicit and manual: nothing in this project applies migrations at import, build or runtime.
      await migrate(pool);
      const repository = createPostgresScanRepository(pool, { leaseMs: 120_000 });
      const application = createScanApplication({
        repository,
        executor: {
          async execute() {
            throw new ScanExecutionError("internal_error");
          },
        },
        id: randomUUID,
        claimToken: randomUUID,
        clock: () => new Date().toISOString(),
      });
      // The same entry the production factory builds, over the pool of this schema.
      entry = {
        application: {
          submit: (input) => application.submit(input),
          readStatus: (principal, id) => application.readStatus(principal, id),
          readReport: (principal, id) => application.readReport(principal, id),
        },
        pool,
        repository,
        accounts: {
          resolveAccount: (identity) => application.resolveAccount(identity),
          claimAnonymousScan: (input) => application.claimAnonymousScan(input),
        },
        checkReadiness: () => checkScanDatabaseReadiness(poolOrThrow()),
        dispose: async () => undefined,
      };
    } catch (error) {
      await pool?.end().catch(() => undefined);
      await adminPool?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`).catch(() => undefined);
      await adminPool?.end().catch(() => undefined);
      throw error;
    }
  });

  beforeEach(async () => {
    clockMs = TIME_MS;
    entryCreations = 0;
    globalThis.authCompositionState = undefined;
    globalThis.scanApiCompositionState = undefined;
    sender = createCapturingEmailSender();
    composition = createSharedScanApiComposition({
      env: () => ({}),
      createEntry: async () => {
        entryCreations++;
        if (!entry) throw new Error("The isolated schema is not initialized");
        return entry;
      },
    });
    handlers = createAuthApiHandlers(
      createAuthGate({
        env: () => ({
          AUTH_ENABLED: "true",
          AUTH_SECRET: SECRET,
          AUTH_PUBLIC_URL: PUBLIC_URL,
          AUTH_EMAIL_PROVIDER: "none",
          AUTH_CODE_RESEND_COOLDOWN_SECONDS: "60",
          AUTH_RATE_LIMIT_MAX_REQUESTS: "1000",
        }),
        sender,
        logSink: () => undefined,
        now: () => clockMs,
        loadSharedEntry: () => composition?.loadEntry() ?? Promise.resolve(null),
      }),
    );
    await poolOrThrow().query(
      "TRUNCATE auth_sessions, auth_accounts, auth_verifications, auth_users, account_identities, accounts, report_entitlements, scan_jobs, scan_origin_leases",
    );
  });

  afterEach(async () => {
    // The composition is cleared between tests, so each one proves the wiring from the entry up.
    await composition?.dispose();
    composition = undefined;
    globalThis.authCompositionState = undefined;
    globalThis.scanApiCompositionState = undefined;
  });

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    try {
      // Only the schema this run created is dropped, and it is dropped from outside itself.
      await adminPool?.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    } finally {
      await adminPool?.end().catch(() => undefined);
    }
  });

  it("applies migration 011 idempotently, with the declared checksums and history", async () => {
    const history = await poolOrThrow().query<{ name: string; checksum: string }>(
      'SELECT name, checksum FROM schema_migrations ORDER BY name COLLATE "C"',
    );
    expect(history.rows).toEqual(
      MIGRATION_EXPECTATIONS.map(({ name, checksum }) => ({ name, checksum })),
    );
    // The readiness probe compares exactly this snapshot, so it can only be true when the applied
    // checksums are the declared ones — including 011.
    const entry = await composition?.loadEntry();
    expect(await entry?.checkReadiness()).toBe(true);
    // Applied twice through the same idempotent runner: neither the schema nor the history moves.
    await migrate(poolOrThrow());
    expect(
      (
        await poolOrThrow().query(
          'SELECT name, checksum FROM schema_migrations ORDER BY name COLLATE "C"',
        )
      ).rows,
    ).toEqual(history.rows);
  });

  it("opens one identity, one session and one internal account for two concurrent verifications", async () => {
    const code = await requestCode();
    const [first, second] = await Promise.all([verify(code), verify(code)]);
    // The library consumes the code inside a transaction; the loser is rejected like a wrong code.
    expect([first.status, second.status].sort()).toEqual([200, 400]);
    expect(await countRows("auth_users")).toBe(1);
    expect(await countRows("auth_sessions")).toBe(1);
    expect(await countRows("accounts")).toBe(1);
    expect(await countRows("account_identities")).toBe(1);
    // The subject is the library's own identifier, never the address, and it resolves to the one
    // internal account both verifications produced.
    const identity = await poolOrThrow().query<{
      provider: string;
      subject: string;
      account_id: string;
    }>("SELECT provider, subject, account_id FROM account_identities");
    expect(identity.rows[0]?.provider).toBe(EMAIL_CODE_AUTH_PROVIDER);
    const user = await poolOrThrow().query<{ id: string }>("SELECT id FROM auth_users");
    expect(identity.rows[0]?.subject).toBe(String(user.rows[0]?.id));
    expect(String(identity.rows[0]?.subject)).not.toBe(EMAIL);
    expect(await countRows("scan_jobs")).toBe(0);
  });

  it("keeps one live code per address, stores only its digest and consumes it once", async () => {
    const first = await requestCode();
    advance(COOLDOWN_MS);
    const second = await requestCode();
    expect(second).not.toBe(first);
    // The unique index of migration 011 turns rotation into delete-then-insert: two live codes for
    // one identifier can never coexist, which is what single use requires. The row keeps a digest
    // and the attempt counter, never the code.
    const rows = await poolOrThrow().query<{ identifier: string; value: string }>(
      "SELECT identifier, value FROM auth_verifications",
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]?.identifier).toBe(`sign-in-otp-${EMAIL}`);
    expect(rows.rows[0]?.value).toMatch(/^[A-Za-z0-9_+/=-]{40,}:0$/);
    expect(rows.rows[0]?.value).not.toContain(second);
    expect((await verify(first)).status).toBe(400);
    expect((await verify(second)).status).toBe(200);
    // Consumed: nothing is left to replay.
    expect(await countRows("auth_verifications")).toBe(0);
    expect((await verify(second)).status).toBe(400);
  });

  it("revokes the session server side and refuses an expired row", async () => {
    const session = await signIn();
    expect(await readStatus(session.cookie)).toBe("authenticated");
    expect(await countRows("auth_sessions")).toBe(1);
    const signedOut = await handlers.signOut(post({}, { cookie: session.cookie }));
    expect(signedOut.status).toBe(200);
    expect(await countRows("auth_sessions")).toBe(0);
    expect(await readStatus(session.cookie)).toBe("anonymous");

    advance(COOLDOWN_MS);
    const expired = await signIn();
    await poolOrThrow().query(
      `UPDATE auth_sessions SET "expiresAt" = clock_timestamp() - interval '1 second'`,
    );
    expect(await readStatus(expired.cookie)).toBe("anonymous");
  });

  it("claims an anonymous scan for the verified account, once and idempotently", async () => {
    const entry = (await composition?.loadEntry()) as ScanApiPoolEntry;
    const clientScopeHash = createHash("sha256").update(CLIENT_TOKEN, "utf8").digest("hex");
    const submitted = await entry.application.submit({
      url: "https://example.com/",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "FR" }],
      clientScopeHash,
    });
    if (!submitted.ok) throw new Error("Missing submission");
    const scanId = submitted.value.job.id;
    const proof = `${SCAN_CLIENT_COOKIE_NAME}=${CLIENT_TOKEN}`;
    const owner = await signIn();
    const claim = post({ accountId: "forged" }, { cookie: `${owner.cookie}; ${proof}` });

    expect((await handlers.claimScan(claim, scanId)).status).toBe(200);
    const stored = await poolOrThrow().query<{ account_id: string | null }>(
      "SELECT account_id FROM scan_jobs WHERE id = $1",
      [scanId],
    );
    expect(stored.rows[0]?.account_id).not.toBeNull();
    // The scan row carries the ownership and nothing else: no address, no session token, no code.
    const row = await poolOrThrow().query("SELECT * FROM scan_jobs WHERE id = $1", [scanId]);
    expect(JSON.stringify(row.rows)).not.toContain(EMAIL);
    expect(JSON.stringify(row.rows)).not.toContain(owner.cookie);
    // A repeat reports exactly what the first call reported.
    expect((await handlers.claimScan(claim, scanId)).status).toBe(200);

    // Another account holding the same proof can never take the scan over.
    advance(COOLDOWN_MS);
    const rival = await signIn("rival@example.com");
    expect(
      (await handlers.claimScan(post({}, { cookie: `${rival.cookie}; ${proof}` }), scanId)).status,
    ).toBe(404);
    expect(
      (await poolOrThrow().query("SELECT account_id FROM scan_jobs WHERE id = $1", [scanId]))
        .rows[0]?.account_id,
    ).toBe(stored.rows[0]?.account_id);
  });

  it("serves every request from the one shared pool of the process", async () => {
    const session = await signIn();
    await handlers.readSession(get(session.cookie));
    await handlers.readSession(get());
    // One entry, one pool: the authentication layer never opens a second connection pool.
    expect(entryCreations).toBe(1);
  });
});
