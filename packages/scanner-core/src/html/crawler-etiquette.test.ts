import { describe, expect, it, vi } from "vitest";
import type { ScanJob } from "@site-compliance/shared";
import { createTransport } from "../transport/index.js";
import type { NetworkIo } from "../transport/index.js";
import { narrowScanLimits } from "../security.js";
import { createStaticHtmlCollector } from "./collector.js";
import { ROBOTS_LIMITS } from "./robots.js";

const at = "2026-09-21T09:00:00.000Z";
const job: ScanJob = {
  id: "etiquette-job",
  status: "queued",
  createdAt: at,
  request: {
    url: "https://example.com/",
    operatorCountry: "IT",
    targetMarkets: [{ kind: "country", countryCode: "IT" }],
  },
};
const signal = () => new AbortController().signal;
const html = (body: string) =>
  `<!doctype html><html><head><title>Fixture</title></head><body>${body}</body></html>`;

function harness(
  route: (
    url: URL,
    request: number,
  ) => {
    statusCode?: number;
    contentType?: string;
    body?: string;
  },
  limits = narrowScanLimits({ maxPages: 3 }),
) {
  const connected: { url: string; headers: Record<string, string> | undefined }[] = [];
  let requests = 0;
  const resolve = vi.fn(async () => ["8.8.8.8"]);
  const io: NetworkIo = {
    resolve,
    connect: async (url, selected, _signal, headers) => {
      connected.push({ url: url.href, headers });
      const ordinal = ++requests;
      return {
        remoteAddress: selected,
        tls: null,
        close() {},
        send: async () => {
          const page = route(url, ordinal);
          const body = Buffer.from(page.body ?? "");
          return {
            statusCode: page.statusCode ?? 200,
            headers: { "content-type": page.contentType ?? "text/html; charset=utf-8" },
            body: {
              async *[Symbol.asyncIterator]() {
                yield body;
              },
            },
          };
        },
      };
    },
  };
  return { connected, resolve, io, limits };
}

const UA = "site-compliance-scanner/0.1.0 (+https://example.com/crawler-info)";
const robotsOpts = { enabled: true, userAgent: UA };

