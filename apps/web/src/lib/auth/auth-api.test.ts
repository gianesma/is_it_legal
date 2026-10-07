import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryScanRepository } from "@site-compliance/database";
import {
  createScanApplication,
  ScanExecutionError,
} from "@site-compliance/scanner-core/application";
import { EMAIL_CODE_AUTH_PROVIDER } from "@site-compliance/shared";
import { authProblemV1Schema } from "@site-compliance/shared/auth-api-v1";
import type { AuthProblemCodeV1 } from "@site-compliance/shared/auth-api-v1";
import { memoryAdapter } from "better-auth/adapters/memory";
import type { MemoryDB } from "better-auth/adapters/memory";
import { SCAN_CLIENT_COOKIE_NAME } from "../scan-api/scan-api";
import type { ScanApiRequest } from "../scan-api/scan-api";
import type { ScanApiPoolEntry } from "../scan-api/compose";
import { createAuthApiHandlers } from "./auth-api";
import type { AuthApiHandlers } from "./auth-api";
import { createAuthGate } from "./composition";
import { createCapturingEmailSender } from "./email-sender";
import type { CapturingEmailSender } from "./email-sender";
import type { AuthLogRecord } from "./log";

/** A fixed instant: every injected clock in this suite starts here. */
const TIME = "2026-10-06T09:00:00.000Z";
const TIME_MS = Date.parse(TIME);
const SECRET = "9f2c7a41d6b03e58a7c14f9d2b60e83a7c14f9d2b60e83a5";
const PUBLIC_URL = "https://app.example.com";
const ADMIN_ORIGIN = "https://admin.example.com";
/** 32 random bytes in base64url: exactly the shape of the anonymous scan cookie. */
const CLIENT_TOKEN = "A".repeat(43);
const SESSION_COOKIE = "better-auth.session_token";
const COOLDOWN_MS = 60_000;
const EMAIL = "person@example.com";

type Json = Record<string, unknown>;

interface Harness {
  readonly handlers: AuthApiHandlers;
  readonly sender: CapturingEmailSender;
  readonly logs: AuthLogRecord[];
  readonly db: MemoryDB;
  readonly application: ReturnType<typeof createScanApplication>;
  /** Milliseconds the authentication layer believes have passed. */
  advance(ms: number): void;
  /** The code of the last captured message; fails loudly when nothing was delivered. */
  capturedCode(): string;
}

/**
 * The whole authentication layer over the library's own in-memory adapter, an injected capturing
 * sender, an injected clock and an injected log sink. Nothing here opens a connection, sends a
 * message or reads the real environment.
 */
function harness(overrides: Json = {}): Harness {
  // The library's own adapter keeps one collection per resolved model name, so this object is also
  // the proof that every model was bound to the namespaced table migration 011 created.
  const db: MemoryDB = {
    auth_users: [],
    auth_sessions: [],
    auth_accounts: [],
    auth_verifications: [],
  };
  const repository = createMemoryScanRepository({ clock: () => TIME_MS });
  let ordinal = 0;
  const application = createScanApplication({
    repository,
    executor: {
      async execute() {
        throw new ScanExecutionError("internal_error");
      },
    },
    clock: () => TIME,
    id: () => `generated-${++ordinal}`,
    claimToken: () => `claim-${++ordinal}`,
  });
  const sender = createCapturingEmailSender();
  const logs: AuthLogRecord[] = [];
  let clockMs = TIME_MS;
  const entry: ScanApiPoolEntry = {
    application: {
      submit: (input) => application.submit(input),
      readStatus: (principal, id) => application.readStatus(principal, id),
      readReport: (principal, id) => application.readReport(principal, id),
    },
    // Stands in for the shared pool: the library's own adapter, never a connection. The cast is the
    // price of a fake that is deliberately not a pg Pool.
    pool: memoryAdapter(db) as unknown as ScanApiPoolEntry["pool"],
    repository,
    accounts: {
      resolveAccount: (identity) => application.resolveAccount(identity),
      claimAnonymousScan: (input) => application.claimAnonymousScan(input),
    },
    checkReadiness: async () => true,
    dispose: async () => undefined,
  };
  const gate = createAuthGate({
    env: () => ({
      AUTH_ENABLED: "true",
      AUTH_SECRET: SECRET,
      AUTH_PUBLIC_URL: PUBLIC_URL,
      AUTH_TRUSTED_ORIGINS: ADMIN_ORIGIN,
      AUTH_EMAIL_PROVIDER: "none",
      // The origin budget is shared by every operation of a harness; its own test configures it
      // tightly, while every other flow keeps it wide so it never interferes.
      AUTH_RATE_LIMIT_MAX_REQUESTS: "1000",
      ...overrides,
    }),
    sender,
    logSink: (record) => logs.push(record),
    now: () => clockMs,
    loadSharedEntry: async () => entry,
  });
  return {
    handlers: createAuthApiHandlers(gate),
    sender,
    logs,
    db,
    application,
    advance: (ms) => {
      clockMs += ms;
    },
    capturedCode: () => {
      const last = sender.captured().at(-1);
      if (last === undefined) throw new Error("No authentication message was captured");
      return last.code;
    },
  };
}

