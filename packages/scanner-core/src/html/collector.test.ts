import { describe, expect, it, vi } from "vitest";
import type { ScanJob } from "@site-compliance/shared";
import {
  contactFormEvidenceSchema,
  htmlEvidenceSchema,
  htmlCollectionEvidenceSchema,
} from "@site-compliance/shared";
import { createTransport } from "../transport/engine.js";
import type { NetworkIo, WireResponse } from "../transport/ports.js";
import { DEFAULT_SCAN_LIMITS } from "../security.js";
import { createStaticHtmlCollector } from "./collector.js";

const at = "2026-09-18T09:00:00Z";
const job: ScanJob = {
  id: "html-job",
  status: "queued",
  createdAt: at,
  request: {
    url: "https://example.com/",
    operatorCountry: "IT",
    targetMarkets: [{ kind: "country", countryCode: "IT" }],
  },
};
const html = (body: string) =>
  `<!doctype html><html><head><title>Fixture</title></head><body>${body}</body></html>`;
function response(
  body = html(""),
  statusCode = 200,
  extra: WireResponse["headers"] = {},
): WireResponse {
  return {
    statusCode,
    headers: { "content-type": "text/html; charset=utf-8", ...extra },
    body: {
      async *[Symbol.asyncIterator]() {
        yield Buffer.from(body);
      },
    },
  };
}
function harness(route: (url: URL, request: number) => WireResponse) {
  const urls: string[] = [];
  const methods: string[] = [];
  const resolve = vi.fn(async () => ["8.8.8.8"]);
  const io: NetworkIo = {
    resolve,
    connect: async (url, remoteAddress) => ({
      remoteAddress,
      tls: null,
      close() {},
      send: async (method) => {
        urls.push(url.href);
        methods.push(method);
        return route(url, urls.length);
      },
    }),
  };
  return {
    urls,
    methods,
    resolve,
    collector: createStaticHtmlCollector({ clock: () => at, transport: createTransport(io) }),
  };
}
const signal = () => new AbortController().signal;
function htmlData(
  result: Awaited<ReturnType<ReturnType<typeof createStaticHtmlCollector>["collect"]>>,
) {
  return result.evidence
    .filter((item) => item.collector.id === "html-static")
    .map((item) => htmlEvidenceSchema.parse(item).data);
}