describe("crawler etiquette in the static HTML collector", () => {
  it("sends the validated User-Agent on every request, robots included", async () => {
    const h = harness((url) =>
      url.pathname === "/robots.txt"
        ? { contentType: "text/plain", body: "User-agent: *\nDisallow:\n" }
        : { body: html('<a href="/privacy">Privacy</a>') },
    );
    const collector = createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, h.limits, { userAgent: UA }),
      robots: robotsOpts,
    });
    const result = await collector.collect(job, signal());
    expect(result.evidence.length).toBeGreaterThan(0);
    expect(h.connected.length).toBeGreaterThanOrEqual(2);
    for (const entry of h.connected) expect(entry.headers?.["user-agent"]).toBe(UA);
  });
  it("defaults to the application token, never a browser impersonation", async () => {
    const h = harness((url) =>
      url.pathname === "/robots.txt"
        ? { contentType: "text/plain", body: "" }
        : { body: html('<a href="/privacy">Privacy</a>') },
    );
    const collector = createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, h.limits),
      robots: { enabled: true, userAgent: "site-compliance-scanner/0.1.0" },
    });
    await collector.collect(job, signal());
    for (const entry of h.connected)
      expect(entry.headers?.["user-agent"]).toBe("site-compliance-scanner/0.1.0");
    expect(JSON.stringify(h.connected)).not.toMatch(/Mozilla|Chrome|Safari|curl/i);
  });
  it("fetches robots once, never requests disallowed pages and records only counts", async () => {
    const h = harness((url) => {
      if (url.pathname === "/robots.txt")
        return { contentType: "text/plain", body: "User-agent: *\nDisallow: /private\n" };
      if (url.pathname === "/")
        return {
          body: html('<a href="/private">Segreto</a><a href="/public">Pubblico</a>'),
        };
      return { body: html('<a href="/">Home</a>') };
    });
    const collector = createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, h.limits),
      robots: robotsOpts,
    });
    const result = await collector.collect(job, signal());
    const robotsFetches = h.connected.filter((entry) => entry.url.endsWith("/robots.txt"));
    expect(robotsFetches).toHaveLength(1);
    expect(h.connected.some((entry) => entry.url.includes("/private"))).toBe(false);
    expect(h.connected.some((entry) => entry.url.endsWith("/public"))).toBe(true);
    expect(result.limitations.join(" ")).toContain("robots_blocked_candidates: 1");
    // No content of the robots file, no blocked URL and no User-Agent reach the report.
    const serialized = JSON.stringify(result.evidence) + JSON.stringify(result.limitations);
    expect(serialized).not.toContain("/private");
    expect(serialized).not.toContain("crawler-info");
  });
  it("never connects when robots forbids the homepage", async () => {
    const h = harness((url) =>
      url.pathname === "/robots.txt"
        ? { contentType: "text/plain", body: "User-agent: *\nDisallow: /\n" }
        : { body: html("") },
    );
    const collector = createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, h.limits),
      robots: robotsOpts,
    });
    const result = await collector.collect(job, signal());
    expect(h.connected.map((entry) => entry.url)).toEqual(["https://example.com/robots.txt"]);
    const scan = result.evidence.find(
      (item) => item.collector.id === "html-static" && item.data.recordType === "scan",
    );
    expect(scan?.data.reason).toBe("robots_disallowed");
  });
  it("blocks prudently on 401/403/429 without any retry", async () => {
    for (const [statusCode, reason] of [
      [401, "robots_http_401"],
      [403, "robots_http_403"],
      [429, "robots_http_429"],
    ] as const) {
      const h = harness((url) =>
        url.pathname === "/robots.txt"
          ? { statusCode, contentType: "text/plain", body: "" }
          : { body: html("") },
      );
      const collector = createStaticHtmlCollector({
        clock: () => at,
        transport: createTransport(h.io, h.limits),
        robots: robotsOpts,
      });
      const result = await collector.collect(job, signal());
      expect(h.connected).toHaveLength(1); // one robots attempt, no page request, no retry
      const scan = result.evidence.find(
        (item) => item.collector.id === "html-static" && item.data.recordType === "scan",
      );
      expect(scan?.data.reason).toBe(reason);
      expect(result.limitations.join(" ")).toContain("nessun contenuto è stato letto");
    }
  });
  it("fails closed on 5xx, oversized files and blocked redirects", async () => {
    const fiveHundred = harness((url) =>
      url.pathname === "/robots.txt"
        ? { statusCode: 500, contentType: "text/plain", body: "" }
        : { body: html("") },
    );
    let result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(fiveHundred.io, fiveHundred.limits),
      robots: robotsOpts,
    }).collect(job, signal());
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "robots_http_5xx",
    );
    const oversized = harness((url) =>
      url.pathname === "/robots.txt"
        ? { contentType: "text/plain", body: "x".repeat(ROBOTS_LIMITS.maxBytes + 1) }
        : { body: html("") },
    );
    result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(oversized.io, oversized.limits),
      robots: robotsOpts,
    }).collect(job, signal());
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "robots_too_large",
    );
    const redirect = harness((url) =>
      url.pathname === "/robots.txt"
        ? { statusCode: 302, contentType: "text/plain", body: "https://evil.example/robots.txt" }
        : { body: html("") },
    );
    result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(redirect.io, redirect.limits),
      robots: robotsOpts,
    }).collect(job, signal());
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "robots_redirect_blocked",
    );
    expect(redirect.resolve.mock.calls.flat()).not.toContain("evil.example");
  });
  it("counts the robots fetch against the request budget", async () => {
    const tight = narrowScanLimits({ maxPages: 3, maxRequests: 2 });
    const h = harness(
      (url) =>
        url.pathname === "/robots.txt"
          ? { contentType: "text/plain", body: "User-agent: *\nDisallow:\n" }
          : { body: html('<a href="/privacy">Privacy</a><a href="/terms">Terms</a>') },
      tight,
    );
    const result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, tight),
      robots: robotsOpts,
    }).collect(job, signal());
    // robots + homepage consumed the two allowed requests; the next page hits the budget.
    expect(h.connected).toHaveLength(2);
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "scan_limit_exceeded",
    );
  });
  it("paces every request to the same origin through the injected pacer", async () => {
    const h = harness((url) =>
      url.pathname === "/robots.txt"
        ? { contentType: "text/plain", body: "User-agent: *\nDisallow:\n" }
        : { body: html('<a href="/privacy">Privacy</a>') },
    );
    const waited: string[] = [];
    const collector = createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, h.limits),
      robots: robotsOpts,
      pacer: {
        wait: async (origin) => {
          waited.push(origin);
        },
      },
    });
    await collector.collect(job, signal());
    expect(waited).toEqual(["https://example.com", "https://example.com", "https://example.com"]);
    expect(waited.length).toBe(h.connected.length);
  });
});