interface AuthRequestInit {
  /** `null` sends no Origin header at all; a string sends that one. */
  readonly origin?: string | null;
  readonly cookie?: string;
  readonly body?: unknown;
  readonly contentType?: string | null;
  readonly correlation?: string;
}

function authRequest(init: AuthRequestInit = {}): ScanApiRequest {
  const headers = new Headers();
  if (init.origin !== null) headers.set("origin", init.origin ?? PUBLIC_URL);
  if (init.cookie !== undefined) headers.set("cookie", init.cookie);
  if (init.correlation !== undefined) headers.set("x-correlation-id", init.correlation);
  const contentType = init.contentType === undefined ? "application/json" : init.contentType;
  if (contentType !== null) headers.set("content-type", contentType);
  return {
    headers,
    body: init.body === undefined ? null : new Response(JSON.stringify(init.body)).body,
  };
}

async function bodyOf(response: Response): Promise<Json> {
  return (await response.json()) as Json;
}

/** The session cookie line, whichever security prefix the deployment uses. */
function sessionCookieLine(response: Response): string {
  const line = response.headers
    .getSetCookie()
    .find(
      (value) =>
        value.startsWith(`${SESSION_COOKIE}=`) || value.startsWith(`__Secure-${SESSION_COOKIE}=`),
    );
  if (line === undefined) throw new Error("No session cookie was set");
  return line;
}

function cookieHeaderOf(setCookieLine: string): string {
  return setCookieLine.split(";")[0] ?? "";
}

/** Moves the process clock forward without waiting: only Date is faked, never a timer. */
function travel(msFromNow: number): void {
  const realNow = Date.now();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(realNow + msFromNow);
}

async function expectProblem(
  response: Response,
  status: number,
  code: AuthProblemCodeV1,
): Promise<Json> {
  expect(response.status).toBe(status);
  expect(response.headers.get("content-type")).toBe("application/problem+json");
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await bodyOf(response);
  const parsed = authProblemV1Schema.safeParse(body);
  expect(parsed.success).toBe(true);
  expect(body.code).toBe(code);
  return body;
}

/** Requests a code and verifies it, returning the session cookie of the opened session. */
async function signIn(
  harnessed: Harness,
  email = EMAIL,
): Promise<{ readonly cookie: string; readonly userId: string }> {
  const requested = await harnessed.handlers.requestCode(authRequest({ body: { email } }));
  expect(requested.status).toBe(202);
  const verified = await harnessed.handlers.verifyCode(
    authRequest({ body: { email, code: harnessed.capturedCode() } }),
  );
  expect(verified.status).toBe(200);
  const users = harnessed.db["auth_users"] ?? [];
  const last = users.at(-1) as Json | undefined;
  return {
    cookie: cookieHeaderOf(sessionCookieLine(verified)),
    userId: String(last?.id),
  };
}

