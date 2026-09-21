import { beforeEach, describe, expect, it, vi } from "vitest";
import { canonicalSubmissionKey, parseOneShotEnv } from "@site-compliance/shared";
import type { ManagedScanJob } from "@site-compliance/shared";
import { createMemoryScanRepository } from "@site-compliance/database";
import { createTransport } from "@site-compliance/scanner-core/transport";
import type { NetworkIo } from "@site-compliance/scanner-core/transport";
import type { ScanLimits } from "@site-compliance/scanner-core";
import {
  ONE_SHOT_LIMITS,
  dryRunOneShot,
  loadOneShotAllowlist,
  normalizeOneShotHostname,
  oneShotSubmission,
  redactOneShotHostname,
  runOneShotControlScan,
  validateOneShotTarget,
} from "./one-shot.js";
import type { OneShotLogger } from "./one-shot.js";

const html = (body: string) =>
  `<!doctype html><html><head><title>One-shot fixture</title></head><body>${body}</body></html>`;

interface FakePage {
  body?: string;
  statusCode?: number;
  location?: string;
}
function fakeIo(
  route: (url: URL, request: number) => FakePage | Promise<FakePage>,
  addresses: (hostname: string) => string[] = () => ["8.8.8.8"],
) {
  const resolve = vi.fn(async (hostname: string) => addresses(hostname));
  const connected: string[] = [];
  let requests = 0;
  const connect = vi.fn(async (url: URL, selected: string) => {
    connected.push(url.href);
    const ordinal = ++requests;
    return {
      remoteAddress: selected,
      tls: null,
      close() {},
      send: async () => {
        const page = await route(url, ordinal);
        return {
          statusCode: page.statusCode ?? 200,
          headers: {
            "content-type": "text/html; charset=utf-8",
            ...(page.location ? { location: page.location } : {}),
          },
          body: {
            async *[Symbol.asyncIterator]() {
              yield Buffer.from(page.body ?? "");
            },
          },
        };
      },
    };
  });
  return { resolve, connect, connected };
}

const baseEnv = (overrides: Record<string, string> = {}) => ({
  NODE_ENV: "development",
  SCAN_ONE_SHOT: "true",
  SCAN_NETWORK_ENABLED: "true",
  SCAN_ONE_SHOT_URL: "https://example.com/",
  SCAN_ONE_SHOT_ALLOWLIST: "allowlist.json",
  // Legal seat and target markets are always declared: there is no default for either of them.
  SCAN_ONE_SHOT_OPERATOR_COUNTRY: "IT",
  SCAN_ONE_SHOT_TARGET_MARKETS: "IT",
  DATABASE_URL: "postgres://operator@localhost:5432/site_compliance_scanner_test",
  ...overrides,
});
/** The same declaration without the named variables: absence, not an empty value. */
const envWithout = (...keys: string[]) => {
  const env: Record<string, string> = baseEnv();
  for (const key of keys) delete env[key];
  return env;
};
const events: { event: string; [key: string]: unknown }[] = [];
const logger: OneShotLogger = {
  info: (event, fields) => events.push({ event, ...fields }),
};
function runDeps(io: NetworkIo, allowlistFile = '["example.com"]') {
  const poolEnd = vi.fn(async () => {});
  let ordinal = 0;
  return {
    input: baseEnv(),
    logger,
    allowlistPath: "allowlist.json",
    readAllowlistFile: vi.fn(async () => allowlistFile),
    createContext: vi.fn(() => ({
      pool: { end: poolEnd },
      repository: createMemoryScanRepository(),
    })),
    id: () => `one-shot-${++ordinal}`,
    claimToken: () => `claim-${++ordinal}`,
    clock: () => "2026-09-21T09:00:00Z",
    createTransport: (limits: ScanLimits) => createTransport(io, limits),
    poolEnd,
  };
}

beforeEach(() => {
  events.length = 0;
  vi.useRealTimers();
});

