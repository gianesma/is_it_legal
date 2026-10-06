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
import { createCapturingEmailSender } from "./email-sender";
import type { CapturingEmailSender } from "./email-sender";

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
    AUTH_EMAIL_PROVIDER: "capture",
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
  const application = createScanApplication({
    repository: createMemoryScanRepository(),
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
      read: (id, clientScopeHash) => application.read(id, clientScopeHash),
    },
    pool: memoryAdapter(db) as unknown as ScanApiPoolEntry["pool"],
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
}): Harness {
  const sender = createCapturingEmailSender();
  const loadSharedEntry = vi.fn(options.entry ?? (async () => fakeEntry()));
  const gate = createAuthGate({
    env: () => options.env,
    sender,
    logSink: () => undefined,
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