interface StreamingRoute {
  statusCode?: number;
  contentType?: string;
  headers?: Record<string, string>;
  body?: string | (() => AsyncIterable<Uint8Array>);
}

const chunksIter = (chunks: readonly Uint8Array[]) => ({
  async *[Symbol.asyncIterator]() {
    for (const chunk of chunks) yield chunk;
  },
});

function streamingHarness(route: (url: URL, request: number) => StreamingRoute) {
  const connected: string[] = [];
  let requests = 0;
  const resolve = vi.fn(async () => ["8.8.8.8"]);
  const io: NetworkIo = {
    resolve,
    connect: async (url, selected) => {
      connected.push(url.href);
      const ordinal = ++requests;
      return {
        remoteAddress: selected,
        tls: null,
        close() {},
        send: async () => {
          const page = route(url, ordinal);
          const bodySource = page.body;
          return {
            statusCode: page.statusCode ?? 200,
            headers: {
              "content-type": page.contentType ?? "text/html; charset=utf-8",
              ...page.headers,
            },
            body:
              typeof bodySource === "function"
                ? bodySource()
                : {
                    async *[Symbol.asyncIterator]() {
                      yield Buffer.from(bodySource ?? "");
                    },
                  },
          };
        },
      };
    },
  };
  return { connected, resolve, io };
}

