import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { managedScanJobSchema, publicScanError } from "@site-compliance/shared";
import type { ManagedScanJob } from "@site-compliance/shared";
import type {
  ApplicationResult,
  ReportRead,
  ScanStatusRead,
} from "@site-compliance/scanner-core/application";
import {
  createScanApplication,
  ScanExecutionError,
} from "@site-compliance/scanner-core/application";
import { createMemoryScanRepository } from "@site-compliance/database";
import { createPostgresPool } from "@site-compliance/database/postgres";
import type { ScanApiApplication, ScanApiRequest } from "./scan-api";
import {
  correlationIdFor,
  createScanApiHandlers,
  MAX_SCAN_API_BODY_BYTES,
  SCAN_CLIENT_COOKIE_MAX_AGE_SECONDS,
  SCAN_CLIENT_COOKIE_NAME,
} from "./scan-api";
import {
  createRealScanApiEntry,
  createScanApiGate,
  createSharedScanApiComposition,
} from "./compose";

vi.mock("@site-compliance/database/postgres", () => ({
  createPostgresPool: vi.fn(),
  createPostgresScanRepository: vi.fn(),
}));

const postgresPoolMock = vi.mocked(createPostgresPool);

const queuedJob = managedScanJobSchema.parse({
  id: "scan-1",
  request: {
    url: "https://example.com/",
    operatorCountry: "IT",
    targetMarkets: [{ kind: "country", countryCode: "GB" }],
  },
  status: "queued",
  phase: "waiting",
  catalogVersion: "1.1.0",
  createdAt: "2026-09-20T09:00:00.000Z",
  updatedAt: "2026-09-20T09:00:00.000Z",
  attempt: 0,
});

const validBody = JSON.stringify({
  url: "https://example.com/",
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "GB" }],
  catalogVersion: "1.1.0",
});
const differentBody = JSON.stringify({
  url: "https://example.com/",
  operatorCountry: "GB",
  targetMarkets: [{ kind: "country", countryCode: "GB" }],
  catalogVersion: "1.1.0",
});

/** Deterministic valid cookie token (43 base64url characters). */
const TEST_COOKIE_A = "A".repeat(43);
const TEST_COOKIE_B = "B".repeat(43);

function makeApplication(): ScanApiApplication & {
  submit: ReturnType<typeof vi.fn>;
  readStatus: ReturnType<typeof vi.fn>;
  readReport: ReturnType<typeof vi.fn>;
} {
  return {
    submit: vi.fn(
      async (): Promise<ApplicationResult<{ job: ManagedScanJob; reused: boolean }>> => ({
        ok: true,
        value: { job: queuedJob, reused: false },
      }),
    ),
    // A queued scan has no preview: the status read is exactly the job it always was.
    readStatus: vi.fn(async (id: unknown): Promise<ApplicationResult<ScanStatusRead>> => {
      if (id === queuedJob.id)
        return {
          ok: true,
          value: { job: queuedJob, preview: null, decision: { outcome: "locked", reason: "none" } },
        };
      return {
        ok: false,
        error: publicScanError("not_found", "waiting"),
        fields: ["id"],
      };
    }),
    // The complete report is denied by default: a fake that answered it would hide the policy.
    readReport: vi.fn(async (): Promise<ApplicationResult<ReportRead>> => ({
      ok: false,
      error: publicScanError("not_found", "waiting"),
      fields: [],
    })),
  };
}

function makeHandlers(
  options: {
    enabled?: boolean;
    application?: ScanApiApplication | null;
    secureCookie?: boolean;
    /** The account a verified session would resolve to; null keeps every caller anonymous. */
    accountId?: string | null;
  } = {},
) {
  const application = options.application === undefined ? makeApplication() : options.application;
  const loadApplication = vi.fn(async () => application);
  const resolveAccountId = vi.fn(async () => options.accountId ?? null);
  const handlers = createScanApiHandlers(
    {
      isEnabled: () => options.enabled ?? true,
      loadApplication,
      resolveAccountId,
    },
    { secureCookie: () => options.secureCookie ?? false },
  );
  return { handlers, loadApplication, resolveAccountId };
}

