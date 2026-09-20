import { describe, expect, it, vi } from "vitest";
import { scanResourceV1Schema } from "@site-compliance/shared/scan-api-v1";
import { readScan, submitScan } from "./client";
import type { SubmitScanInput } from "./client";

const input: SubmitScanInput = {
  url: "https://example.com/",
  operatorCountry: "IT",
  targetMarkets: { kind: "countries", codes: ["GB"] },
};

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function problemResponse(code: string, status: number, detail: string, title: string): Response {
  return jsonResponse(
    { apiVersion: "v1", type: "about:blank", code, title, status, detail },
    status,
  );
}

const queuedResource = scanResourceV1Schema.parse({
  apiVersion: "v1",
  id: "scan-1",
  url: "https://example.com/",
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "GB" }],
  catalogVersion: "1.1.0",
  status: "queued",
  phase: "waiting",
  attempt: 0,
  createdAt: "2026-09-20T09:00:00.000Z",
  updatedAt: "2026-09-20T09:00:00.000Z",
});

describe("submitScan", () => {
  it("posts same-origin with the key only in the header and accepts a 202", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return jsonResponse({ apiVersion: "v1", scanId: "scan-1", disposition: "accepted" }, 202);
    });
    const result = await submitScan(input, "key-1", { fetchFn });
    expect(result).toEqual({ kind: "accepted", scanId: "scan-1" });
    expect(calls).toHaveLength(1);
    const call = calls[0];
    if (!call) throw new Error("Missing call");
    expect(call.url).toBe("/api/v1/scans");
    expect(call.init.method).toBe("POST");
    expect(new Headers(call.init.headers).get("Idempotency-Key")).toBe("key-1");
    expect(JSON.parse(String(call.init.body))).toEqual({
      url: "https://example.com/",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "GB" }],
    });
    expect(String(call.init.body)).not.toContain("key-1");
  });

  it("replays deterministically for the same idempotency key", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return jsonResponse({ apiVersion: "v1", scanId: "scan-1", disposition: "accepted" }, 202);
    });
    const first = await submitScan(input, "key-1", { fetchFn });
    const second = await submitScan(input, "key-1", { fetchFn });
    expect(first).toEqual({ kind: "accepted", scanId: "scan-1" });
    expect(second).toEqual(first);
    expect(calls).toHaveLength(2);
    expect(new Headers(calls[1]?.init.headers).get("Idempotency-Key")).toBe("key-1");
  });

  it.each([
    ["invalid_request", 400, "Richiesta non valida", "Controlla i dati della richiesta."],
    [
      "idempotency_conflict",
      409,
      "Conflitto di idempotenza",
      "La chiave è già associata a una richiesta diversa.",
    ],
    [
      "payload_too_large",
      413,
      "Contenuto troppo grande",
      "Il corpo della richiesta supera il limite di 16 KiB.",
    ],
    ["internal_error", 500, "Errore interno", "Non è stato possibile completare l'operazione."],
    [
      "service_unavailable",
      503,
      "Servizio non disponibile",
      "Il servizio è temporaneamente non disponibile.",
    ],
  ])("maps a %s problem response", async (code, status, title, detail) => {
    const fetchFn = vi.fn(async () => problemResponse(code, status, detail, title));
    expect(await submitScan(input, "key-1", { fetchFn })).toEqual({
      kind: "problem",
      status,
      code,
      title,
      detail,
    });
  });

  it("reports a generic 404 as a disabled API", async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 404 }));
    expect(await submitScan(input, "key-1", { fetchFn })).toEqual({ kind: "disabled" });
  });

  it("reports a cancelled request", async () => {
    const fetchFn = vi.fn(async () => {
      throw new DOMException("Aborted", "AbortError");
    });
    expect(await submitScan(input, "key-1", { fetchFn })).toEqual({ kind: "cancelled" });
  });

  it("reports a network failure without details", async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    expect(await submitScan(input, "key-1", { fetchFn })).toEqual({
      kind: "unavailable",
      status: 0,
    });
  });
});

describe("readScan", () => {
  it("returns the validated resource for 200", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(queuedResource, 200));
    expect(await readScan("scan-1", { fetchFn })).toEqual(queuedResource);
  });

  it("returns null for 404", async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse(
        {
          apiVersion: "v1",
          type: "about:blank",
          code: "scan_not_found",
          title: "Scansione non disponibile",
          status: 404,
          detail: "La scansione richiesta non è disponibile.",
        },
        404,
      ),
    );
    expect(await readScan("missing", { fetchFn })).toBeNull();
  });

  it("throws on an invalid 200 payload", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ invalid: true }, 200));
    await expect(readScan("scan-1", { fetchFn })).rejects.toThrow("scan_resource_invalid");
  });

  it("throws on unexpected statuses", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({}, 500));
    await expect(readScan("scan-1", { fetchFn })).rejects.toThrow("scan_unavailable");
  });
});
