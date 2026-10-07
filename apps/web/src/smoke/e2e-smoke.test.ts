import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { Server, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseTestDatabaseEnv } from "@site-compliance/shared";
import { createPostgresPool } from "@site-compliance/database/postgres";
import { migrate } from "@site-compliance/database/migrations";
import { createScanApiHandlers, SCAN_CLIENT_COOKIE_NAME } from "../lib/scan-api/scan-api";
import type { ScanApiRequest } from "../lib/scan-api/scan-api";
import { createRealScanApiEntry, createSharedScanApiComposition } from "../lib/scan-api/compose";

const workerIndex = fileURLToPath(
  new URL("../../../../apps/worker/dist/index.js", import.meta.url),
);

/** The smoke test needs the dedicated local test database and the explicit reset opt-in. */
const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL);

function smokeDatabaseName(): string {
  return `scan_smoke_${randomBytes(4).toString("hex")}`;
}

/** Node/web stream typings are invariant; the boundary conversion is runtime-safe (Buffer is Uint8Array). */
function nodeBodyToWeb(body: Readable): ReadableStream<Uint8Array> | null {
  return Readable.toWeb(body) as ReadableStream<Uint8Array>;
}

/** Same boundary on the way out: write each web chunk directly, avoiding untyped conversions. */
async function pipeWebBody(
  body: ReadableStream<Uint8Array> | null,
  res: ServerResponse,
): Promise<void> {
  if (!body) {
    res.end();
    return;
  }
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
  }
  res.end();
}

async function startHttpServer(
  handlers: ReturnType<typeof createScanApiHandlers>,
): Promise<{ server: Server; baseUrl: string }> {
  const server = createServer(async (req, res) => {
    try {
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (value === undefined) continue;
        headers.set(name, Array.isArray(value) ? value.join(", ") : value);
      }
      const request: ScanApiRequest = {
        headers,
        body: req.method === "POST" ? nodeBodyToWeb(req) : null,
      };
      const url = new URL(req.url ?? "/", "http://127.0.0.1");
      let response: Response;
      if (req.method === "POST" && url.pathname === "/api/v1/scans")
        response = await handlers.create(request);
      else if (req.method === "GET" && url.pathname.startsWith("/api/v1/scans/"))
        response = await handlers.readStatus(
          request,
          decodeURIComponent(url.pathname.slice("/api/v1/scans/".length)),
        );
      else response = new Response(null, { status: 404 });
      const responseHeaders: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        responseHeaders[key] = value;
      });
      res.writeHead(response.status, responseHeaders);
      await pipeWebBody(response.body, res);
    } catch {
      res.writeHead(500);
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

function waitForExit(child: ChildProcess, timeoutMs: number): Promise<number | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve(null);
    }, timeoutMs);
    child.on("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
  });
}

interface TerminalResource {
  status?: string;
  /** The free projection a terminal scan carries: this route never returns the report. */
  preview?: { destination?: string | null; totalChecks?: number; commercial?: string };
}

async function pollUntilTerminal(
  baseUrl: string,
  scanId: string,
  cookieToken: string,
  timeoutMs: number,
): Promise<{ status: number; body: TerminalResource }> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const response = await fetch(`${baseUrl}/api/v1/scans/${encodeURIComponent(scanId)}`, {
      headers: { Cookie: `${SCAN_CLIENT_COOKIE_NAME}=${cookieToken}` },
    });
    if (response.status !== 200) return { status: response.status, body: {} };
    const body: TerminalResource = await response.json();
    if (
      body.status === "completed" ||
      body.status === "partial" ||
      body.status === "failed" ||
      Date.now() >= deadline
    )
      return { status: response.status, body };
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

const internalPatterns =
  /ownership|lease|fingerprint|password|client_scope|clientScopeHash|sha256/i;