/** Real application over the in-memory repository: exercises scope and idempotency end to end. */
function realHandlers() {
  const repository = createMemoryScanRepository();
  const application = createScanApplication({
    repository,
    executor: {
      execute: async () => {
        throw new ScanExecutionError("internal_error");
      },
    },
    id: randomUUID,
    claimToken: () => "claim",
    clock: () => "2026-09-20T09:00:00.000Z",
  });
  return createScanApiHandlers({
    isEnabled: () => true,
    resolveAccountId: async () => null,
    loadApplication: async () => ({
      submit: (input) => application.submit(input),
      readStatus: (principal, id) => application.readStatus(principal, id),
      readReport: (principal, id) => application.readReport(principal, id),
    }),
  });
}

function postRequest(
  body: string | ReadableStream<Uint8Array>,
  headers: Record<string, string> = {},
  cookieToken?: string,
): ScanApiRequest {
  const allHeaders: Record<string, string> = { "Content-Type": "application/json", ...headers };
  if (cookieToken !== undefined) allHeaders["Cookie"] = `${SCAN_CLIENT_COOKIE_NAME}=${cookieToken}`;
  return {
    headers: new Headers(allHeaders),
    body:
      typeof body === "string"
        ? new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode(body));
              controller.close();
            },
          })
        : body,
  };
}

function streamOf(byteLength: number): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(byteLength));
      controller.close();
    },
  });
}

function cookieTokenOf(response: Response): string {
  const header = response.headers.get("set-cookie");
  if (!header) throw new Error("Missing Set-Cookie");
  const match = header.match(new RegExp(`^${SCAN_CLIENT_COOKIE_NAME}=([^;]+)`));
  if (!match?.[1]) throw new Error("Malformed Set-Cookie");
  return match[1];
}

const internalPatterns = /ownership|lease|fingerprint|stack|sql|pool|token|claim|password|secret/i;

afterEach(() => {
  vi.clearAllMocks();
});

describe("gating", () => {
  it("returns a generic 404 for both routes when disabled, without cookie or composition", async () => {
    const { handlers, loadApplication } = makeHandlers({ enabled: false });
    for (const response of [
      await handlers.create(postRequest(validBody)),
      await handlers.readStatus(postRequest("", {}, TEST_COOKIE_A), "scan-1"),
    ]) {
      expect(response.status).toBe(404);
      expect(await response.text()).toBe("");
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("set-cookie")).toBeNull();
    }
    expect(loadApplication).not.toHaveBeenCalled();
  });

  it("is disabled by default in the real gate", () => {
    expect(createScanApiGate({ env: () => ({}) }).isEnabled()).toBe(false);
  });

  it("returns 503 when enabled but the repository is unavailable", async () => {
    const { handlers } = makeHandlers({ application: null });
    for (const response of [
      await handlers.create(postRequest(validBody)),
      await handlers.readStatus(postRequest("", {}, TEST_COOKIE_A), "scan-1"),
    ]) {
      expect(response.status).toBe(503);
      const body = await response.json();
      expect(body).toMatchObject({
        apiVersion: "v1",
        type: "about:blank",
        code: "service_unavailable",
        status: 503,
      });
      expect(response.headers.get("Cache-Control")).toBe("no-store");
    }
  });
});