/** Anonymously created scan whose proof is the scoped cookie of this test. */
async function anonymousScan(harnessed: Harness): Promise<string> {
  const clientScopeHash = createHash("sha256").update(CLIENT_TOKEN, "utf8").digest("hex");
  const submitted = await harnessed.application.submit({
    url: "https://example.com/",
    operatorCountry: "IT",
    targetMarkets: [{ kind: "country", countryCode: "FR" }],
    clientScopeHash,
  });
  if (!submitted.ok) throw new Error("Missing submission");
  return submitted.value.job.id;
}

beforeEach(() => {
  globalThis.authCompositionState = undefined;
});

afterEach(() => {
  globalThis.authCompositionState = undefined;
  globalThis.scanApiCompositionState = undefined;
  vi.useRealTimers();
});

describe("requesting a code", () => {
  it("answers a new address and an existing one identically", async () => {
    const harnessed = harness();
    const unknown = await harnessed.handlers.requestCode(
      authRequest({ body: { email: "unknown@example.com" } }),
    );
    expect(unknown.status).toBe(202);
    expect(unknown.headers.get("cache-control")).toBe("no-store");
    const unknownBody = await unknown.text();

    // The same address, now that an account exists for it, answers exactly the same bytes.
    await signIn(harnessed, "known@example.com");
    harnessed.advance(COOLDOWN_MS);
    const known = await harnessed.handlers.requestCode(
      authRequest({ body: { email: "known@example.com" } }),
    );
    expect(known.status).toBe(202);
    expect(await known.text()).toBe(unknownBody);
    expect(unknownBody).toBe(JSON.stringify({ apiVersion: "v1", disposition: "accepted" }));
  });

  it("never returns the code or the address in the response", async () => {
    const harnessed = harness();
    const response = await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    const text = await response.text();
    expect(text).not.toContain(EMAIL);
    expect(text).not.toContain(harnessed.capturedCode());
    expect(response.headers.getSetCookie()).toEqual([]);
  });

  it("delivers the code only to the injected sender and stores it hashed", async () => {
    const harnessed = harness();
    await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    const message = harnessed.sender.captured().at(-1);
    expect(message?.recipient).toBe(EMAIL);
    expect(message?.code).toMatch(/^[0-9]{6}$/);
    expect(message?.expiresAt).toBe(new Date(TIME_MS + 600_000).toISOString());
    // The identifier is the library's own, secret-keyed per delivery: not the address itself.
    expect(message?.idempotencyKey).toMatch(/^[0-9a-f]{64}$/);
    expect(message?.idempotencyKey).not.toContain(EMAIL);

    const rows = (harnessed.db["auth_verifications"] ?? []) as Json[];
    expect(rows).toHaveLength(1);
    const value = String(rows[0]?.value);
    expect(value).toMatch(/^[A-Za-z0-9_+/=-]{40,}:0$/);
    expect(value).not.toContain(harnessed.capturedCode());
    expect(rows[0]?.identifier).toBe(`sign-in-otp-${EMAIL}`);
  });

  it("refuses a second code inside the cooldown and delivers nothing", async () => {
    const harnessed = harness();
    await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    const denied = await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    await expectProblem(denied, 429, "rate_limited");
    // How long to wait is a transport matter: it travels in the header, not in the problem body.
    expect(denied.headers.get("retry-after")).toBe("60");
    expect(harnessed.sender.captured()).toHaveLength(1);
    // The cooldown is per recipient: another address is unaffected by it.
    const other = await harnessed.handlers.requestCode(
      authRequest({ body: { email: "other@example.com" } }),
    );
    expect(other.status).toBe(202);
  });

  it("enforces the per-recipient window ceiling", async () => {
    const harnessed = harness({
      AUTH_CODE_RECIPIENT_MAX_PER_WINDOW: "2",
      AUTH_CODE_RECIPIENT_WINDOW_SECONDS: "600",
    });
    for (let sent = 0; sent < 2; sent += 1) {
      expect(
        (await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }))).status,
      ).toBe(202);
      // Past the cooldown, so only the ceiling over the window can refuse the next one.
      harnessed.advance(COOLDOWN_MS);
    }
    await expectProblem(
      await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } })),
      429,
      "rate_limited",
    );
    expect(harnessed.sender.captured()).toHaveLength(2);
  });

  it("bounds one origin without letting it exhaust another", async () => {
    const harnessed = harness({ AUTH_RATE_LIMIT_MAX_REQUESTS: "1" });
    // A fresh address every time, so only the origin budget can deny: the per-recipient budget never
    // sees the same mailbox twice.
    const body = { email: "a@example.com" };
    expect((await harnessed.handlers.requestCode(authRequest({ body }))).status).toBe(202);
    const denied = await harnessed.handlers.requestCode(
      authRequest({ body: { email: "b@example.com" } }),
    );
    await expectProblem(denied, 429, "rate_limited");
    const retryAfter = Number(denied.headers.get("retry-after"));
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(3600);
    // A refused request delivers nothing.
    expect(harnessed.sender.captured()).toHaveLength(1);
    // Every origin has a budget of its own: one deployment's traffic cannot silence another's.
    expect(
      (
        await harnessed.handlers.requestCode(
          authRequest({ body: { email: "c@example.com" }, origin: ADMIN_ORIGIN }),
        )
      ).status,
    ).toBe(202);
    expect(harnessed.sender.captured()).toHaveLength(2);
  });

  it("answers the same generic accepted response when the sender fails", async () => {
    const harnessed = harness();
    harnessed.sender.sendAuthenticationCode = async () => {
      throw new Error(`smtp refused ${EMAIL}`);
    };
    const response = await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    expect(response.status).toBe(202);
    expect(await bodyOf(response)).toEqual({ apiVersion: "v1", disposition: "accepted" });
  });

  it("refuses a mutating request from a foreign, absent or unknown origin", async () => {
    const harnessed = harness();
    const request = { body: { email: EMAIL } } as const;
    await expectProblem(
      await harnessed.handlers.requestCode(
        authRequest({ ...request, origin: "https://evil.test" }),
      ),
      403,
      "forbidden",
    );
    await expectProblem(
      await harnessed.handlers.requestCode(authRequest({ ...request, origin: null })),
      403,
      "forbidden",
    );
    expect(harnessed.sender.captured()).toEqual([]);
    // An origin declared as trusted is served, exactly like the public one.
    expect(
      (await harnessed.handlers.requestCode(authRequest({ ...request, origin: ADMIN_ORIGIN })))
        .status,
    ).toBe(202);
  });

  it("refuses a malformed body, a wrong content type and an oversized body", async () => {
    const harnessed = harness();
    await expectProblem(
      await harnessed.handlers.requestCode(authRequest({ body: { email: "not-an-address" } })),
      400,
      "invalid_request",
    );
    await expectProblem(
      await harnessed.handlers.requestCode(
        authRequest({ body: { email: EMAIL }, contentType: "text/plain" }),
      ),
      400,
      "invalid_request",
    );
    await expectProblem(
      await harnessed.handlers.requestCode(authRequest({ contentType: null })),
      400,
      "invalid_request",
    );
    await expectProblem(
      await harnessed.handlers.requestCode(
        authRequest({ body: { email: `${"a".repeat(5000)}@example.com` } }),
      ),
      400,
      "invalid_request",
    );
    // An unknown key is refused: the contract is strict, so nothing extra can ever be smuggled.
    await expectProblem(
      await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL, accountId: "x" } })),
      400,
      "invalid_request",
    );
    expect(harnessed.sender.captured()).toEqual([]);
  });

  it("normalizes the address before validating it", async () => {
    const harnessed = harness();
    const response = await harnessed.handlers.requestCode(
      authRequest({ body: { email: `  ${EMAIL.toUpperCase()}  ` } }),
    );
    expect(response.status).toBe(202);
    expect(harnessed.sender.captured().at(-1)?.recipient).toBe(EMAIL);
  });

  it("echoes a well-formed correlation identifier and replaces a malformed one", async () => {
    const harnessed = harness();
    const echoed = await harnessed.handlers.requestCode(
      authRequest({ body: { email: EMAIL }, correlation: "correlation-1234" }),
    );
    expect(echoed.headers.get("x-correlation-id")).toBe("correlation-1234");
    const replaced = await harnessed.handlers.requestCode(
      authRequest({ body: { email: "next@example.com" }, correlation: "short" }),
    );
    expect(replaced.headers.get("x-correlation-id")).not.toBe("short");
    expect(replaced.headers.get("x-correlation-id")).toMatch(/^[A-Za-z0-9._-]{8,64}$/);
  });
});

