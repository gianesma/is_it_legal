import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SCAN_LIMITS as limits } from "../security.js";
import { createTransport } from "./engine.js";
import { SecureHttpUrl, SecureTransportError, redactTransportUrl } from "./contracts.js";
import type { SecureHttpRequest, TlsMetadata } from "./contracts.js";
import type { NetworkIo, WireResponse } from "./ports.js";

const tls: TlsMetadata = {
  protocol: "TLSv1.3",
  certificateValidFrom: "2026-01-01T00:00:00Z",
  certificateValidTo: "2027-01-01T00:00:00Z",
  certificateValidAtObservation: true,
};
function response(
  statusCode = 200,
  headers: WireResponse["headers"] = {},
  chunks: Uint8Array[] = [],
): WireResponse {
  return {
    statusCode,
    headers,
    body: {
      async *[Symbol.asyncIterator]() {
        yield* chunks;
      },
    },
  };
}
function harness(responses = [response()]) {
  const close = vi.fn();
  const send = vi.fn(async () => responses.shift() ?? response());
  const resolve = vi.fn(async () => ["8.8.8.8", "2606:4700:4700::1111"]);
  const connect = vi.fn<NetworkIo["connect"]>(async (_url, selected) => ({
    remoteAddress: selected,
    tls,
    send,
    close,
  }));
  const transport = createTransport({ resolve, connect });
  return { transport, resolve, connect, close, send };
}
function input(
  url = "https://example.com/path?token=secret",
  signal?: AbortSignal,
): SecureHttpRequest {
  return { url: SecureHttpUrl.parse(url), method: "GET", ...(signal ? { signal } : {}) };
}
afterEach(() => vi.useRealTimers());

