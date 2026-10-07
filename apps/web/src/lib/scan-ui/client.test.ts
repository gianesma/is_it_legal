import { describe, expect, it, vi } from "vitest";
import { scanResourceV1Schema, scanStatusV1Schema } from "@site-compliance/shared/scan-api-v1";
import { readReport, readScanStatus, submitScan } from "./client";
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

const queuedResource = scanStatusV1Schema.parse({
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

describe("readScanStatus", () => {
  it("returns the validated resource for 200", async () => {
    const fetchFn = vi.fn(async () => jsonResponse(queuedResource, 200));
    expect(await readScanStatus("scan-1", { fetchFn })).toEqual(queuedResource);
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
    expect(await readScanStatus("missing", { fetchFn })).toBeNull();
  });

  it("throws on an invalid 200 payload", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ invalid: true }, 200));
    await expect(readScanStatus("scan-1", { fetchFn })).rejects.toThrow("scan_resource_invalid");
  });

  it("throws on unexpected statuses", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({}, 500));
    await expect(readScanStatus("scan-1", { fetchFn })).rejects.toThrow("scan_unavailable");
  });
});

describe("readReport", () => {
  const scanResource = scanResourceV1Schema.parse({
    ...queuedResource,
    // A historical catalog version: it needs no evaluation metadata, so the fixture stays the
    // smallest complete report the public contract accepts.
    catalogVersion: "1.0.0",
    status: "completed",
    phase: "completed",
    attempt: 1,
    report: {
      schemaVersion: "1.0.0",
      job: {
        id: "scan-1",
        request: {
          url: "https://example.com/",
          operatorCountry: "IT",
          targetMarkets: [{ kind: "country", countryCode: "GB" }],
        },
        status: "completed",
        createdAt: "2026-09-20T09:00:00.000Z",
        startedAt: "2026-09-20T09:00:00.000Z",
        finishedAt: "2026-09-20T09:00:00.000Z",
      },
      generatedAt: "2026-09-20T09:00:00.000Z",
      evidence: [],
      rules: [],
      evaluations: [],
      findings: [],
      limitations: ["Synthetic client fixture"],
      disclaimer:
        "Audit informativo: non costituisce consulenza legale né certificazione di conformità.",
    },
  });

  it("asks the dedicated report route and returns the complete resource for 200", async () => {
    const calls: string[] = [];
    const fetchFn = vi.fn(async (url: RequestInfo | URL) => {
      calls.push(String(url));
      return jsonResponse(scanResource, 200);
    });
    expect(await readReport("scan-1", { fetchFn })).toEqual({
      kind: "unlocked",
      resource: scanResource,
    });
    expect(calls).toEqual(["/api/v1/scans/scan-1/report"]);
  });

  it("maps the 402 refusal to the declared product and price, never to access", async () => {
    const fetchFn = vi.fn(async () =>
      jsonResponse(
        {
          apiVersion: "v1",
          code: "report_locked",
          status: 402,
          productCode: "full_report_single_v1",
          price: { currency: "EUR", minorUnits: 890, display: "€8,90" },
        },
        402,
      ),
    );
    const result = await readReport("scan-1", { fetchFn });
    expect(result).toEqual({
      kind: "locked",
      productCode: "full_report_single_v1",
      price: { currency: "EUR", minorUnits: 890, display: "€8,90" },
    });
    // A refusal carries no report field of any kind: the only report payload is the 200 branch.
    expect(result).not.toHaveProperty("resource");
  });

  it("treats an unreadable refusal as a refusal, and every other status as unavailable", async () => {
    expect(
      await readReport("scan-1", { fetchFn: vi.fn(async () => jsonResponse({}, 402)) }),
    ).toEqual({ kind: "unavailable", status: 402 });
    expect(
      await readReport("scan-1", { fetchFn: vi.fn(async () => jsonResponse({}, 401)) }),
    ).toEqual({ kind: "authentication_required" });
    expect(
      await readReport("scan-1", { fetchFn: vi.fn(async () => jsonResponse({}, 404)) }),
    ).toEqual({ kind: "not_found" });
    expect(
      await readReport("scan-1", { fetchFn: vi.fn(async () => jsonResponse({}, 503)) }),
    ).toEqual({ kind: "unavailable", status: 503 });
  });

  it("throws on an invalid 200 payload instead of presenting a partial report", async () => {
    const fetchFn = vi.fn(async () => jsonResponse({ invalid: true }, 200));
    await expect(readReport("scan-1", { fetchFn })).rejects.toThrow("scan_resource_invalid");
  });
});