describe("robots streaming limits", () => {
  it("rejects a Content-Length over the 500 KiB cap before reading a single byte", async () => {
    let bodyPulled = false;
    const h = streamingHarness((url) =>
      url.pathname === "/robots.txt"
        ? {
            contentType: "text/plain; charset=utf-8",
            headers: { "content-length": String(ROBOTS_LIMITS.maxBytes + 1) },
            body: () => ({
              async *[Symbol.asyncIterator]() {
                bodyPulled = true;
                yield new Uint8Array(1);
              },
            }),
          }
        : { body: html("") },
    );
    const result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, narrowScanLimits({ maxPages: 3 })),
      robots: robotsOpts,
    }).collect(job, signal());
    expect(bodyPulled).toBe(false);
    expect(h.connected).toEqual(["https://example.com/robots.txt"]);
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "robots_too_large",
    );
  });
  it("stops a chunked body at the first chunk beyond the 500 KiB cap", async () => {
    let pulledBytes = 0;
    const h = streamingHarness((url) =>
      url.pathname === "/robots.txt"
        ? {
            contentType: "text/plain; charset=utf-8",
            body: () => ({
              async *[Symbol.asyncIterator]() {
                while (pulledBytes < 3 * ROBOTS_LIMITS.maxBytes) {
                  pulledBytes += 8 * 1024;
                  yield new Uint8Array(8 * 1024);
                }
              },
            }),
          }
        : { body: html("") },
    );
    const result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, narrowScanLimits({ maxPages: 3 })),
      robots: robotsOpts,
    }).collect(job, signal());
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "robots_too_large",
    );
    // The session stops mid-stream: at most one chunk beyond the cap was read.
    expect(pulledBytes).toBeLessThanOrEqual(ROBOTS_LIMITS.maxBytes + 8 * 1024);
  });
  it("accepts a robots file of exactly 512000 bytes, the RFC §2.5 minimum", async () => {
    const header = "User-agent: *\nDisallow:\n";
    const body = header + "#" + "x".repeat(ROBOTS_LIMITS.maxBytes - header.length - 1);
    expect(body.length).toBe(ROBOTS_LIMITS.maxBytes);
    const h = streamingHarness((url) =>
      url.pathname === "/robots.txt"
        ? {
            contentType: "text/plain; charset=utf-8",
            headers: { "content-length": String(body.length) },
            body,
          }
        : { body: html("") },
    );
    const result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, narrowScanLimits({ maxPages: 3 })),
      robots: robotsOpts,
    }).collect(job, signal());
    expect(h.connected).toEqual(["https://example.com/robots.txt", "https://example.com/"]);
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBeNull();
  });
  it("decodes UTF-8 split across chunk boundaries and fails closed on invalid bytes", async () => {
    // The two-byte sequence of "é" (0xC3 0xA9) is split between chunks.
    const text = "User-agent: *\nDisallow: /café\n";
    const full = Buffer.from(text, "utf8");
    const split = full.indexOf(0xc3);
    const chunks = [full.subarray(0, split + 1), full.subarray(split + 1)];
    const h = streamingHarness((url) =>
      url.pathname === "/robots.txt"
        ? { contentType: "text/plain; charset=utf-8", body: () => chunksIter(chunks) }
        : url.pathname === "/"
          ? { body: html('<a href="/café">Menu</a><a href="/public">Pubblico</a>') }
          : { body: html("") },
    );
    const result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, narrowScanLimits({ maxPages: 3 })),
      robots: robotsOpts,
    }).collect(job, signal());
    expect(h.connected.some((entry) => entry.includes("/caf"))).toBe(false);
    expect(h.connected.some((entry) => entry.endsWith("/public"))).toBe(true);
    expect(result.limitations.join(" ")).toContain("robots_blocked_candidates: 1");

    const invalid = streamingHarness((url) =>
      url.pathname === "/robots.txt"
        ? {
            contentType: "text/plain; charset=utf-8",
            body: () =>
              chunksIter([
                Buffer.from("User-agent: *\nDisallow: /"),
                new Uint8Array([0xff, 0x21, 0x0a]),
              ]),
          }
        : { body: html("") },
    );
    const failed = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(invalid.io, narrowScanLimits({ maxPages: 3 })),
      robots: robotsOpts,
    }).collect(job, signal());
    expect(failed.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "robots_malformed",
    );
  });
  it("fails closed on directive lines over the line limit and ignores giant comment lines", async () => {
    const longDirective = streamingHarness((url) =>
      url.pathname === "/robots.txt"
        ? {
            contentType: "text/plain; charset=utf-8",
            body: `User-agent: *\nDisallow: ${"/".padEnd(ROBOTS_LIMITS.maxLineBytes + 1, "x")}\n`,
          }
        : { body: html("") },
    );
    let result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(longDirective.io, narrowScanLimits({ maxPages: 3 })),
      robots: robotsOpts,
    }).collect(job, signal());
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "robots_malformed",
    );

    // Comment lines are discarded per line and never trip the directive-line limit.
    const giantComment = streamingHarness((url) =>
      url.pathname === "/robots.txt"
        ? {
            contentType: "text/plain; charset=utf-8",
            body: `User-agent: *\nDisallow: /x\n#${"y".repeat(100_000)}\n`,
          }
        : { body: html('<a href="/public">Pubblico</a>') },
    );
    result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(giantComment.io, narrowScanLimits({ maxPages: 3 })),
      robots: robotsOpts,
    }).collect(job, signal());
    expect(giantComment.connected.some((entry) => entry.endsWith("/public"))).toBe(true);
  });
  it("aborts mid-stream, closes the connection and never reuses it", async () => {
    const controller = new AbortController();
    let closed = 0;
    let pulled = 0;
    const h = streamingHarness((url) =>
      url.pathname === "/robots.txt"
        ? {
            contentType: "text/plain; charset=utf-8",
            body: () => ({
              async *[Symbol.asyncIterator]() {
                pulled += 65536;
                yield new Uint8Array(65536);
                controller.abort();
              },
            }),
          }
        : { body: html("") },
    );
    const result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(
        {
          ...h.io,
          connect: async (url, selected, signal, headers) => {
            const connection = await h.io.connect(url, selected, signal, headers);
            const close = connection.close.bind(connection);
            connection.close = () => {
              closed++;
              close();
            };
            return connection;
          },
        },
        narrowScanLimits({ maxPages: 3 }),
      ),
      robots: robotsOpts,
    }).collect(job, controller.signal);
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "robots_timeout",
    );
    expect(pulled).toBe(65536); // the second chunk was never requested
    expect(closed).toBeGreaterThanOrEqual(1); // the connection was closed, never reused
  });
  it("counts the robots bytes actually read against the session budget", async () => {
    const limits = narrowScanLimits({ maxPages: 3, maxTotalResponseBytes: 5000 });
    // Valid robots text padded with comment bytes to exactly 3000 bytes, every line ≤ maxLineBytes.
    const robotsBody = [
      "User-agent: *",
      "Disallow:",
      "#" + "x".repeat(2000),
      "#" + "x".repeat(972),
    ].join("\n");
    const h = streamingHarness((url) =>
      url.pathname === "/robots.txt"
        ? { contentType: "text/plain; charset=utf-8", body: robotsBody }
        : { body: html("x".repeat(3000) + '<a href="/privacy">Privacy</a>') },
    );
    const result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, limits),
      robots: robotsOpts,
    }).collect(job, signal());
    // robots consumed 3000 of the 5000-byte budget: the homepage exceeds the remainder.
    expect(h.connected).toEqual(["https://example.com/robots.txt", "https://example.com/"]);
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "response_too_large",
    );
  });
  it("matches rules against the path only, never the query string", async () => {
    const h = streamingHarness((url) => {
      if (url.pathname === "/robots.txt")
        return {
          contentType: "text/plain; charset=utf-8",
          body: "User-agent: *\nDisallow: /archive\n",
        };
      if (url.pathname === "/")
        return {
          body: html(
            '<a href="/archive">Archivio</a><a href="/archive?q=secret">Cerca</a><a href="/public">Pubblico</a>',
          ),
        };
      return { body: html("") };
    });
    const result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, narrowScanLimits({ maxPages: 3 })),
      robots: robotsOpts,
    }).collect(job, signal());
    // The query link is never scheduled by the parser; the plain path is robots-blocked.
    expect(h.connected.some((entry) => entry.includes("/archive"))).toBe(false);
    expect(h.connected.some((entry) => entry.endsWith("/public"))).toBe(true);
    expect(result.limitations.join(" ")).toContain("robots_blocked_candidates: 1");
  });
  it("never leaks robots content or malformed input into the report", async () => {
    const h = streamingHarness((url) =>
      url.pathname === "/robots.txt"
        ? {
            contentType: "text/plain; charset=utf-8",
            body: "ROBOTS-SECRET-MARKER\nUser-agent: *\nDisallow: /%zz\n",
          }
        : { body: html("") },
    );
    const result = await createStaticHtmlCollector({
      clock: () => at,
      transport: createTransport(h.io, narrowScanLimits({ maxPages: 3 })),
      robots: robotsOpts,
    }).collect(job, signal());
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data.reason).toBe(
      "robots_malformed",
    );
    const serialized = JSON.stringify(result.evidence) + JSON.stringify(result.limitations);
    expect(serialized).not.toContain("ROBOTS-SECRET-MARKER");
    expect(serialized).not.toContain("/%zz");
  });
});