describe("limited collection over the secure transport, offline", () => {
  it("uses final homepage origin, stable priority, deduplication and no secondary resources", async () => {
    const h = harness((url) => {
      if (url.hostname === "example.com")
        return response("", 302, { location: "https://www.example.com/home" });
      if (url.pathname === "/home")
        return response(
          html(
            '<a href="/contact">Contact</a><a href="/terms">Terms</a><a href="/legal">Legal notice</a><a href="/cookie">Cookie</a><a href="/privacy#one">Privacy</a><a href="/privacy#two">Privacy</a><a href="//example.com/privacy">Privacy external</a><a href="/privacy?lang=it">Privacy variant</a><script src="/app.js"></script><iframe src="/frame"></iframe>',
          ),
        );
      return response(html('<a href="/home">Home</a><a href="/privacy">Privacy</a>'));
    });
    const result = await h.collector.collect(job, signal());
    expect(h.urls).toEqual([
      "https://example.com/",
      "https://www.example.com/home",
      ...["privacy", "cookie", "legal", "terms", "contact"].map(
        (path) => `https://www.example.com/${path}`,
      ),
    ]);
    expect(h.methods.every((method) => method === "GET")).toBe(true);
    const data = htmlData(result);
    expect(data.find((item) => item.recordType === "scan")).toMatchObject({
      origin: "https://www.example.com/",
      pagesAttempted: 6,
      status: "complete",
    });
    expect(
      data.some(
        (item) =>
          item.recordType === "link" &&
          item.relation === "external" &&
          item.candidate === "privacy",
      ),
    ).toBe(true);
    expect(result.coverage).toBe("partial");
  });
  it("blocks cross-origin page redirects before external DNS/connect", async () => {
    const h = harness((url) =>
      url.pathname === "/"
        ? response(html('<a href="/privacy">Privacy</a>'))
        : response("", 302, { location: "https://external.example/policy" }),
    );
    const result = await h.collector.collect(job, signal());
    expect(h.urls).toEqual(["https://example.com/", "https://example.com/privacy"]);
    expect(h.resolve.mock.calls.flat()).not.toContain("external.example");
    expect(
      htmlData(result).some(
        (item) => item.recordType === "page" && item.reason === "redirect_policy_blocked",
      ),
    ).toBe(true);
  });
  it("revalidates SSRF after a same-origin redirect", async () => {
    const h = harness(() => response("", 302, { location: "/privacy" }));
    h.resolve.mockResolvedValueOnce(["8.8.8.8"]).mockResolvedValueOnce(["10.0.0.1"]);
    const result = await h.collector.collect(job, signal());
    expect(h.urls).toHaveLength(1);
    expect(
      htmlData(result).some(
        (item) => item.recordType === "page" && item.reason === "unsafe_redirect",
      ),
    ).toBe(true);
  });
  it("keeps slash-distinct resources but deduplicates fragments/default ports/host case", async () => {
    const h = harness((url) =>
      url.pathname === "/"
        ? response(
            html(
              '<a href="https://EXAMPLE.COM:443/privacy#one">privacy</a><a href="/privacy#two">privacy</a><a href="/privacy/">privacy</a>',
            ),
          )
        : response(),
    );
    await h.collector.collect(job, signal());
    expect(h.urls).toEqual([
      "https://example.com/",
      "https://example.com/privacy",
      "https://example.com/privacy/",
    ]);
  });
  it("stops cycles between pages", async () => {
    const h = harness((url) =>
      response(html(`<a href="${url.pathname === "/" ? "/privacy" : "/"}">Privacy</a>`)),
    );
    await h.collector.collect(job, signal());
    expect(h.urls).toHaveLength(2);
  });
  // CPU-bound queue truncation over 200 links per page; under the parallel turbo test load the
  // default 5s timeout is exceeded without any logic failure.
  it("bounds the pending queue and retains a later high-priority candidate", async () => {
    const h = harness((_url, request) =>
      response(
        html(
          Array.from(
            { length: 200 },
            (_, index) => `<a href="/node-${request}-${index}">Page</a>`,
          ).join("") + (request === 4 ? '<a href="/privacy">Privacy policy</a>' : ""),
        ),
      ),
    );
    const result = await h.collector.collect(job, signal());
    expect(h.urls[4]).toBe("https://example.com/privacy");
    expect(htmlData(result).find((item) => item.recordType === "scan")).toMatchObject({
      queueTruncated: true,
      status: "partial",
      pendingUrls: 500,
    });
  }, 15000);
  it("stops cleanly at ten pages with an explicit partial summary", async () => {
    const h = harness((url) =>
      response(
        url.pathname === "/"
          ? html(Array.from({ length: 15 }, (_, i) => `<a href="/page-${i}">Page</a>`).join(""))
          : html(""),
      ),
    );
    const result = await h.collector.collect(job, signal());
    expect(h.urls).toHaveLength(DEFAULT_SCAN_LIMITS.maxPages);
    expect(htmlData(result).find((item) => item.recordType === "scan")).toMatchObject({
      status: "partial",
      reason: "page_limit",
      pagesAttempted: 10,
      pendingUrls: 6,
    });
  });
  it("stops on the existing fifty-request session budget including redirects", async () => {
    const h = harness((_url, request) =>
      request % 6
        ? response("", 302, { location: `/redirect-${request}` })
        : response(
            html(Array.from({ length: 10 }, (_, i) => `<a href="/page-${i}">Page</a>`).join("")),
          ),
    );
    const result = await h.collector.collect(job, signal());
    expect(h.urls).toHaveLength(50);
    expect(htmlData(result).find((item) => item.recordType === "scan")).toMatchObject({
      status: "partial",
      reason: "scan_limit_exceeded",
    });
  });
  it.each(["stream", "content-length"])(
    "reports oversized %s without parsing truncated HTML",
    async (phase) => {
      const h = harness(() =>
        phase === "stream"
          ? response("x".repeat(DEFAULT_SCAN_LIMITS.maxResponseBytes + 1))
          : response("small", 200, {
              "content-length": String(DEFAULT_SCAN_LIMITS.maxResponseBytes + 1),
            }),
      );
      const result = await h.collector.collect(job, signal());
      expect(htmlData(result).find((item) => item.recordType === "page")).toMatchObject({
        analysisStatus: "error",
        reason: "response_too_large",
        bodySha256: null,
      });
      expect(h.urls).toHaveLength(1);
    },
  );
  it("never sends forms or visits an action also present as a normal anchor", async () => {
    const h = harness(() =>
      response(
        html(
          '<form action="/process" method="get"><input value="private"></form><form action="https://external.example/post" method="post"></form><a href="/process">Go</a>',
        ),
      ),
    );
    const result = await h.collector.collect(job, signal());
    expect(h.urls).toEqual(["https://example.com/"]);
    expect(htmlData(result).filter((item) => item.recordType === "form")).toHaveLength(2);
    // The additive stream observes the same two forms through the collector: the destination is
    // reported as a relation only, and the action URL is never retained there either.
    const contactData = result.evidence
      .filter((item) => item.collector.id === "html-contact-form")
      .map((item) => contactFormEvidenceSchema.parse(item).data)
      .filter((item) => item.recordType === "contact_form");
    expect(contactData.map((item) => item.actionRelation)).toEqual(["same_origin", "external"]);
    expect(JSON.stringify(contactData)).not.toContain("process");
    expect(JSON.stringify(contactData)).not.toContain("external.example");
  });
  it("blocks mutative initial URLs and initial redirects", async () => {
    const h = harness(() => response("", 302, { location: "/logout" }));
    const blocked = await h.collector.collect(
      { ...job, request: { ...job.request, url: "https://example.com/login" } },
      signal(),
    );
    expect(h.urls).toEqual([]);
    expect(htmlData(blocked).find((item) => item.recordType === "scan")).toMatchObject({
      status: "partial",
      reason: "action_path",
    });
    await h.collector.collect(job, signal());
    expect(h.urls).toHaveLength(1);
  });
  it("returns explicit partial state on cancellation without any request", async () => {
    const h = harness(() => response());
    const controller = new AbortController();
    controller.abort("secret");
    const result = await h.collector.collect(job, controller.signal);
    expect(h.urls).toEqual([]);
    expect(htmlData(result).find((item) => item.recordType === "scan")).toMatchObject({
      status: "partial",
      reason: "cancelled",
    });
    expect(JSON.stringify(result)).not.toContain("secret");
  });
  it("validates evidence references without changing the legacy evidence format", async () => {
    const h = harness(() =>
      response(html('<form><label><input type="checkbox">Consent</label></form>')),
    );
    const result = await h.collector.collect(job, signal());
    const transport = result.evidence.find((item) => item.kind === "transport");
    expect(transport).toBeDefined();
    expect(
      htmlCollectionEvidenceSchema.safeParse(result.evidence.filter((item) => item !== transport))
        .success,
    ).toBe(false);
    const form = result.evidence.find((item) => item.data.recordType === "form");
    expect(
      htmlCollectionEvidenceSchema.safeParse(result.evidence.filter((item) => item !== form))
        .success,
    ).toBe(false);
  });
  it("has identical output for identical local responses and clock, no logs or retained bodies", async () => {
    const log = vi.spyOn(console, "info");
    try {
      const raw = html(
        '<p>UNRETAINED_PRIVATE_PARAGRAPH</p><script>NEVER_RUN_OR_RETAIN</script><a href="https://external.example/?token=PERSONAL_TOKEN">Privacy</a>',
      );
      const first = await harness(() => response(raw)).collector.collect(job, signal());
      const second = await harness(() => response(raw)).collector.collect(job, signal());
      expect(first).toEqual(second);
      expect(JSON.stringify(first)).not.toMatch(
        /UNRETAINED_PRIVATE_PARAGRAPH|NEVER_RUN_OR_RETAIN|PERSONAL_TOKEN|<html/,
      );
      expect(log).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });
});