describe("POST /api/v1/scans", () => {
  it("accepts valid JSON and returns 202 with the redacted presenter", async () => {
    const { handlers } = makeHandlers();
    const response = await handlers.create(postRequest(validBody, {}, TEST_COOKIE_A));
    expect(response.status).toBe(202);
    expect(response.headers.get("Content-Type")).toBe("application/json");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({
      apiVersion: "v1",
      scanId: "scan-1",
      disposition: "accepted",
    });
  });

  it("rejects a non-JSON content type with 400", async () => {
    const { handlers } = makeHandlers();
    const response = await handlers.create(
      postRequest(validBody, { "Content-Type": "text/plain" }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invalid_request" });
  });

  it("rejects malformed JSON with 400", async () => {
    const { handlers } = makeHandlers();
    const response = await handlers.create(postRequest("{"));
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invalid_request" });
  });

  it("accepts a body exactly at the 16 KiB limit and rejects the next byte", async () => {
    const { handlers } = makeHandlers();
    const atLimit = await handlers.create(postRequest("x".repeat(MAX_SCAN_API_BODY_BYTES)));
    expect(atLimit.status).not.toBe(413);
    const overLimit = await handlers.create(postRequest("x".repeat(MAX_SCAN_API_BODY_BYTES + 1)));
    expect(overLimit.status).toBe(413);
    expect(await overLimit.json()).toMatchObject({ code: "payload_too_large", status: 413 });
  });

  it("enforces the limit from Content-Length before reading the stream", async () => {
    const { handlers } = makeHandlers();
    const response = await handlers.create(
      postRequest("small", { "Content-Length": String(MAX_SCAN_API_BODY_BYTES + 1) }),
    );
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ code: "payload_too_large" });
  });

  it("enforces the limit on chunked bodies without Content-Length", async () => {
    const { handlers } = makeHandlers();
    const response = await handlers.create(postRequest(streamOf(MAX_SCAN_API_BODY_BYTES + 1)));
    expect(response.status).toBe(413);
    expect(await response.json()).toMatchObject({ code: "payload_too_large" });
  });

  it("passes a valid Idempotency-Key and the client scope hash to the application", async () => {
    const application = makeApplication();
    const { handlers } = makeHandlers({ application });
    const response = await handlers.create(
      postRequest(validBody, { "Idempotency-Key": "demo.123" }, TEST_COOKIE_A),
    );
    expect(response.status).toBe(202);
    expect(application.submit).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: "demo.123",
        clientScopeHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      }),
    );
  });

  it("rejects an invalid Idempotency-Key with 400 and a field reference", async () => {
    const { handlers } = makeHandlers();
    const response = await handlers.create(
      postRequest(validBody, { "Idempotency-Key": "bad key" }),
    );
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.code).toBe("invalid_request");
    expect(body.errors).toEqual([{ field: "Idempotency-Key", code: "invalid" }]);
  });

  it("rejects duplicate Idempotency-Key values instead of merging them", async () => {
    const { handlers } = makeHandlers();
    const headers = new Headers({ "Content-Type": "application/json" });
    headers.append("Idempotency-Key", "first");
    headers.append("Idempotency-Key", "second");
    const response = await handlers.create({
      headers,
      body: postRequest(validBody).body,
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "invalid_request" });
  });

  it("maps an idempotency conflict to 409", async () => {
    const application = makeApplication();
    application.submit = vi.fn(
      async (): Promise<ApplicationResult<{ job: ManagedScanJob; reused: boolean }>> => ({
        ok: false,
        error: publicScanError("idempotency_conflict", "waiting"),
        fields: [],
      }),
    );
    const { handlers } = makeHandlers({ application });
    const response = await handlers.create(postRequest(validBody));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: "idempotency_conflict" });
  });
  it("maps a rate limit to 429 with an integer Retry-After and no quota detail", async () => {
    const application = makeApplication();
    application.submit = vi.fn(
      async (): Promise<ApplicationResult<{ job: ManagedScanJob; reused: boolean }>> => ({
        ok: false,
        error: publicScanError("rate_limited", "waiting", { retryAfterSeconds: 42 }),
        fields: [],
      }),
    );
    const { handlers } = makeHandlers({ application });
    const response = await handlers.create(postRequest(validBody));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("42");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(body).toMatchObject({
      code: "rate_limited",
      status: 429,
      title: "Troppe richieste",
      detail: "Troppe richieste. Riprova più tardi.",
      type: "about:blank",
    });
    const serialized = JSON.stringify(body);
    expect(serialized).not.toMatch(/client|origin|hash|quota|url|example\.com/i);
  });
  it("never touches the limiter or the repository when the API is disabled", async () => {
    const { handlers, loadApplication } = makeHandlers({ enabled: false });
    const response = await handlers.create(postRequest(validBody));
    expect(response.status).toBe(404);
    expect(loadApplication).not.toHaveBeenCalled();
  });

  it("maps an application failure to 500 with a fixed message", async () => {
    const application = makeApplication();
    application.submit = vi.fn(
      async (): Promise<ApplicationResult<{ job: ManagedScanJob; reused: boolean }>> => ({
        ok: false,
        error: publicScanError("internal_error", "waiting"),
        fields: [],
      }),
    );
    const { handlers } = makeHandlers({ application });
    const response = await handlers.create(postRequest(validBody));
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ code: "internal_error" });
  });

  it("never reflects thrown exception details", async () => {
    const application = makeApplication();
    application.submit = vi.fn(async () => {
      throw new Error("secret SQL: SELECT ownership_token FROM scan_jobs");
    });
    const { handlers } = makeHandlers({ application });
    const response = await handlers.create(postRequest(validBody));
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).not.toMatch(internalPatterns);
    expect(JSON.parse(text)).toMatchObject({
      code: "internal_error",
      detail: "Non è stato possibile completare l'operazione.",
    });
  });
});

