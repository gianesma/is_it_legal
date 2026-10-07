import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryScanRepository } from "@site-compliance/database";
import { createPostgresPool } from "@site-compliance/database/postgres";
import {
  createScanApplication,
  ScanExecutionError,
} from "@site-compliance/scanner-core/application";
import { memoryAdapter } from "better-auth/adapters/memory";
import type { MemoryDB } from "better-auth/adapters/memory";
import type { ScanApiPoolEntry } from "../scan-api/compose";
import { createAuthApiHandlers } from "./auth-api";
import type { AuthApiHandlers } from "./auth-api";
import { createAuthGate } from "./composition";
import { AuthenticationEmailError, createCapturingEmailSender } from "./email-sender";
import type { AuthenticationEmailSender, CapturingEmailSender } from "./email-sender";
import { opaqueKey } from "./keys";
import { sanitizeLogText } from "./log";
import type { AuthLogRecord } from "./log";

// The real entry of the process is never built here: the seam that would open PostgreSQL is a mock,
// so a test can prove that nothing touches it while authentication is off.
vi.mock("@site-compliance/database/postgres", () => ({
  createPostgresPool: vi.fn(),
  createPostgresScanRepository: vi.fn(),
}));

const postgresPoolMock = vi.mocked(createPostgresPool);

const SECRET = "9f2c7a41d6b03e58a7c14f9d2b60e83a7c14f9d2b60e83a5";
const PUBLIC_URL = "https://app.example.com";

/** A minimal environment with authentication on; a test removes or overrides single fields. */
function enabledEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    AUTH_ENABLED: "true",
    AUTH_SECRET: SECRET,
    AUTH_PUBLIC_URL: PUBLIC_URL,
    AUTH_EMAIL_PROVIDER: "none",
    ...overrides,
  };
}

/** The shared entry, replaced by an in-memory stand-in for the pool it owns. */
function fakeEntry(): ScanApiPoolEntry {
  const db: MemoryDB = {
    auth_users: [],
    auth_sessions: [],
    auth_accounts: [],
    auth_verifications: [],
  };
  const repository = createMemoryScanRepository();
  const application = createScanApplication({
    repository,
    executor: {
      async execute() {
        throw new ScanExecutionError("internal_error");
      },
    },
    clock: () => "2026-10-06T09:00:00.000Z",
    id: () => "generated-1",
    claimToken: () => "claim-1",
  });
  return {
    application: {
      submit: (input) => application.submit(input),
      readStatus: (principal, id) => application.readStatus(principal, id),
      readReport: (principal, id) => application.readReport(principal, id),
    },
    pool: memoryAdapter(db) as unknown as ScanApiPoolEntry["pool"],
    repository,
    accounts: {
      resolveAccount: (identity) => application.resolveAccount(identity),
      claimAnonymousScan: (input) => application.claimAnonymousScan(input),
    },
    checkReadiness: async () => true,
    dispose: async () => undefined,
  };
}

/** Every route of the surface, called the way its Next.js handler calls it. */
async function callEveryRoute(handlers: AuthApiHandlers): Promise<readonly Response[]> {
  const headers = new Headers({ origin: PUBLIC_URL, "content-type": "application/json" });
  const post = (body: unknown) =>
    new Request(`${PUBLIC_URL}/api/v1/auth`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    });
  return Promise.all([
    handlers.requestCode(post({ email: "person@example.com" })),
    handlers.verifyCode(post({ email: "person@example.com", code: "000000" })),
    handlers.readSession(new Request(`${PUBLIC_URL}/api/v1/auth/session`)),
    handlers.signOut(new Request(`${PUBLIC_URL}/api/v1/auth/session`, { method: "DELETE" })),
    handlers.claimScan(post({}), "scan-1"),
  ]);
}

interface Harness {
  readonly gate: ReturnType<typeof createAuthGate>;
  readonly handlers: AuthApiHandlers;
  readonly sender: CapturingEmailSender;
  readonly loadSharedEntry: ReturnType<typeof vi.fn>;
}