describe("one-shot allowlist and target validation", () => {
  it("normalizes hostnames for exact comparison only", () => {
    expect(normalizeOneShotHostname("WWW.Example.COM.")).toBe("www.example.com");
    expect(normalizeOneShotHostname(" example.com ")).toBe("example.com");
  });
  it("redacts a declared host down to its final label", () => {
    expect(redactOneShotHostname("www.example.com")).toBe("***.com");
    expect(redactOneShotHostname(" example.COM. ")).toBe("***.com");
    expect(redactOneShotHostname("localhost")).toBe("***");
  });
  it("loads a strict JSON array of exact hostnames, failing closed on anything else", async () => {
    await expect(loadOneShotAllowlist("x", async () => "nope")).rejects.toThrow(
      "missing or invalid",
    );
    await expect(loadOneShotAllowlist("x", async () => "{}")).rejects.toThrow("between 1 and 50");
    await expect(loadOneShotAllowlist("x", async () => '["*.example.com"]')).rejects.toThrow(
      "hostname is invalid",
    );
    await expect(loadOneShotAllowlist("x", async () => '["example.com", 7]')).rejects.toThrow(
      "hostname is invalid",
    );
    const hosts = await loadOneShotAllowlist("x", async () => '["example.com","www.example.com"]');
    expect([...hosts]).toEqual(["example.com", "www.example.com"]);
  });
  it("accepts only HTTPS targets without query, matching the allowlist exactly", () => {
    const allowlist = new Set(["example.com"]);
    expect(validateOneShotTarget("https://example.com/pagina", allowlist)).toBe(
      "https://example.com/pagina",
    );
    for (const invalid of [
      "http://example.com/",
      "https://example.com/?q=1",
      "https://other.example/",
      "https://example.com:8443/",
      "https://user:pass@example.com/",
    ])
      expect(() => validateOneShotTarget(invalid, allowlist)).toThrow();
  });
});

describe("declared legal seat and target markets", () => {
  const submissionOf = (overrides: Record<string, string>) =>
    oneShotSubmission(parseOneShotEnv(baseEnv(overrides)));
  it("resolves exactly the declared seat and markets, with no default and no domain guess", () => {
    const submission = submissionOf({
      SCAN_ONE_SHOT_OPERATOR_COUNTRY: "GB",
      SCAN_ONE_SHOT_TARGET_MARKETS: "FR,IT",
    });
    // The host is a `.com` and the seat is GB: neither of them adds a market of its own.
    expect(submission.request).toEqual({
      url: "https://example.com/",
      operatorCountry: "GB",
      targetMarkets: [
        { kind: "country", countryCode: "FR" },
        { kind: "country", countryCode: "IT" },
      ],
    });
    expect(submission.catalogVersion).toBe("1.4.0");
    // Markets never fall back to the seat: declaring FR alone keeps exactly FR.
    expect(submissionOf({ SCAN_ONE_SHOT_TARGET_MARKETS: "FR" }).request.targetMarkets).toEqual([
      { kind: "country", countryCode: "FR" },
    ]);
  });
  it("deduplicates through the shared canonical rule instead of appending", () => {
    expect(
      submissionOf({ SCAN_ONE_SHOT_TARGET_MARKETS: "IT,IT,FR" }).request.targetMarkets,
    ).toEqual([
      { kind: "country", countryCode: "FR" },
      { kind: "country", countryCode: "IT" },
    ]);
    expect(
      submissionOf({ SCAN_ONE_SHOT_TARGET_MARKETS: "worldwide,worldwide" }).request.targetMarkets,
    ).toEqual([{ kind: "worldwide" }]);
  });
  it("accepts worldwide alone and refuses it mixed with any other market", () => {
    expect(
      submissionOf({ SCAN_ONE_SHOT_TARGET_MARKETS: "worldwide" }).request.targetMarkets,
    ).toEqual([{ kind: "worldwide" }]);
    for (const mixed of ["worldwide,IT", "IT,worldwide", "worldwide,GB,IT"])
      expect(() => submissionOf({ SCAN_ONE_SHOT_TARGET_MARKETS: mixed })).toThrow(
        "Invalid one-shot submission fields: targetMarkets",
      );
  });
  it("refuses a missing, empty or malformed declaration", () => {
    for (const refused of [
      envWithout("SCAN_ONE_SHOT_OPERATOR_COUNTRY"),
      baseEnv({ SCAN_ONE_SHOT_OPERATOR_COUNTRY: "" }),
      baseEnv({ SCAN_ONE_SHOT_OPERATOR_COUNTRY: "it" }),
      baseEnv({ SCAN_ONE_SHOT_OPERATOR_COUNTRY: "ITA" }),
      envWithout("SCAN_ONE_SHOT_TARGET_MARKETS"),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: "" }),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: " " }),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: ",," }),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: "IT," }),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: "it" }),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: "europe" }),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: "WORLDWIDE" }),
      envWithout("SCAN_ONE_SHOT_URL"),
      baseEnv({ SCAN_ONE_SHOT_URL: "" }),
    ])
      expect(() => oneShotSubmission(parseOneShotEnv(refused))).toThrow();
  });
  it("never echoes a declared value in its own error message", () => {
    expect(() => submissionOf({ SCAN_ONE_SHOT_TARGET_MARKETS: "secret-markets" })).toThrow(
      "One-shot target markets are invalid",
    );
    expect(() => submissionOf({ SCAN_ONE_SHOT_URL: "file:///etc/passwd" })).toThrow(
      "Invalid one-shot submission fields: url",
    );
  });
});

