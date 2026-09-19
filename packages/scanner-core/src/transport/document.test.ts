import { describe, expect, it, vi } from "vitest";
import { createTransport } from "./engine.js";
import { SecureHttpUrl } from "./contracts.js";
import type { SecureHttpDocument } from "./contracts.js";
import type { WireResponse } from "./ports.js";
import { documentType } from "./document.js";

function fixture(responses: WireResponse[]) {
  const resolve = vi.fn(async () => ["8.8.8.8"]);
  const send = vi.fn(async () => {
    const response = responses.shift();
    if (!response) throw new Error("Unexpected request");
    return response;
  });
  const close = vi.fn();
  return {
    resolve,
    send,
    close,
    transport: createTransport({
      resolve,
      connect: async (_url, remoteAddress) => ({ remoteAddress, tls: null, send, close }),
    }),
  };
}
const response = (
  statusCode: number,
  headers: WireResponse["headers"],
  text = "",
): WireResponse => ({
  statusCode,
  headers,
  body: {
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(text);
    },
  },
});
const request = { url: SecureHttpUrl.parse("https://example.com/"), method: "GET" as const };

describe("restrictive redirects and ephemeral document delivery", () => {
  it("retains default cross-origin redirect behavior without opting in", async () => {
    const h = fixture([response(302, { location: "https://outside.example/" }), response(200, {})]);
    expect((await h.transport.request(request)).finalUrl).toBe("https://outside.example/");
    expect(h.resolve).toHaveBeenCalledTimes(2);
  });
  it("rejects origin policy before resolving the new destination", async () => {
    const h = fixture([response(302, { location: "https://outside.example/" })]);
    await expect(
      h.transport.request({ ...request, allowRedirect: () => false }),
    ).rejects.toMatchObject({ code: "redirect_policy_blocked" });
    expect(h.resolve).toHaveBeenCalledTimes(1);
  });
  it("cannot authorize SSRF even when a callback returns true", async () => {
    const h = fixture([response(302, { location: "http://169.254.169.254/" })]);
    const allow = vi.fn(() => true);
    await expect(h.transport.request({ ...request, allowRedirect: allow })).rejects.toMatchObject({
      code: "unsafe_redirect",
    });
    expect(allow).not.toHaveBeenCalled();
  });
  it("delivers only final HTML, clears its buffer and leaves safe response metadata unchanged", async () => {
    const h = fixture([
      response(302, { location: "/privacy", "content-type": "text/html" }, "REDIRECT_PRIVATE"),
      response(
        200,
        { "content-type": "text/html; charset=utf-8", "set-cookie": "private" },
        "<p>body</p>",
      ),
    ]);
    let body: Uint8Array | null = null;
    const consume = vi.fn((doc: SecureHttpDocument): undefined => {
      expect(doc.finalUrl.href).toBe("https://example.com/privacy");
      expect(doc.bodySha256).toMatch(/^[a-f0-9]{64}$/);
      expect(Buffer.from(doc.body ?? []).toString()).toBe("<p>body</p>");
      body = doc.body;
    });
    const result = await h.transport.request({ ...request, consumeDocument: consume });
    expect(consume).toHaveBeenCalledTimes(1);
    expect(body).not.toBeNull();
    expect(Array.from(body ?? []).every((byte) => byte === 0)).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/body|PRIVATE|set-cookie|charset/);
  });
  it("does not buffer non-HTML bodies or deliver a partial stream", async () => {
    const h = fixture([response(200, { "content-type": "application/pdf" }, "pdf")]);
    await h.transport.request({
      ...request,
      consumeDocument: (doc) => {
        expect(doc.body).toBeNull();
        expect(doc.contentType).toBe("application/pdf");
      },
    });
    const truncated = fixture([
      {
        statusCode: 200,
        headers: { "content-type": "text/html" },
        body: {
          async *[Symbol.asyncIterator]() {
            yield Buffer.from("partial");
            throw new Error("PRIVATE_DETAIL");
          },
        },
      },
    ]);
    const consume = vi.fn();
    await expect(
      truncated.transport.request({ ...request, consumeDocument: consume }),
    ).rejects.toMatchObject({ code: "network_error" });
    expect(consume).not.toHaveBeenCalled();
    expect(truncated.close).toHaveBeenCalled();
  });
  it("clears buffers and sanitizes callback exceptions", async () => {
    const h = fixture([response(200, { "content-type": "text/html" }, "private")]);
    let buffer: Uint8Array | null = null;
    await expect(
      h.transport.request({
        ...request,
        consumeDocument: (doc) => {
          buffer = doc.body;
          throw new Error("token=secret");
        },
      }),
    ).rejects.toMatchObject({ code: "network_error", stack: undefined });
    expect(Array.from(buffer ?? []).every((byte) => byte === 0)).toBe(true);
  });
  it("filters MIME/charset labels and discards unrelated parameters", () => {
    expect(documentType('Text/HTML; charset="UTF-8"; token=secret')).toEqual({
      contentType: "text/html",
      charset: "utf-8",
    });
    expect(documentType("text/html;charset=evil-secret")).toEqual({
      contentType: "text/html",
      charset: "unsupported",
    });
    expect(documentType("text/html;charset=utf-8;charset=ascii").charset).toBe("unsupported");
    expect(documentType("personal/private-secret").contentType).toBe("unsupported");
  });
  it.each(["timeout", "cancelled"])("rechecks %s after synchronous consumption", async (code) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-18T09:00:00Z"));
    try {
      const h = fixture([response(200, { "content-type": "text/html" }, "document")]);
      const controller = new AbortController();
      await expect(
        h.transport.request({
          ...request,
          signal: controller.signal,
          consumeDocument: () => {
            if (code === "timeout") vi.setSystemTime(new Date("2026-09-18T09:00:11Z"));
            else controller.abort();
          },
        }),
      ).rejects.toMatchObject({ code });
      expect(h.close).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