describe("verifying a code", () => {
  it("opens a session that only ever travels in an HttpOnly cookie", async () => {
    const harnessed = harness();
    await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    const code = harnessed.capturedCode();
    const response = await harnessed.handlers.verifyCode(
      authRequest({ body: { email: EMAIL, code } }),
    );
    expect(response.status).toBe(200);
    expect(await bodyOf(response)).toEqual({ apiVersion: "v1", status: "authenticated" });
    const line = sessionCookieLine(response);
    expect(line).toContain("HttpOnly");
    expect(line).toContain("SameSite=Lax");
    expect(line).toContain("Path=/");
    // The public origin is https, so the cookie is secure and carries the hardened prefix.
    expect(line).toContain("Secure");
    expect(line.startsWith(`__Secure-${SESSION_COOKIE}=`)).toBe(true);
    const token = cookieHeaderOf(line).split("=")[1] ?? "";
    expect(token.length).toBeGreaterThanOrEqual(32);
    expect(response.headers.get("cache-control")).toBe("no-store");
    // The library's own body (which carries the token) is never forwarded.
    expect(
      JSON.stringify(
        await bodyOf(
          await harnessed.handlers.readSession(authRequest({ cookie: cookieHeaderOf(line) })),
        ),
      ),
    ).not.toContain(token);
  });

  it("omits Secure and the hardened prefix on a plain-http deployment", async () => {
    const harnessed = harness({ AUTH_PUBLIC_URL: "http://localhost:3000" });
    await harnessed.handlers.requestCode(
      authRequest({ body: { email: EMAIL }, origin: "http://localhost:3000" }),
    );
    const response = await harnessed.handlers.verifyCode(
      authRequest({
        body: { email: EMAIL, code: harnessed.capturedCode() },
        origin: "http://localhost:3000",
      }),
    );
    const line = sessionCookieLine(response);
    expect(line.startsWith(`${SESSION_COOKIE}=`)).toBe(true);
    expect(line).not.toContain("Secure");
    expect(line).toContain("HttpOnly");
  });

  it("reports a wrong, an expired and an already used code identically", async () => {
    const harnessed = harness();
    await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    const code = harnessed.capturedCode();
    const wrong = await harnessed.handlers.verifyCode(
      authRequest({ body: { email: EMAIL, code: "000000" } }),
    );
    const wrongBody = await expectProblem(wrong, 400, "invalid_code");
    expect(harnessed.db["auth_sessions"] ?? []).toEqual([]);

    const verified = await harnessed.handlers.verifyCode(
      authRequest({ body: { email: EMAIL, code } }),
    );
    expect(verified.status).toBe(200);
    // Replaying a consumed code is the same answer as a wrong one, byte for byte.
    const replayed = await harnessed.handlers.verifyCode(
      authRequest({ body: { email: EMAIL, code } }),
    );
    expect(replayed.status).toBe(400);
    expect(await bodyOf(replayed)).toEqual(wrongBody);
  });

  it("reports an expired code as invalid and leaves no session behind", async () => {
    const harnessed = harness();
    await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    const code = harnessed.capturedCode();
    travel(601_000);
    await expectProblem(
      await harnessed.handlers.verifyCode(authRequest({ body: { email: EMAIL, code } })),
      400,
      "invalid_code",
    );
    expect(harnessed.db["auth_sessions"] ?? []).toEqual([]);
  });

  it("closes the code after the attempt budget is exhausted", async () => {
    const harnessed = harness({ AUTH_CODE_MAX_ATTEMPTS: "3" });
    await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    const code = harnessed.capturedCode();
    for (let attempt = 0; attempt < 3; attempt++)
      await expectProblem(
        await harnessed.handlers.verifyCode(
          authRequest({ body: { email: EMAIL, code: "111111" } }),
        ),
        400,
        "invalid_code",
      );
    // The budget is gone: the correct code no longer opens anything, and no session exists.
    await expectProblem(
      await harnessed.handlers.verifyCode(authRequest({ body: { email: EMAIL, code } })),
      400,
      "invalid_code",
    );
    expect(harnessed.db["auth_sessions"] ?? []).toEqual([]);
  });

  it("rotates the code when a new one is issued", async () => {
    const harnessed = harness();
    await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    const first = harnessed.capturedCode();
    harnessed.advance(COOLDOWN_MS);
    await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    const second = harnessed.capturedCode();
    expect(second).not.toBe(first);
    // The previous code is dead the moment a new one exists.
    await expectProblem(
      await harnessed.handlers.verifyCode(authRequest({ body: { email: EMAIL, code: first } })),
      400,
      "invalid_code",
    );
    expect(
      (await harnessed.handlers.verifyCode(authRequest({ body: { email: EMAIL, code: second } })))
        .status,
    ).toBe(200);
    // Consumed by the verification that succeeded, so there is nothing left to replay. That one
    // identifier never holds two live rows at once is a database invariant — the unique index of
    // migration 011 — and is asserted against real PostgreSQL, not against this adapter.
    expect(harnessed.db["auth_verifications"] ?? []).toEqual([]);
  });

  it("accepts exactly one of two concurrent verifications of the same code", async () => {
    const harnessed = harness();
    await harnessed.handlers.requestCode(authRequest({ body: { email: EMAIL } }));
    const code = harnessed.capturedCode();
    const [first, second] = await Promise.all([
      harnessed.handlers.verifyCode(authRequest({ body: { email: EMAIL, code } })),
      harnessed.handlers.verifyCode(authRequest({ body: { email: EMAIL, code } })),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 400]);
    // One identity and one account: a single user, a single session, a single resolution.
    expect(harnessed.db["auth_users"] ?? []).toHaveLength(1);
    expect(harnessed.db["auth_sessions"] ?? []).toHaveLength(1);
    const subject = String((harnessed.db["auth_users"] ?? [])[0]?.id);
    // The account already exists by now: the verification that won resolved it before it reported
    // the new session, and resolving the same identity again is idempotent, never a second account.
    const resolved = await harnessed.application.resolveAccount({
      provider: EMAIL_CODE_AUTH_PROVIDER,
      subject,
    });
    expect(resolved.ok && resolved.value.status).toBe("existing");
    const again = await harnessed.application.resolveAccount({
      provider: EMAIL_CODE_AUTH_PROVIDER,
      subject,
    });
    expect(again.ok && again.value.accountId).toBe(resolved.ok ? resolved.value.accountId : "");
  });

  it("links the verified identity to exactly one internal account across sign-ins", async () => {
    const harnessed = harness();
    const first = await signIn(harnessed);
    harnessed.advance(COOLDOWN_MS);
    const second = await signIn(harnessed);
    expect(second.userId).toBe(first.userId);
    expect(harnessed.db["auth_users"] ?? []).toHaveLength(1);
    const resolved = await harnessed.application.findAccount({
      provider: EMAIL_CODE_AUTH_PROVIDER,
      subject: first.userId,
    });
    expect(resolved.ok && resolved.value.status).toBe("found");
    // The internal account is what the claim uses, and the address is never the ownership key.
    expect(JSON.stringify(resolved)).not.toContain(EMAIL);
  });

  it("never logs an address, a code, a token or a cookie", async () => {
    const harnessed = harness();
    const { cookie } = await signIn(harnessed);
    const token = cookie.split("=")[1] ?? "";
    await harnessed.handlers.readSession(authRequest({ cookie }));
    await harnessed.handlers.signOut(authRequest({ cookie }));

    // The library's own failure path: a sender that throws a message full of values is exactly
    // the case that must not reach a log line.
    harnessed.advance(COOLDOWN_MS);
    const leaked = "leak@example.com";
    harnessed.sender.sendAuthenticationCode = async (message) => {
      throw new Error(`smtp refused ${message.recipient} while sending ${message.code}`);
    };
    expect(
      (await harnessed.handlers.requestCode(authRequest({ body: { email: leaked } }))).status,
    ).toBe(202);
    expect(harnessed.logs.some((record) => record.level === "error")).toBe(true);

    const serialized = JSON.stringify(harnessed.logs);
    for (const secret of [EMAIL, leaked, token, SESSION_COOKIE, cookie]) {
      expect(serialized).not.toContain(secret);
    }
  });
});