describe("one-shot dry run", () => {
  it("validates configuration, allowlist and budgets without opening anything", async () => {
    const summary = await dryRunOneShot({
      input: baseEnv(),
      logger,
      allowlistPath: "allowlist.json",
      readAllowlistFile: async () => '["example.com"]',
    });
    expect(summary).toMatchObject({
      hostname: "***.com",
      allowlistedHosts: 1,
      operatorCountry: "IT",
      targetMarkets: ["IT"],
      catalogVersion: "1.4.0",
      budgets: ONE_SHOT_LIMITS,
    });
    expect(events.map((event) => event.event)).toEqual(["one_shot_dry_run_ok"]);
    // The summary shows declared codes and a redacted host only: never the host or a URL in full.
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain("example.com");
    expect(serialized).not.toContain("https://");
  });
  it("works without DATABASE_URL and refuses invalid configuration", async () => {
    await expect(
      dryRunOneShot({
        input: { ...baseEnv(), DATABASE_URL: "" },
        logger,
        allowlistPath: "allowlist.json",
        readAllowlistFile: async () => '["example.com"]',
      }),
    ).resolves.toBeDefined();
    for (const refused of [
      baseEnv({ NODE_ENV: "production" }),
      baseEnv({ SCAN_ONE_SHOT: "false" }),
      baseEnv({ SCAN_NETWORK_ENABLED: "false" }),
      baseEnv({ SCAN_ONE_SHOT_URL: "http://example.com/" }),
      baseEnv({ SCAN_ONE_SHOT_URL: "https://not-listed.example/" }),
      baseEnv({ SCAN_ONE_SHOT_URL: "https://example.com/?q=1" }),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: "it" }),
    ])
      await expect(
        dryRunOneShot({
          input: refused,
          logger,
          allowlistPath: "allowlist.json",
          readAllowlistFile: async () => '["example.com"]',
        }),
      ).rejects.toThrow();
  });
  it("validates the whole declared submission and opens nothing to do it", async () => {
    const readAllowlistFile = vi.fn(async () => '["example.com"]');
    const summary = await dryRunOneShot({
      input: baseEnv({
        DATABASE_URL: "",
        SCAN_ONE_SHOT_OPERATOR_COUNTRY: "GB",
        SCAN_ONE_SHOT_TARGET_MARKETS: "worldwide",
      }),
      logger,
      allowlistPath: "allowlist.json",
      readAllowlistFile,
    });
    expect(summary).toMatchObject({
      hostname: "***.com",
      operatorCountry: "GB",
      targetMarkets: ["worldwide"],
    });
    expect(readAllowlistFile).toHaveBeenCalledTimes(1);
    // A declaration that the shared schema refuses is refused before the allowlist file is read:
    // no DNS, no pool, no repository and not even a local file is touched by an invalid one.
    for (const refused of [
      envWithout("SCAN_ONE_SHOT_OPERATOR_COUNTRY"),
      envWithout("SCAN_ONE_SHOT_TARGET_MARKETS"),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: "" }),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: "worldwide,IT" }),
      baseEnv({ SCAN_ONE_SHOT_OPERATOR_COUNTRY: "ITA" }),
    ])
      await expect(
        dryRunOneShot({
          input: refused,
          logger,
          allowlistPath: "allowlist.json",
          readAllowlistFile,
        }),
      ).rejects.toThrow();
    expect(readAllowlistFile).toHaveBeenCalledTimes(1);
  });
});