describe("anonymous client identity", () => {
  it("issues a hardened cookie on first POST and never reissues on later ones", async () => {
    const { handlers } = makeHandlers();
    const first = await handlers.create(postRequest(validBody));
    expect(first.headers.get("set-cookie")).toMatch(
      new RegExp(
        `^${SCAN_CLIENT_COOKIE_NAME}=[A-Za-z0-9_-]{43}; Path=/api/v1/scans; HttpOnly; SameSite=Lax; Max-Age=${SCAN_CLIENT_COOKIE_MAX_AGE_SECONDS}$`,
      ),
    );
    const second = await handlers.create(postRequest(validBody, {}, cookieTokenOf(first)));
    expect(second.headers.get("set-cookie")).toBeNull();
  });

  it("adds Secure only when the environment asks for it", async () => {
    const { handlers } = makeHandlers({ secureCookie: true });
    const response = await handlers.create(postRequest(validBody));
    expect(response.headers.get("set-cookie")).toContain("; Secure");
  });

  it("replaces a malformed cookie with a fresh one on POST", async () => {
    const { handlers } = makeHandlers();
    const response = await handlers.create(postRequest(validBody, {}, "not-a-token"));
    expect(response.status).toBe(202);
    expect(response.headers.get("set-cookie")).toBeTruthy();
  });

  it("sets the identity cookie even on failed requests", async () => {
    const { handlers } = makeHandlers();
    const response = await handlers.create(postRequest("x".repeat(MAX_SCAN_API_BODY_BYTES + 1)));
    expect(response.status).toBe(413);
    expect(response.headers.get("set-cookie")).toBeTruthy();
  });

  it("never includes token, hash or scope identifiers in response bodies", async () => {
    const application = makeApplication();
    application.submit = vi.fn(async () => {
      throw new Error("boom");
    });
    const { handlers } = makeHandlers({ application });
    const responses = [
      await handlers.create(postRequest(validBody)),
      await handlers.create(postRequest("x".repeat(MAX_SCAN_API_BODY_BYTES + 1))),
      await handlers.readStatus(postRequest("", {}, TEST_COOKIE_A), "scan-1"),
    ];
    for (const response of responses) {
      const text = await response.text();
      expect(text).not.toMatch(/clientScopeHash|scan_client|sha256/i);
      expect(text).not.toMatch(/[0-9a-f]{64}/i);
    }
  });
});

describe("client-scoped idempotency and ownership", () => {
  it("replays the same request in the same scope and conflicts on a different request", async () => {
    const handlers = realHandlers();
    const first = await handlers.create(postRequest(validBody, { "Idempotency-Key": "k" }));
    expect(first.status).toBe(202);
    const token = cookieTokenOf(first);
    const firstId: string = (await first.json()).scanId;
    const replay = await handlers.create(postRequest(validBody, { "Idempotency-Key": "k" }, token));
    expect(replay.status).toBe(202);
    expect((await replay.json()).scanId).toBe(firstId);
    const different = await handlers.create(
      postRequest(differentBody, { "Idempotency-Key": "k" }, token),
    );
    expect(different.status).toBe(409);
  });

  it("creates distinct jobs for the same key in different scopes", async () => {
    const handlers = realHandlers();
    const first = await handlers.create(postRequest(validBody, { "Idempotency-Key": "k" }));
    const second = await handlers.create(postRequest(validBody, { "Idempotency-Key": "k" }));
    expect(first.status).toBe(202);
    expect(second.status).toBe(202);
    const firstId: string = (await first.json()).scanId;
    const secondId: string = (await second.json()).scanId;
    expect(secondId).not.toBe(firstId);
  });

  it("returns the job only to its owning scope and hides existence from everyone else", async () => {
    const handlers = realHandlers();
    const created = await handlers.create(postRequest(validBody, { "Idempotency-Key": "k" }));
    const ownerToken = cookieTokenOf(created);
    const id: string = (await created.json()).scanId;
    const owned = await handlers.readStatus(postRequest("", {}, ownerToken), id);
    expect(owned.status).toBe(200);
    expect(await owned.json()).toMatchObject({ apiVersion: "v1", id, status: "queued" });
    for (const request of [
      postRequest("", {}, TEST_COOKIE_B),
      postRequest("", {}),
      postRequest("", {}, "malformed"),
    ]) {
      const denied = await handlers.readStatus(request, id);
      expect(denied.status).toBe(404);
      expect(await denied.json()).toMatchObject({ code: "scan_not_found" });
    }
  });

  it("returns 400 with a scanId field for a malformed id", async () => {
    const application = makeApplication();
    application.readStatus = vi.fn(async (): Promise<ApplicationResult<ScanStatusRead>> => ({
      ok: false,
      error: publicScanError("invalid_input", "waiting"),
      fields: ["id"],
    }));
    const { handlers } = makeHandlers({ application });
    const response = await handlers.readStatus(postRequest("", {}, TEST_COOKIE_A), "bad id!");
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.errors).toEqual([{ field: "scanId", code: "invalid" }]);
  });

  it("GET never sets a cookie and unknown ids stay indistinguishable", async () => {
    const handlers = realHandlers();
    const missing = await handlers.readStatus(postRequest("", {}, TEST_COOKIE_A), "missing");
    const unknownScope = await handlers.readStatus(postRequest("", {}, TEST_COOKIE_B), "missing");
    expect(missing.status).toBe(404);
    expect(unknownScope.status).toBe(404);
    expect(await missing.text()).toBe(await unknownScope.text());
    expect(missing.headers.get("set-cookie")).toBeNull();
  });
});