function harness(options: {
  env: Record<string, string>;
  entry?: () => Promise<ScanApiPoolEntry | null>;
  /**
   * The port to inject. `composed` leaves the choice to the composition, which is the only way a
   * test can observe which adapter the configuration actually built.
   */
  sender?: AuthenticationEmailSender | "composed";
  log?: AuthLogRecord[];
}): Harness {
  const sender = createCapturingEmailSender();
  const loadSharedEntry = vi.fn(options.entry ?? (async () => fakeEntry()));
  // `composed` leaves the property out entirely: the composition then builds the adapter the
  // configuration names, which is the only way a test can observe that choice.
  const injected = options.sender === "composed" ? undefined : (options.sender ?? sender);
  const gate = createAuthGate({
    env: () => options.env,
    ...(injected === undefined ? {} : { sender: injected }),
    logSink: (record) => options.log?.push(record),
    loadSharedEntry: loadSharedEntry as unknown as () => Promise<ScanApiPoolEntry | null>,
  });
  return { gate, handlers: createAuthApiHandlers(gate), sender, loadSharedEntry };
}

afterEach(() => {
  globalThis.authCompositionState = undefined;
  vi.clearAllMocks();
});

describe("authentication disabled", () => {
  it("answers a bare 404 on every route and never composes anything", async () => {
    // No environment at all: the default state is off, exactly as in a fresh deployment.
    const { gate, handlers, sender, loadSharedEntry } = harness({ env: {} });
    expect(gate.isEnabled()).toBe(false);
    expect(await gate.loadRuntime()).toBeNull();
    for (const response of await callEveryRoute(handlers)) {
      expect(response.status).toBe(404);
      // Indistinguishable from a route that does not exist: no body, no content type, no problem.
      expect(await response.text()).toBe("");
      expect(response.headers.get("content-type")).toBeNull();
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.getSetCookie()).toEqual([]);
    }
    expect(loadSharedEntry).not.toHaveBeenCalled();
    expect(sender.captured()).toEqual([]);
  });

  it("honors an explicit false and reports an enabled gate otherwise", () => {
    expect(harness({ env: { AUTH_ENABLED: "false" } }).gate.isEnabled()).toBe(false);
    expect(harness({ env: enabledEnv() }).gate.isEnabled()).toBe(true);
  });

  it("never opens PostgreSQL, not even at import or gate creation", async () => {
    // The production build evaluates this graph with whatever environment it is given: composing
    // the gate and answering a disabled request must both stay lazy.
    const gate = createAuthGate({ env: () => enabledEnv({ AUTH_ENABLED: "false" }) });
    expect(postgresPoolMock).not.toHaveBeenCalled();
    expect(await gate.loadRuntime()).toBeNull();
    await gate.dispose();
    expect(postgresPoolMock).not.toHaveBeenCalled();
  });

  it("refuses a configuration that cannot be trusted, before anything is opened", () => {
    // The refusal happens while the gate is built: no pool, no socket, no sender exists yet.
    for (const env of [
      enabledEnv({ AUTH_SECRET: "" }),
      enabledEnv({ AUTH_SECRET: "short" }),
      enabledEnv({ AUTH_PUBLIC_URL: "" }),
      enabledEnv({ AUTH_EMAIL_PROVIDER: "" }),
    ]) {
      expect(() => createAuthGate({ env: () => env })).toThrow(/^Invalid environment fields: /);
    }
    expect(postgresPoolMock).not.toHaveBeenCalled();
  });
});