describe("one-shot controlled scan over a fake resolver and transport", () => {
  it("collects, evaluates with catalog 1.4.0, persists and closes the pool exactly once", async () => {
    const io = fakeIo((url) =>
      url.pathname === "/"
        ? {
            body: html(
              '<p>Contenuto riservato MARKER-123</p><a href="/privacy">Privacy</a><form id="contatti" method="post" action="/invia"><input name="email" type="email" required><textarea name="message"></textarea><button type="submit">Invia</button></form>',
            ),
          }
        : { body: html('<a href="/">Home</a>') },
    );
    const deps = runDeps(io);
    const job = await runOneShotControlScan(deps);
    expect(job).toMatchObject({ status: "partial", phase: "completed", catalogVersion: "1.4.0" });
    expect(job.report?.evaluationRun?.catalogVersion).toBe("1.4.0");
    expect(job.report?.rules).toHaveLength(21);
    expect(deps.poolEnd).toHaveBeenCalledTimes(1);
    expect(io.connected).toHaveLength(2);
    const names = events.map((event) => event.event);
    expect(names).toEqual([
      "one_shot_submitted",
      "one_shot_phase",
      "one_shot_phase",
      "one_shot_completed",
    ]);
    // Sanitized logging: no URL, no page content, only job id, phases, counts and codes.
    const serialized = JSON.stringify(events);
    expect(serialized).not.toContain("example.com");
    expect(serialized).not.toContain("MARKER-123");
    expect(serialized).not.toContain("Contenuto");
    expect(serialized).not.toContain("privacy");
    expect(serialized).not.toContain("email");
  });
  it("refuses a host outside the allowlist before any DNS or connection", async () => {
    const io = fakeIo(() => ({ body: html("") }));
    const deps = runDeps(io);
    await expect(
      runOneShotControlScan({
        ...deps,
        input: baseEnv({ SCAN_ONE_SHOT_URL: "https://evil.example/" }),
      }),
    ).rejects.toThrow("Hostname is not in the one-shot allowlist");
    expect(io.resolve).not.toHaveBeenCalled();
    expect(io.connect).not.toHaveBeenCalled();
    expect(deps.createContext).not.toHaveBeenCalled();
  });
  it("blocks an external redirect before resolving or dialing the destination", async () => {
    const io = fakeIo((url) =>
      url.pathname === "/"
        ? { statusCode: 302, location: "https://evil.example/steal" }
        : { body: html("") },
    );
    const deps = runDeps(io);
    const job = await runOneShotControlScan(deps);
    expect(job.status).toBe("partial");
    expect(io.resolve.mock.calls.flat()).not.toContain("evil.example");
    expect(io.connected.some((href) => href.includes("evil.example"))).toBe(false);
    const scan = job.report?.evidence.find((item) => item.data.recordType === "scan");
    expect(scan?.data.reason).toBe("redirect_policy_blocked");
  });
  it("follows a redirect to an allowlisted www hostname", async () => {
    const io = fakeIo((url) =>
      url.pathname === "/"
        ? { statusCode: 302, location: "https://www.example.com/home" }
        : { body: html('<a href="/privacy">Privacy</a>') },
    );
    const deps = runDeps(io, '["example.com","www.example.com"]');
    const job = await runOneShotControlScan(deps);
    expect(job.status).toBe("partial");
    expect(io.connected.some((href) => href.startsWith("https://www.example.com/"))).toBe(true);
    expect(
      job.report?.evidence.find((item) => item.data.recordType === "scan")?.data.reason,
    ).not.toBe("redirect_policy_blocked");
  });
  it.each([
    ["private IP", () => ["10.0.0.1"]],
    ["mixed public/private DNS", () => ["8.8.8.8", "10.0.0.1"]],
  ])("blocks a %s answer with the sanitized unsafe_dns code", async (_name, addresses) => {
    const io = fakeIo(() => ({ body: html("") }), addresses);
    const deps = runDeps(io);
    const job = await runOneShotControlScan(deps);
    expect(io.connect).not.toHaveBeenCalled();
    expect(job.report?.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "unsafe_dns",
    );
  });
  it("reports a TLS handshake failure as a sanitized network error", async () => {
    const io = fakeIo(() => ({ body: html("") }));
    io.connect.mockRejectedValueOnce(new Error("TLS handshake failed"));
    const deps = runDeps(io);
    const job = await runOneShotControlScan(deps);
    expect(job.report?.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "network_error",
    );
    expect(JSON.stringify(events)).not.toContain("TLS handshake failed");
  });
  it("stops at the three-page budget with an explicit page_limit reason", async () => {
    const io = fakeIo((_url, request) => ({
      body: html(
        Array.from({ length: 5 }, (_, index) => `<a href="/p-${request}-${index}">Page</a>`).join(
          "",
        ),
      ),
    }));
    const deps = runDeps(io);
    const job = await runOneShotControlScan(deps);
    const scan = job.report?.evidence.find((item) => item.data.recordType === "scan");
    expect(scan?.data).toMatchObject({
      pagesAttempted: 3,
      reason: "page_limit",
      status: "partial",
    });
    expect(io.connected).toHaveLength(3);
  });
  it("stops at the ten-request budget before the eleventh hop is dialed", async () => {
    // Three pages of four hops each: the eleventh hop is refused before any dial.
    const io = fakeIo((url) => {
      if (url.pathname === "/") return { statusCode: 302, location: "/a1" };
      const match = /^\/([abc])(\d+)$/.exec(url.pathname);
      if (!match) return { body: html("") };
      const base = match[1];
      const hop = Number(match[2]);
      if (hop >= 4) {
        const next = base === "a" ? "/b1" : base === "b" ? "/c1" : null;
        return { body: html(next ? `<a href="${next}">Next</a>` : "") };
      }
      return { statusCode: 302, location: `/${base}${hop + 1}` };
    });
    const deps = runDeps(io);
    const job = await runOneShotControlScan(deps);
    expect(io.connected).toHaveLength(10);
    expect(job.report?.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "scan_limit_exceeded",
    );
  });
  it("rejects a response larger than the one-shot per-response budget", async () => {
    const oversized = Buffer.alloc(ONE_SHOT_LIMITS.maxResponseBytes + 1, 97);
    const io = fakeIo(() => ({ body: oversized.toString("latin1") }));
    const deps = runDeps(io);
    const job = await runOneShotControlScan(deps);
    expect(job.report?.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "response_too_large",
    );
  });
  it("rejects cumulative bytes beyond the one-shot total budget", async () => {
    // Every hop streams 600 KiB, all within the 1 MiB per-response budget: the session total
    // of 3 MiB is exceeded on the sixth hop of the redirect chain.
    const chunk = "x".repeat(600 * 1024);
    const io = fakeIo((url) => {
      if (url.pathname === "/") return { body: chunk, statusCode: 302, location: "/a1" };
      const hop = Number(url.pathname.slice(2));
      if (!Number.isInteger(hop) || hop >= 5)
        return { body: chunk + html('<a href="/done">Done</a>') };
      return { body: chunk, statusCode: 302, location: `/a${hop + 1}` };
    });
    const deps = runDeps(io);
    const job = await runOneShotControlScan(deps);
    expect(job.report?.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "response_too_large",
    );
  });
  it("aborts a hanging scan at the one-shot request timeout with the sanitized timeout code", async () => {
    vi.useFakeTimers();
    const io = fakeIo(() => ({ body: html("") }));
    io.connect.mockImplementation(async (_url: URL, selected: string) => ({
      remoteAddress: selected,
      tls: null,
      close() {},
      send: () => new Promise(() => {}),
    }));
    const deps = runDeps(io);
    const result = runOneShotControlScan(deps);
    await vi.advanceTimersByTimeAsync(ONE_SHOT_LIMITS.requestTimeoutMs + 1000);
    const job = await result;
    expect(job.report?.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "timeout",
    );
    expect(deps.poolEnd).toHaveBeenCalledTimes(1);
  });
  it("aborts a slow scan at the 30-second one-shot deadline with the cancelled code", async () => {
    vi.useFakeTimers();
    const io = fakeIo(() => ({ body: html("") }));
    // Every hop resolves after 8 s: each is under the 10 s per-request timeout, so the 30 s
    // session deadline is what aborts the second page before its hop completes.
    io.connect.mockImplementation(async (url: URL, selected: string) => {
      const redirect =
        url.pathname === "/"
          ? "/a1"
          : url.pathname === "/b1"
            ? "/b2"
            : url.pathname === "/c1"
              ? "/c2"
              : undefined;
      const body =
        url.pathname === "/a1"
          ? '<a href="/b1">Next</a>'
          : url.pathname === "/b2"
            ? '<a href="/c1">Next</a>'
            : "";
      return {
        remoteAddress: selected,
        tls: null,
        close() {},
        send: () =>
          new Promise((resolve) =>
            setTimeout(() => {
              resolve({
                statusCode: redirect ? 302 : 200,
                headers: {
                  "content-type": "text/html; charset=utf-8",
                  ...(redirect ? { location: redirect } : {}),
                },
                body: {
                  async *[Symbol.asyncIterator]() {
                    yield Buffer.from(html(body));
                  },
                },
              });
            }, 8000),
          ),
      };
    });
    const deps = runDeps(io);
    const result = runOneShotControlScan(deps);
    await vi.advanceTimersByTimeAsync(ONE_SHOT_LIMITS.scanTimeoutMs + 1000);
    const job = await result;
    expect(job.report?.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "cancelled",
    );
    expect(deps.poolEnd).toHaveBeenCalledTimes(1);
  });
  it("closes the pool and reports a sanitized failure when the executor fails", async () => {
    const io = fakeIo(() => ({ body: html("") }));
    const deps = runDeps(io);
    deps.createTransport = () => {
      throw new Error("transport factory exploded");
    };
    const job = await runOneShotControlScan(deps);
    expect(job.status).toBe("failed");
    expect(deps.poolEnd).toHaveBeenCalledTimes(1);
    const failed = events.find((event) => event.event === "one_shot_failed");
    expect(failed).toMatchObject({ code: "internal_error" });
    expect(JSON.stringify(events)).not.toContain("transport factory exploded");
  });
  it("keeps every one-shot log event on the sanitized allowlist", async () => {
    const io = fakeIo((url) =>
      url.pathname === "/" ? { body: html('<a href="/privacy">Privacy</a>') } : { body: html("") },
    );
    const deps = runDeps(io);
    await runOneShotControlScan(deps);
    const allowedEvents = new Set([
      "one_shot_submitted",
      "one_shot_phase",
      "one_shot_completed",
      "one_shot_failed",
    ]);
    for (const event of events) expect(allowedEvents.has(event.event)).toBe(true);
  });
});