describe("secure HTTP policy, with no network", () => {
  it("rejects unvalidated URLs and methods supplied by untyped JavaScript callers", async () => {
    const h = harness();
    await expect(
      h.transport.request(Object.assign(input(), { url: "http://127.0.0.1/" })),
    ).rejects.toMatchObject({ code: "unsafe_url" });
    await expect(
      h.transport.request(Object.assign(input(), { method: "POST" })),
    ).rejects.toMatchObject({ code: "method_not_allowed" });
    expect(h.resolve).not.toHaveBeenCalled();
  });
  it("snapshots the validated method before asynchronous IO", async () => {
    const h = harness();
    const request = input();
    h.resolve.mockImplementation(async () => {
      Object.assign(request, { method: "POST" });
      return ["8.8.8.8"];
    });
    await h.transport.request(request);
    expect(h.send).toHaveBeenCalledWith("GET");
  });
  it("selects a public address and retains only safe metadata", async () => {
    const h = harness([
      response(
        200,
        {
          "set-cookie": "personal=secret",
          authorization: "secret",
          "strict-transport-security": "private arbitrary value",
          "content-length": "2",
        },
        [Buffer.from("ok")],
      ),
    ]);
    const result = await h.transport.request(input());
    expect(h.connect).toHaveBeenCalledWith(
      expect.any(URL),
      "8.8.8.8",
      expect.any(AbortSignal),
      expect.objectContaining({ "user-agent": expect.any(String) }),
    );
    expect(result).toMatchObject({
      requestedUrl: "https://example.com/",
      finalUrl: "https://example.com/",
      bytesRead: 2,
    });
    expect(result.hops[0]?.headers).toEqual({ hstsPresent: true, contentLength: 2 });
    expect(JSON.stringify(result)).not.toMatch(
      /secret|set-cookie|authorization|arbitrary|token|\/path/,
    );
    expect(h.close).toHaveBeenCalled();
  });
  it.each(
    [[], ["8.8.8.8", "10.0.0.1"], ["8.8.8.8", "::1"], ["not-an-ip"]].map((addresses) => ({
      addresses,
    })),
  )("rejects DNS answers $addresses", async ({ addresses }) => {
    const h = harness();
    h.resolve.mockResolvedValue(addresses);
    await expect(h.transport.request(input())).rejects.toMatchObject({ code: "unsafe_dns" });
    expect(h.connect).not.toHaveBeenCalled();
  });
  it("sanitizes DNS failures", async () => {
    const h = harness();
    h.resolve.mockRejectedValue(new Error("https://user:secret@example.com/?personal=1"));
    await expect(h.transport.request(input())).rejects.toMatchObject({
      code: "dns_failed",
      stack: undefined,
    });
  });
  it("does not resolve a public literal IP", async () => {
    const h = harness();
    await h.transport.request(input("http://8.8.8.8/"));
    expect(h.resolve).not.toHaveBeenCalled();
  });
  it("rejects a peer different from the selected public IP before sending HTTP", async () => {
    const h = harness();
    h.connect.mockResolvedValue({ remoteAddress: "1.1.1.1", tls, send: h.send, close: h.close });
    await expect(h.transport.request(input())).rejects.toMatchObject({
      code: "unexpected_remote_address",
    });
    expect(h.send).not.toHaveBeenCalled();
    expect(h.close).toHaveBeenCalled();
  });
  it("accepts the OS IPv4-mapped representation of the pinned peer", async () => {
    const h = harness();
    h.connect.mockResolvedValue({
      remoteAddress: "::ffff:8.8.8.8",
      tls,
      send: h.send,
      close: h.close,
    });
    expect((await h.transport.request(input())).hops[0]?.remoteAddress).toBe("::ffff:8.8.8.8");
  });
  it("revalidates DNS for relative redirects on the same hostname", async () => {
    const h = harness([response(302, { location: "/final?private=1" }), response(200)]);
    const result = await h.transport.request(input());
    expect(h.resolve).toHaveBeenCalledTimes(2);
    expect(h.connect.mock.calls[1]?.[0].href).toBe("https://example.com/final?private=1");
    expect(result.hops).toHaveLength(2);
    expect(JSON.stringify(result)).not.toContain("private");
  });
  it("stops a simulated DNS rebind to a private address", async () => {
    const h = harness([response(302, { location: "/final" })]);
    h.resolve.mockResolvedValueOnce(["8.8.8.8"]).mockResolvedValueOnce(["127.0.0.1"]);
    await expect(h.transport.request(input())).rejects.toMatchObject({ code: "unsafe_redirect" });
    expect(h.connect).toHaveBeenCalledTimes(1);
  });
  it.each([
    "http://localhost/",
    "http://169.254.169.254/latest/meta-data/",
    "//127.0.0.1/",
    "file:///etc/passwd",
    "https://user:secret@example.com/",
    "http://host\\@localhost",
  ])("rejects unsafe redirect %s", async (location) => {
    const h = harness([response(302, { location })]);
    await expect(h.transport.request(input())).rejects.toMatchObject({ code: "unsafe_redirect" });
    expect(h.connect).toHaveBeenCalledTimes(1);
  });
  it("detects a redirect loop without exposing paths", async () => {
    const h = harness([response(302, { location: "/b" }), response(302, { location: "/a" })]);
    await expect(h.transport.request(input("https://example.com/a"))).rejects.toMatchObject({
      code: "redirect_limit",
    });
    expect(h.connect).toHaveBeenCalledTimes(2);
  });
  it("allows exactly five redirects and the final response", async () => {
    const h = harness([
      ...Array.from({ length: 5 }, (_, i) => response(302, { location: `/hop-${i}` })),
      response(),
    ]);
    expect((await h.transport.request(input())).hops).toHaveLength(6);
  });
  it("rejects a sixth redirect", async () => {
    const h = harness(
      Array.from({ length: 6 }, (_, i) => response(302, { location: `/hop-${i}` })),
    );
    await expect(h.transport.request(input())).rejects.toMatchObject({ code: "redirect_limit" });
    expect(h.connect).toHaveBeenCalledTimes(6);
  });
  it("rejects oversized streaming data, discards the body and closes the connection", async () => {
    const h = harness([
      response(200, {}, [Buffer.alloc(limits.maxResponseBytes), Buffer.alloc(1)]),
    ]);
    await expect(h.transport.request(input())).rejects.toMatchObject({
      code: "response_too_large",
      progress: { bytesRead: limits.maxResponseBytes + 1 },
    });
    expect(h.close).toHaveBeenCalled();
  });
  it("rejects oversized Content-Length before consuming a body", async () => {
    const body = vi.fn(async function* () {
      yield Buffer.from("must not read");
    });
    const h = harness([
      {
        statusCode: 200,
        headers: { "content-length": String(limits.maxResponseBytes + 1) },
        body: { [Symbol.asyncIterator]: body },
      },
    ]);
    await expect(h.transport.request(input())).rejects.toMatchObject({
      code: "response_too_large",
      progress: { bytesRead: 0 },
    });
    expect(body).not.toHaveBeenCalled();
  });
  it.each(["gzip", "br", "deflate", "identity, gzip"])(
    "refuses unexpected encoding %s",
    async (encoding) => {
      const h = harness([response(200, { "content-encoding": encoding })]);
      await expect(h.transport.request(input())).rejects.toMatchObject({
        code: "unsupported_content_encoding",
      });
    },
  );
  it.each(["dns", "connect", "headers", "body"])(
    "times out during %s, with fixed messages and cleanup",
    async (phase) => {
      vi.useFakeTimers();
      const h = harness();
      if (phase === "dns") h.resolve.mockImplementation(() => new Promise(() => {}));
      if (phase === "connect") h.connect.mockImplementation(() => new Promise(() => {}));
      if (phase === "headers") h.send.mockImplementation(() => new Promise(() => {}));
      if (phase === "body")
        h.send.mockResolvedValue({
          statusCode: 200,
          headers: {},
          body: {
            [Symbol.asyncIterator]() {
              return { next: () => new Promise(() => {}) };
            },
          },
        });
      const result = h.transport.request(input());
      const assertion = expect(result).rejects.toMatchObject({ code: "timeout", stack: undefined });
      await vi.advanceTimersByTimeAsync(limits.requestTimeoutMs);
      await assertion;
      if (phase === "body" || phase === "headers") expect(h.close).toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    },
  );
  it("cancels active IO and redacts AbortSignal.reason", async () => {
    const h = harness();
    const controller = new AbortController();
    h.send.mockImplementation(() => new Promise(() => {}));
    const promise = h.transport.request(input(undefined, controller.signal));
    const assertion = expect(promise).rejects.toMatchObject({
      code: "cancelled",
      message: "Richiesta annullata.",
    });
    await vi.waitFor(() => expect(h.send).toHaveBeenCalled());
    controller.abort(new Error("user:secret query=personal"));
    await assertion;
    expect(h.close).toHaveBeenCalled();
  });
  it("does no IO for an already cancelled signal", async () => {
    const h = harness();
    const controller = new AbortController();
    controller.abort("secret");
    await expect(h.transport.request(input(undefined, controller.signal))).rejects.toMatchObject({
      code: "cancelled",
    });
    expect(h.resolve).not.toHaveBeenCalled();
  });
  it("preserves stable TLS errors and sanitizes generic network failures", async () => {
    const h = harness();
    h.connect.mockRejectedValueOnce(new SecureTransportError("tls_error"));
    await expect(h.transport.request(input())).rejects.toMatchObject({ code: "tls_error" });
    h.connect.mockRejectedValueOnce(new Error("internal hostname and secret"));
    await expect(h.transport.request(input())).rejects.toMatchObject({
      code: "network_error",
      stack: undefined,
    });
  });
  it("bounds concurrent requests per session", async () => {
    const h = harness();
    const controller = new AbortController();
    h.resolve.mockImplementation(() => new Promise(() => {}));
    const first = h.transport.request(input(undefined, controller.signal));
    const assertion = expect(first).rejects.toMatchObject({ code: "cancelled" });
    await expect(h.transport.request(input())).rejects.toMatchObject({ code: "concurrency_limit" });
    controller.abort();
    await assertion;
  });
  it("enforces the cumulative byte budget across separate calls", async () => {
    const h = harness(
      Array.from({ length: 6 }, () => response(200, {}, [Buffer.alloc(limits.maxResponseBytes)])),
    );
    for (let i = 0; i < 5; i++) await h.transport.request(input());
    await expect(h.transport.request(input())).rejects.toMatchObject({
      code: "scan_limit_exceeded",
    });
    expect(h.connect).toHaveBeenCalledTimes(5);
  });
  it("enforces the ten-page budget", async () => {
    const h = harness();
    for (let i = 0; i < limits.maxPages; i++) await h.transport.request(input());
    await expect(h.transport.request(input())).rejects.toMatchObject({
      code: "scan_limit_exceeded",
    });
  });
  it("counts redirects against the total request budget", async () => {
    const h = harness();
    h.send.mockImplementation(async () => {
      const n = h.send.mock.calls.length;
      return n % 6 ? response(302, { location: `/request-${n}` }) : response();
    });
    for (let i = 0; i < 8; i++) await h.transport.request(input());
    await expect(h.transport.request(input())).rejects.toMatchObject({
      code: "scan_limit_exceeded",
    });
    expect(h.send).toHaveBeenCalledTimes(limits.maxRequests);
  });
  it("enforces a scan deadline that persists between calls", async () => {
    vi.useFakeTimers();
    const h = harness();
    await h.transport.request(input());
    await vi.advanceTimersByTimeAsync(limits.scanTimeoutMs);
    await expect(h.transport.request(input())).rejects.toMatchObject({ code: "timeout" });
  });
  it("supports HEAD without changing it on a 303 redirect", async () => {
    const h = harness([response(303, { location: "/next" }), response()]);
    await h.transport.request({ ...input(), method: "HEAD" });
    expect(h.send.mock.calls).toHaveLength(2);
    expect(h.send).toHaveBeenNthCalledWith(1, "HEAD");
    expect(h.send).toHaveBeenNthCalledWith(2, "HEAD");
  });
  it("redacts URL credentials, path, query, fragments and malformed input", () => {
    expect(redactTransportUrl("https://user:secret@example.com/personal?token=1#private")).toBe(
      "https://example.com/",
    );
    expect(redactTransportUrl("secret not a url")).toBe("[redacted-url]");
    expect(() => SecureHttpUrl.parse("https://user:secret@example.com/?token=1")).toThrow(
      "URL non consentito.",
    );
    const error = new SecureTransportError("network_error");
    expect(JSON.stringify(error)).toBe(
      '{"code":"network_error","message":"Richiesta di rete non riuscita."}',
    );
    expect(error.stack).toBeUndefined();
  });
});