describe("authentication enabled", () => {
  it("builds one runtime for concurrent first requests and reuses the shared entry", async () => {
    const { gate, loadSharedEntry } = harness({ env: enabledEnv() });
    const runtimes = await Promise.all(Array.from({ length: 8 }, () => gate.loadRuntime()));
    const first = runtimes[0];
    expect(first).not.toBeNull();
    for (const runtime of runtimes) expect(runtime).toBe(first);
    // The entry owns the pool: it is asked for once, so no second pool can ever exist.
    expect(loadSharedEntry).toHaveBeenCalledTimes(1);
    expect(await gate.loadRuntime()).toBe(first);
    expect(loadSharedEntry).toHaveBeenCalledTimes(1);
    await gate.dispose();
  });

  it("reports an unavailable dependency as a generic problem on every route", async () => {
    const { handlers, sender, loadSharedEntry } = harness({
      env: enabledEnv(),
      entry: async () => null,
    });
    for (const response of await callEveryRoute(handlers)) {
      expect(response.status).toBe(503);
      expect(response.headers.get("content-type")).toBe("application/problem+json");
      const body = (await response.json()) as { code?: unknown };
      expect(body.code).toBe("service_unavailable");
      // Nothing about the cause, the connection or the configuration.
      expect(JSON.stringify(body)).not.toContain(SECRET);
    }
    expect(loadSharedEntry).toHaveBeenCalled();
    expect(sender.captured()).toEqual([]);
  });

  it("keeps a failed initialization retryable and never leaks its cause", async () => {
    let attempts = 0;
    const { gate, handlers, loadSharedEntry } = harness({
      env: enabledEnv(),
      entry: async () => {
        attempts++;
        if (attempts === 1) throw new Error(`connection refused: ${SECRET}`);
        return fakeEntry();
      },
    });
    const refused = await handlers.readSession(new Request(`${PUBLIC_URL}/api/v1/auth/session`));
    expect(refused.status).toBe(503);
    expect(await refused.text()).not.toContain(SECRET);
    // The failed attempt left nothing behind: the next request builds it for real.
    expect(await gate.loadRuntime()).not.toBeNull();
    expect(loadSharedEntry).toHaveBeenCalledTimes(2);
    await gate.dispose();
  });

  it("builds a runtime over the pool of the shared entry", async () => {
    const entry = fakeEntry();
    const loadSharedEntry = vi.fn(async () => entry);
    const gate = createAuthGate({
      env: () => enabledEnv(),
      sender: createCapturingEmailSender(),
      logSink: () => undefined,
      loadSharedEntry,
    });
    const runtime = await gate.loadRuntime();
    expect(runtime?.accounts).toBe(entry.accounts);
    // The library's own client is configured over exactly that pool, never a second one.
    expect(loadSharedEntry).toHaveBeenCalledTimes(1);
    await gate.dispose();
  });

  it("disposes idempotently and allows a fresh runtime afterwards", async () => {
    const { gate, loadSharedEntry } = harness({ env: enabledEnv() });
    const first = await gate.loadRuntime();
    await gate.dispose();
    await gate.dispose();
    const second = await gate.loadRuntime();
    expect(second).not.toBeNull();
    expect(second).not.toBe(first);
    expect(loadSharedEntry).toHaveBeenCalledTimes(2);
    await gate.dispose();
  });
});

/** Asks for a code the way the route does, so the delivery path is the real one. */
function requestCode(handlers: AuthApiHandlers, email: string): Promise<Response> {
  return handlers.requestCode(
    new Request(`${PUBLIC_URL}/api/v1/auth`, {
      method: "POST",
      headers: new Headers({ origin: PUBLIC_URL, "content-type": "application/json" }),
      body: JSON.stringify({ email }),
    }),
  );
}