describe("one-shot declared geography end to end", () => {
  const linking = () => fakeIo(() => ({ body: html('<a href="/privacy">Privacy</a>') }));
  const runWith = (overrides: Record<string, string>) =>
    runOneShotControlScan({ ...runDeps(linking()), input: baseEnv(overrides) });
  const decisionsFor = (job: ManagedScanJob, code: string) => {
    const ids = new Set(
      (job.report?.rules ?? [])
        .filter((rule) => rule.jurisdiction.code === code)
        .map((rule) => rule.id),
    );
    const found = (job.report?.evaluationRun?.applicability ?? []).filter((item) =>
      ids.has(item.ruleId),
    );
    expect(found.length).toBeGreaterThan(0);
    return found;
  };
  it("persists and reports the resolved submission, never a re-derived one", async () => {
    const declared = {
      SCAN_ONE_SHOT_OPERATOR_COUNTRY: "GB",
      SCAN_ONE_SHOT_TARGET_MARKETS: "FR,IT",
    };
    const job = await runWith(declared);
    const resolved = oneShotSubmission(parseOneShotEnv(baseEnv(declared)));
    // The stored job, the report snapshot and the idempotency fingerprint all read the resolved
    // declaration: no second resolution, no default and no completion of the declared values.
    expect(job.request).toEqual(resolved.request);
    expect(job.report?.job.request).toEqual(resolved.request);
    expect(canonicalSubmissionKey(job)).toBe(canonicalSubmissionKey(resolved));
    expect(job.request.operatorCountry).toBe("GB");
    expect(job.request.targetMarkets).toEqual([
      { kind: "country", countryCode: "FR" },
      { kind: "country", countryCode: "IT" },
    ]);
    // Declared codes may be logged; the host may not.
    expect(events.find((event) => event.event === "one_shot_submitted")).toMatchObject({
      operatorCountry: "GB",
      targetMarkets: ["FR", "IT"],
    });
    expect(JSON.stringify(events)).not.toContain("example.com");
  });
  it("refuses a missing or incompatible declaration before any allowlist, DNS or pool use", async () => {
    const io = fakeIo(() => ({ body: html("") }));
    const deps = runDeps(io);
    for (const refused of [
      envWithout("SCAN_ONE_SHOT_OPERATOR_COUNTRY"),
      envWithout("SCAN_ONE_SHOT_TARGET_MARKETS"),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: "" }),
      baseEnv({ SCAN_ONE_SHOT_TARGET_MARKETS: "worldwide,IT" }),
      baseEnv({ SCAN_ONE_SHOT_OPERATOR_COUNTRY: "ITA" }),
    ])
      await expect(runOneShotControlScan({ ...deps, input: refused })).rejects.toThrow();
    expect(deps.readAllowlistFile).not.toHaveBeenCalled();
    expect(deps.createContext).not.toHaveBeenCalled();
    expect(io.resolve).not.toHaveBeenCalled();
    expect(io.connect).not.toHaveBeenCalled();
  });
  it("decides applicability only from the declared seat and markets", async () => {
    const italy = await runWith({});
    const britain = await runWith({
      SCAN_ONE_SHOT_OPERATOR_COUNTRY: "GB",
      SCAN_ONE_SHOT_TARGET_MARKETS: "GB",
    });
    const worldwide = await runWith({ SCAN_ONE_SHOT_TARGET_MARKETS: "worldwide" });
    // Identical evidence: only the declaration changes which jurisdictions are in scope.
    expect(decisionsFor(italy, "EU").some((item) => item.status === "applicable")).toBe(true);
    expect(decisionsFor(italy, "GB").every((item) => item.status === "not_applicable")).toBe(true);
    expect(decisionsFor(britain, "GB").some((item) => item.status === "applicable")).toBe(true);
    expect(decisionsFor(britain, "EU").every((item) => item.status === "not_applicable")).toBe(
      true,
    );
    // `worldwide` keeps the shared semantics: every supported scope, never a legal conclusion.
    for (const code of ["EU", "GB"])
      expect(
        decisionsFor(worldwide, code).every(
          (item) => item.status === "applicable" && item.reason === "worldwide",
        ),
      ).toBe(true);
    expect(decisionsFor(worldwide, "GLOBAL").every((item) => item.reason === "global")).toBe(true);
    // A declaration that names no EU or GB country never makes those rules applicable: the
    // uncovered ordinance stays undetermined for human review, never a guessed declaration.
    const outside = await runWith({
      SCAN_ONE_SHOT_OPERATOR_COUNTRY: "US",
      SCAN_ONE_SHOT_TARGET_MARKETS: "US",
    });
    for (const code of ["EU", "GB"])
      expect(decisionsFor(outside, code).some((item) => item.status === "applicable")).toBe(false);
  });
});