describe("session lifecycle", () => {
  it("reads a valid session, an anonymous request and a forged cookie differently", async () => {
    const harnessed = harness();
    const { cookie } = await signIn(harnessed);
    const authenticated = await harnessed.handlers.readSession(authRequest({ cookie }));
    expect(await bodyOf(authenticated)).toEqual({ apiVersion: "v1", status: "authenticated" });
    const anonymous = await harnessed.handlers.readSession(authRequest());
    expect(await bodyOf(anonymous)).toEqual({ apiVersion: "v1", status: "anonymous" });
    const forged = await harnessed.handlers.readSession(
      authRequest({ cookie: `${SESSION_COOKIE}=${"B".repeat(43)}` }),
    );
    expect(await bodyOf(forged)).toEqual({ apiVersion: "v1", status: "anonymous" });
    // A read never needs an origin, and never sets a cookie.
    expect(anonymous.headers.getSetCookie()).toEqual([]);
  });

  it("stops accepting a session once its lifetime has passed", async () => {
    const harnessed = harness({ AUTH_SESSION_TTL_SECONDS: "300" });
    const { cookie } = await signIn(harnessed);
    travel(301_000);
    const expired = await harnessed.handlers.readSession(authRequest({ cookie }));
    expect(await bodyOf(expired)).toEqual({ apiVersion: "v1", status: "anonymous" });
  });

  it("revokes the session server side on logout, not just in the browser", async () => {
    const harnessed = harness();
    const { cookie } = await signIn(harnessed);
    expect(harnessed.db["auth_sessions"] ?? []).toHaveLength(1);
    const response = await harnessed.handlers.signOut(authRequest({ cookie }));
    expect(response.status).toBe(200);
    expect(await bodyOf(response)).toEqual({ apiVersion: "v1", status: "signed_out" });
    // The row is gone: the same cookie is worth nothing even before it is cleared.
    expect(harnessed.db["auth_sessions"] ?? []).toEqual([]);
    const after = await harnessed.handlers.readSession(authRequest({ cookie }));
    expect(await bodyOf(after)).toEqual({ apiVersion: "v1", status: "anonymous" });
    const cleared = sessionCookieLine(response);
    expect(cleared).toContain("Max-Age=0");
  });

  it("refuses a mutating logout from a foreign origin", async () => {
    const harnessed = harness();
    const { cookie } = await signIn(harnessed);
    await expectProblem(
      await harnessed.handlers.signOut(authRequest({ cookie, origin: "https://evil.test" })),
      403,
      "forbidden",
    );
    expect(harnessed.db["auth_sessions"] ?? []).toHaveLength(1);
  });
});

