import { describe, expect, it } from "vitest";
import {
  scanSubmissionSchema,
  managedScanJobSchema,
  publicScanError,
  publicScanErrorSchema,
} from "./scan-lifecycle.js";

const request = {
  url: "https://example.com/",
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "FR" }],
};
const time = "2026-09-19T10:00:00Z";
const queued = () => ({
  id: "opaque-id",
  ...scanSubmissionSchema.parse(request),
  status: "queued",
  phase: "waiting",
  createdAt: time,
  updatedAt: time,
  attempt: 0,
});
describe("additive scheduling contracts", () => {
  it("canonicalizes URL, market sets and declared processing without changing the input", () => {
    const input = {
      ...request,
      url: "https://EXAMPLE.com:443/a/../#fragment",
      targetMarkets: [
        { kind: "country", countryCode: "IT" },
        { kind: "country", countryCode: "FR" },
        { kind: "country", countryCode: "IT" },
      ],
      siteContext: {
        siteType: "service",
        declaredProcessing: ["analytics", "contact_forms", "analytics"],
      },
    };
    const before = JSON.stringify(input);
    const parsed = scanSubmissionSchema.parse(input);
    expect(parsed.request.url).toBe("https://example.com/");
    expect(parsed.request.targetMarkets).toHaveLength(2);
    expect(parsed).toEqual(
      scanSubmissionSchema.parse({
        ...input,
        targetMarkets: [...input.targetMarkets].reverse(),
        siteContext: { ...input.siteContext, declaredProcessing: ["contact_forms", "analytics"] },
        catalogVersion: "1.4.0",
      }),
    );
    expect(JSON.stringify(input)).toBe(before);
  });
  it("deduplicates worldwide but rejects mixing it with explicit markets", () => {
    expect(
      scanSubmissionSchema.parse({
        ...request,
        targetMarkets: [{ kind: "worldwide" }, { kind: "worldwide" }],
      }).request.targetMarkets,
    ).toEqual([{ kind: "worldwide" }]);
    expect(
      scanSubmissionSchema.safeParse({
        ...request,
        targetMarkets: [{ kind: "worldwide" }, ...request.targetMarkets],
      }).success,
    ).toBe(false);
  });
  it.each([
    "ftp://example.com",
    "http://localhost",
    "http://127.0.0.1",
    "http://169.254.169.254",
    "https://example.com:444",
    "https://user:secret@example.com",
  ])("rejects unsafe submission URL %s", (url) => {
    expect(scanSubmissionSchema.safeParse({ ...request, url }).success).toBe(false);
  });
  it.each([
    { operatorCountry: "Italy" },
    { operatorCountry: "it" },
    { targetMarkets: [] },
    { targetMarkets: [{ kind: "country", countryCode: "italy" }] },
    { targetMarkets: [{ kind: "unknown" }] },
    { catalogVersion: "2.0.0" },
    { idempotencyKey: "contains a space" },
  ])("rejects invalid request fields %j", (invalid) => {
    expect(scanSubmissionSchema.safeParse({ ...request, ...invalid }).success).toBe(false);
  });
  it("retains existing geographic format support rather than pretending ISO/legal completeness", () => {
    expect(
      scanSubmissionSchema.safeParse({
        ...request,
        operatorCountry: "US",
        targetMarkets: [{ kind: "region", code: "EU" }],
      }).success,
    ).toBe(true);
  });
  it("does not collapse query order or distinct document paths", () => {
    expect(
      scanSubmissionSchema.parse({ ...request, url: "https://example.com/privacy" }),
    ).not.toEqual(scanSubmissionSchema.parse({ ...request, url: "https://example.com/privacy/" }));
    expect(
      scanSubmissionSchema.parse({ ...request, url: "https://example.com/?a=1&b=2" }),
    ).not.toEqual(scanSubmissionSchema.parse({ ...request, url: "https://example.com/?b=2&a=1" }));
  });
  it("validates queued and running states without changing legacy job shapes", () => {
    expect(managedScanJobSchema.parse(queued())).toMatchObject({
      status: "queued",
      phase: "waiting",
      attempt: 0,
      catalogVersion: "1.4.0",
    });
    expect(
      managedScanJobSchema.parse({
        ...queued(),
        status: "running",
        phase: "validating_target",
        attempt: 1,
        startedAt: time,
      }),
    ).toMatchObject({ status: "running" });
  });
  it.each([
    { phase: "completed" },
    { status: "completed" },
    { status: "failed" },
    { attempt: 1 },
    { error: publicScanError("timeout", "waiting") },
    { updatedAt: "2026-09-18T00:00:00Z" },
  ])("rejects inconsistent state %j", (invalid) => {
    expect(managedScanJobSchema.safeParse({ ...queued(), ...invalid }).success).toBe(false);
  });
  it("public errors allow only fixed messages/flags and no diagnostic fields", () => {
    const error = publicScanError("timeout", "collecting_evidence");
    expect(error).toMatchObject({ code: "timeout", retryable: true, phase: "collecting_evidence" });
    expect(
      publicScanErrorSchema.safeParse({ ...error, message: "https://secret.example?token=secret" })
        .success,
    ).toBe(false);
    expect(publicScanErrorSchema.safeParse({ ...error, stack: "private stack" }).success).toBe(
      false,
    );
    expect(publicScanErrorSchema.safeParse({ ...error, retryable: false }).success).toBe(false);
  });
  it("rate-limited errors carry a generic message and exactly one integer Retry-After", () => {
    const limited = publicScanError("rate_limited", "waiting", { retryAfterSeconds: 7 });
    expect(limited).toMatchObject({
      code: "rate_limited",
      message: "Troppe richieste. Riprova più tardi.",
      retryable: false,
      retryAfterSeconds: 7,
    });
    expect(publicScanErrorSchema.safeParse(limited).success).toBe(true);
    // No quota detail, no decimals and no Retry-After outside the rate-limited code.
    expect(publicScanErrorSchema.safeParse({ ...limited, retryAfterSeconds: 1.5 }).success).toBe(
      false,
    );
    expect(
      publicScanErrorSchema.safeParse({ ...limited, retryAfterSeconds: undefined }).success,
    ).toBe(false);
    expect(
      publicScanErrorSchema.safeParse({
        ...publicScanError("timeout", "waiting"),
        retryAfterSeconds: 7,
      }).success,
    ).toBe(false);
    expect(
      publicScanErrorSchema.safeParse({
        ...limited,
        detail: "client quota exceeded",
      }).success,
    ).toBe(false);
  });
});