describe.skipIf(!hasTestDatabase)("end-to-end smoke: UI contract, worker and PostgreSQL", () => {
  let adminPool: ReturnType<typeof createPostgresPool>;
  let databaseName: string | undefined;
  let worker: ChildProcess | undefined;
  let workerOutput = "";
  let server: Server | undefined;
  let baseUrl = "";
  let composition: ReturnType<typeof createSharedScanApiComposition> | undefined;
  let entryCreations = 0;

  beforeAll(async () => {
    const testConfig = parseTestDatabaseEnv(process.env);
    databaseName = smokeDatabaseName();
    const adminUrl = new URL(testConfig.DATABASE_URL);
    adminUrl.pathname = "/postgres";
    adminPool = createPostgresPool({
      DATABASE_URL: adminUrl.href,
      DATABASE_SSL: testConfig.DATABASE_SSL,
      SCAN_LEASE_MS: 120000,
    });
    try {
      await adminPool.query(`CREATE DATABASE ${databaseName}`);
      const smokeUrl = new URL(testConfig.DATABASE_URL);
      smokeUrl.pathname = `/${databaseName}`;
      const smokePool = createPostgresPool({
        DATABASE_URL: smokeUrl.href,
        DATABASE_SSL: testConfig.DATABASE_SSL,
        SCAN_LEASE_MS: 120000,
      });
      await migrate(smokePool);
      await smokePool.end();
      const testEnv = () => ({
        ...process.env,
        DATABASE_URL: smokeUrl.href,
        DATABASE_SSL: "disable",
        SCAN_LEASE_MS: "120000",
        // Explicit offline-smoke configuration: quotas stay disabled in the test environment.
        SCAN_RATE_LIMIT_ENABLED: "false",
        SCAN_RATE_LIMIT_BYPASS: "false",
      });
      composition = createSharedScanApiComposition({
        env: testEnv,
        createEntry: async () => {
          entryCreations++;
          return createRealScanApiEntry(testEnv)();
        },
      });
      const handlers = createScanApiHandlers(
        {
          isEnabled: () => true,
          loadApplication: composition.loadApplication,
          // No session exists in this offline smoke run: every caller is the anonymous scope of
          // its cookie, exactly as the real gate resolves it when authentication is not involved.
          resolveAccountId: async () => null,
        },
        { secureCookie: () => false },
      );
      const http = await startHttpServer(handlers);
      server = http.server;
      baseUrl = http.baseUrl;
      worker = spawn(process.execPath, [workerIndex], {
        cwd: fileURLToPath(new URL("../../../../apps/worker/", import.meta.url)),
        env: {
          ...process.env,
          NODE_ENV: "test",
          SCAN_REPOSITORY: "postgresql",
          WORKER_RUN_DAEMON: "true",
          WORKER_FIXTURE_EXECUTOR: "true",
          SCAN_NETWORK_ENABLED: "false",
          DATABASE_URL: smokeUrl.href,
          DATABASE_SSL: "disable",
          SCAN_LEASE_MS: "120000",
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      worker.stdout?.on("data", (chunk: Buffer) => {
        workerOutput += chunk.toString("utf8");
      });
      worker.stderr?.on("data", (chunk: Buffer) => {
        workerOutput += chunk.toString("utf8");
      });
      await new Promise<void>((resolve) => worker?.once("spawn", () => resolve()));
    } catch (error) {
      await cleanup();
      throw error;
    }
  });

  async function cleanup() {
    try {
      if (worker && worker.exitCode === null && worker.signalCode === null) {
        worker.kill("SIGTERM");
        await waitForExit(worker, 10000);
      }
    } catch {
      /* best effort */
    }
    try {
      await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
    } catch {
      /* best effort */
    }
    try {
      if (composition) await composition.dispose();
    } catch {
      /* best effort */
    }
    try {
      if (adminPool && databaseName && /^scan_smoke_[0-9a-f]{8}$/.test(databaseName)) {
        await adminPool.query(`DROP DATABASE IF EXISTS ${databaseName}`);
      }
    } catch {
      /* best effort */
    }
    try {
      if (adminPool) await adminPool.end();
    } catch {
      /* best effort */
    }
  }

  afterAll(cleanup);

  it("runs the whole flow: POST, cookie identity, replay, ownership, worker completion and clean shutdown", async () => {
    const scanBody = JSON.stringify({
      url: "https://example.com/",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "GB" }],
    });
    const postHeaders = {
      "Content-Type": "application/json",
      "Idempotency-Key": "smoke-key-1",
    };

    const first = await fetch(`${baseUrl}/api/v1/scans`, {
      method: "POST",
      headers: postHeaders,
      body: scanBody,
    });
    expect(first.status).toBe(202);
    const setCookie = first.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SCAN_CLIENT_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    const cookieToken = setCookie.match(new RegExp(`^${SCAN_CLIENT_COOKIE_NAME}=([^;]+)`))?.[1];
    expect(cookieToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    if (!cookieToken) throw new Error("Missing cookie token");
    const firstBody: { scanId: string } = await first.json();
    expect(firstBody.scanId).toBeTruthy();

    const replay = await fetch(`${baseUrl}/api/v1/scans`, {
      method: "POST",
      headers: { ...postHeaders, Cookie: `${SCAN_CLIENT_COOKIE_NAME}=${cookieToken}` },
      body: scanBody,
    });
    expect(replay.status).toBe(202);
    const replayBody: { scanId: string } = await replay.json();
    expect(replayBody.scanId).toBe(firstBody.scanId);

    const noCookie = await fetch(`${baseUrl}/api/v1/scans/${firstBody.scanId}`);
    expect(noCookie.status).toBe(404);
    const otherScope = await fetch(`${baseUrl}/api/v1/scans/${firstBody.scanId}`, {
      headers: { Cookie: `${SCAN_CLIENT_COOKIE_NAME}=${"Z".repeat(43)}` },
    });
    expect(otherScope.status).toBe(404);

    const terminal = await pollUntilTerminal(baseUrl, firstBody.scanId, cookieToken, 60_000);
    expect(terminal.status).toBe(200);
    const resource = terminal.body;
    expect(["completed", "partial"]).toContain(resource.status);
    // The polling contract carries the free preview, and nothing else: the complete report has its
    // own gated route and never appears in this answer.
    expect(resource.preview).toBeTruthy();
    expect(Object.hasOwn(resource, "report")).toBe(false);

    const responseText = JSON.stringify(terminal.body);
    expect(responseText).not.toContain('"report"');
    expect(responseText).not.toMatch(internalPatterns);
    expect(responseText).not.toContain(cookieToken);
    expect(responseText).not.toContain(
      createHash("sha256").update(cookieToken, "utf8").digest("hex"),
    );

    // Deterministic reuse proof: every request so far went through a single shared entry.
    expect(entryCreations).toBe(1);

    const second = await fetch(`${baseUrl}/api/v1/scans`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": "smoke-key-2",
        Cookie: `${SCAN_CLIENT_COOKIE_NAME}=${cookieToken}`,
      },
      body: scanBody,
    });
    expect(second.status).toBe(202);
    const secondBody: { scanId: string } = await second.json();
    expect(secondBody.scanId).not.toBe(firstBody.scanId);
    expect(entryCreations).toBe(1);

    expect(worker?.exitCode).toBeNull();
    expect(workerOutput).toContain("scan_completed");
    expect(workerOutput).not.toMatch(/https?:\/\//);

    if (!worker) throw new Error("Worker not started");
    worker.kill("SIGTERM");
    const exitCode = await waitForExit(worker, 10_000);
    if (process.platform === "win32") {
      // Windows force-terminates on SIGTERM; the job stays recoverable via the lease.
      expect(exitCode).toBeNull();
    } else {
      expect(exitCode).toBe(0);
      expect(workerOutput).toContain("worker_stopped");
    }
    worker = undefined;
  });
});