describe("redaction and observability", () => {
  it("keeps every response free of internal data", async () => {
    const application = makeApplication();
    application.submit = vi.fn(async () => {
      throw new Error("fingerprint lease ownership stack trace");
    });
    const { handlers } = makeHandlers({ application });
    const responses = [
      await handlers.create(postRequest(validBody)),
      await handlers.create(postRequest("x".repeat(MAX_SCAN_API_BODY_BYTES + 1))),
      await handlers.readStatus(postRequest("", {}, TEST_COOKIE_A), "scan-1"),
    ];
    for (const response of responses) {
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      const text = await response.text();
      expect(text).not.toMatch(internalPatterns);
    }
  });

  it("never logs bodies, URLs, headers or cookie values", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const application = makeApplication();
    application.submit = vi.fn(async () => {
      throw new Error("boom");
    });
    const { handlers } = makeHandlers({ application });
    await handlers.create(postRequest(validBody, {}, TEST_COOKIE_A));
    await handlers.readStatus(postRequest("", {}, TEST_COOKIE_A), "scan-1");
    expect(errorSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
    infoSpy.mockRestore();
  });
});

describe("postgres isolation", () => {
  it("does not load or initialize PostgreSQL at import time", () => {
    expect(postgresPoolMock).not.toHaveBeenCalled();
  });

  it("returns null without touching PostgreSQL when not configured", async () => {
    const composition = createSharedScanApiComposition({
      env: () => ({}),
      createEntry: createRealScanApiEntry(() => ({})),
    });
    await expect(composition.loadApplication()).resolves.toBeNull();
    expect(postgresPoolMock).not.toHaveBeenCalled();
  });

  it("reports composition failures as unavailability, never as exceptions", async () => {
    const composition = createSharedScanApiComposition({
      env: () => ({}),
      createEntry: async () => {
        throw new Error("driver unavailable");
      },
    });
    await expect(composition.loadApplication()).resolves.toBeNull();
    await expect(composition.loadApplication()).resolves.toBeNull();
  });
});

describe("correlation ids", () => {
  it("echoes a strict inbound header and replaces anything else with a fresh value", () => {
    expect(correlationIdFor(new Headers({ "X-Correlation-Id": "request-abc.123_45" }))).toBe(
      "request-abc.123_45",
    );
    for (const invalid of ["", "short", "with space", "x".repeat(65), "with/slash"])
      expect(correlationIdFor(new Headers({ "X-Correlation-Id": invalid }))).toMatch(
        /^[A-Za-z0-9._-]{8,64}$/,
      );
    expect(correlationIdFor(new Headers())).toMatch(/^[A-Za-z0-9._-]{8,64}$/);
  });
  it("returns the correlation on every scan API response, disabled included", async () => {
    const { handlers } = makeHandlers();
    const created = await handlers.create(postRequest(validBody));
    expect(created.headers.get("X-Correlation-Id")).toMatch(/^[A-Za-z0-9._-]{8,64}$/);
    const echoed = await handlers.create(
      postRequest(validBody, { "X-Correlation-Id": "inbound-request-id" }),
    );
    expect(echoed.headers.get("X-Correlation-Id")).toBe("inbound-request-id");
    const disabled = makeHandlers({ enabled: false }).handlers;
    const off = await disabled.create(postRequest(validBody));
    expect(off.headers.get("X-Correlation-Id")).toMatch(/^[A-Za-z0-9._-]{8,64}$/);
  });
});