describe("claiming an anonymous scan", () => {
  it("requires a session, the anonymous proof and an existing scan", async () => {
    const harnessed = harness();
    const scanId = await anonymousScan(harnessed);
    const proof = `${SCAN_CLIENT_COOKIE_NAME}=${CLIENT_TOKEN}`;
    await expectProblem(
      await harnessed.handlers.claimScan(authRequest({ cookie: proof }), scanId),
      401,
      "unauthenticated",
    );
    const { cookie } = await signIn(harnessed);
    await expectProblem(
      await harnessed.handlers.claimScan(authRequest({ cookie }), scanId),
      404,
      "scan_not_found",
    );
    await expectProblem(
      await harnessed.handlers.claimScan(
        authRequest({ cookie: `${cookie}; ${SCAN_CLIENT_COOKIE_NAME}=${"C".repeat(43)}` }),
        scanId,
      ),
      404,
      "scan_not_found",
    );
    await expectProblem(
      await harnessed.handlers.claimScan(authRequest({ cookie }), "missing-scan"),
      404,
      "scan_not_found",
    );
    expect(await harnessed.application.read(scanId, "")).toMatchObject({ ok: false });
  });

  it("claims once, idempotently, and never for a different account", async () => {
    const harnessed = harness();
    const scanId = await anonymousScan(harnessed);
    const owner = await signIn(harnessed);
    const proof = `${SCAN_CLIENT_COOKIE_NAME}=${CLIENT_TOKEN}`;
    const claim = authRequest({
      cookie: `${owner.cookie}; ${proof}`,
      // A body is not part of this operation: nothing in it can select an account.
      body: { accountId: "forged", email: "forged@example.com" },
    });
    const claimed = await harnessed.handlers.claimScan(claim, scanId);
    expect(claimed.status).toBe(200);
    expect(await bodyOf(claimed)).toEqual({ apiVersion: "v1", status: "claimed" });
    // A repeat reports exactly what the first call reported.
    const repeated = await harnessed.handlers.claimScan(claim, scanId);
    expect(repeated.status).toBe(200);
    expect(await bodyOf(repeated)).toEqual({ apiVersion: "v1", status: "claimed" });

    // The scan now belongs to the claiming account and to nobody else.
    const resolved = await harnessed.application.findAccount({
      provider: EMAIL_CODE_AUTH_PROVIDER,
      subject: owner.userId,
    });
    const accountId =
      resolved.ok && resolved.value.status === "found" ? resolved.value.accountId : "";
    expect(
      await harnessed.application.readForPrincipal({ kind: "account", accountId }, scanId),
    ).toMatchObject({ ok: true, value: { id: scanId, accountId } });
    // The anonymous scope that created it has lost it, exactly as before this surface existed.
    expect(await harnessed.application.read(scanId, "")).toMatchObject({ ok: false });

    // A different account, holding the same proof, can never take it over.
    harnessed.advance(COOLDOWN_MS);
    const rival = await signIn(harnessed, "rival@example.com");
    await expectProblem(
      await harnessed.handlers.claimScan(
        authRequest({ cookie: `${rival.cookie}; ${proof}` }),
        scanId,
      ),
      404,
      "scan_not_found",
    );
  });

  it("refuses a mutating claim from a foreign origin and a malformed scan identifier", async () => {
    const harnessed = harness();
    const { cookie } = await signIn(harnessed);
    await expectProblem(
      await harnessed.handlers.claimScan(
        authRequest({ cookie, origin: "https://evil.test" }),
        "scan-1",
      ),
      403,
      "forbidden",
    );
    await expectProblem(
      await harnessed.handlers.claimScan(authRequest({ cookie }), "not a scan id"),
      400,
      "invalid_request",
    );
  });
});