describe("code delivery", () => {
  const EMAIL = "person@example.com";
  const DELIVERY_LINE = /^auth\.email\.delivery outcome:(\w+) code:(\w+) duration:[0-9.]+s$/;

  /**
   * The delivery line alone. A failed delivery also makes the library log the error it caught —
   * through the same redacting logger — so the sink holds two records and only this one is the
   * composition's own.
   */
  function deliveryLines(log: readonly AuthLogRecord[]): AuthLogRecord[] {
    return log.filter((record) => record.message.startsWith("auth.email.delivery"));
  }

  it("delivers nothing when no provider is configured, and records why once", async () => {
    const log: AuthLogRecord[] = [];
    // No sender is injected: the composition builds the one its configuration names.
    const { gate, handlers } = harness({ env: enabledEnv(), log, sender: "composed" });
    const response = await requestCode(handlers, EMAIL);
    // The caller learns nothing: the same accepted answer a delivered code produces.
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ apiVersion: "v1", disposition: "accepted" });
    const lines = deliveryLines(log);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.level).toBe("warn");
    expect(lines[0]!.message).toMatch(DELIVERY_LINE);
    expect(lines[0]!.message).toContain("code:no_provider");
    await gate.dispose();
  });

  it("records a delivered message without recording anything of it", async () => {
    const log: AuthLogRecord[] = [];
    const { gate, handlers, sender } = harness({ env: enabledEnv(), log });
    const response = await requestCode(handlers, EMAIL);
    expect(response.status).toBe(202);
    const [message] = sender.captured();
    expect(message).toBeDefined();
    const lines = deliveryLines(log);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.level).toBe("info");
    expect(lines[0]!.message).toMatch(DELIVERY_LINE);
    expect(lines[0]!.message).toContain("outcome:sent");
    expect(lines[0]!.message).toContain("code:none");
    // The line is already closed: the only redaction point in the process leaves it untouched, so
    // the code, the duration and the outcome survive exactly as written.
    expect(sanitizeLogText(lines[0]!.message)).toBe(lines[0]!.message);
    for (const value of [EMAIL, message!.code, SECRET]) {
      expect(lines[0]!.message).not.toContain(value);
    }
    await gate.dispose();
  });

  it.each(["timeout", "rate_limited", "sender_rejected"] as const)(
    "records a %s failure as a closed code and keeps the caller's answer generic",
    async (code) => {
      const log: AuthLogRecord[] = [];
      const sender: AuthenticationEmailSender = {
        sendAuthenticationCode: async () => {
          throw new AuthenticationEmailError(code);
        },
      };
      const { gate, handlers } = harness({ env: enabledEnv(), log, sender });
      const response = await requestCode(handlers, EMAIL);
      expect(response.status).toBe(202);
      expect(await response.json()).toEqual({ apiVersion: "v1", disposition: "accepted" });
      const lines = deliveryLines(log);
      expect(lines).toHaveLength(1);
      expect(lines[0]!.message).toContain(`outcome:failed code:${code}`);
      expect(lines[0]!.message).not.toContain(EMAIL);
      await gate.dispose();
    },
  );

  it("reports an unrecognized failure as unavailable instead of writing it down", async () => {
    const log: AuthLogRecord[] = [];
    const sender: AuthenticationEmailSender = {
      sendAuthenticationCode: async () => {
        throw new Error(`provider refused ${EMAIL} with code 123456`);
      },
    };
    const { gate, handlers } = harness({ env: enabledEnv(), log, sender });
    expect((await requestCode(handlers, EMAIL)).status).toBe(202);
    const lines = deliveryLines(log);
    expect(lines).toHaveLength(1);
    expect(lines[0]!.message).toContain("code:unavailable");
    const rendered = JSON.stringify(log);
    expect(rendered).not.toContain(EMAIL);
    expect(rendered).not.toContain("123456");
    expect(rendered).not.toContain("provider refused");
    await gate.dispose();
  });

  it("keys each issuance by its address and its code, and by nothing else", async () => {
    const { gate, handlers, sender } = harness({ env: enabledEnv() });
    expect((await requestCode(handlers, EMAIL)).status).toBe(202);
    expect((await requestCode(handlers, "other@example.com")).status).toBe(202);
    const messages = sender.captured();
    expect(messages).toHaveLength(2);
    for (const message of messages) {
      // The key is a function of one issuance, so a repeat of it is the same request to the
      // provider and a new code is a new one.
      expect(message.idempotencyKey).toBe(
        opaqueKey(SECRET, "code-delivery", `${message.recipient}\u0000${message.code}`),
      );
      expect(message.idempotencyKey).not.toContain(message.code);
      expect(message.idempotencyKey.length).toBeLessThanOrEqual(256);
    }
    expect(messages[0]!.idempotencyKey).not.toBe(messages[1]!.idempotencyKey);
    await gate.dispose();
  });

  it("cannot be given the capturing adapter by any environment", () => {
    // It is reachable only by injection: the value that used to select it is not even a name the
    // configuration accepts, in production or anywhere else.
    for (const env of [
      enabledEnv({ AUTH_EMAIL_PROVIDER: "capture" }),
      enabledEnv({ AUTH_EMAIL_PROVIDER: "capture", NODE_ENV: "production" }),
    ]) {
      expect(() => createAuthGate({ env: () => env })).toThrow(
        /^Invalid environment fields: AUTH_EMAIL_PROVIDER$/,
      );
    }
    expect(postgresPoolMock).not.toHaveBeenCalled();
  });
});
