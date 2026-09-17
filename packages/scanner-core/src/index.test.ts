import { describe, expect, it } from "vitest";
import { assembleScanReport, createScanJob } from "./index.js";

const request = {
  url: "https://example.com",
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "FR" }],
};
const createdAt = "2026-09-18T09:00:00Z";

describe("scan orchestration contracts", () => {
  it("creates a validated queued job without doing network IO", () => {
    expect(createScanJob(request, "scan-1", createdAt)).toMatchObject({
      status: "queued",
      request: { url: "https://example.com/" },
    });
  });
  it("rejects unsafe input at the orchestration boundary", () => {
    expect(() =>
      createScanJob({ ...request, url: "http://localhost" }, "scan-1", createdAt),
    ).toThrow();
  });
  it("assembles a partial report with explicit limitations", () => {
    const report = assembleScanReport({
      job: {
        ...createScanJob(request, "scan-1", createdAt),
        status: "partial",
        startedAt: createdAt,
        finishedAt: createdAt,
      },
      generatedAt: createdAt,
      evidence: [],
      rules: [],
      evaluations: [],
      findings: [],
      limitations: ["No evidence collected in this synthetic test"],
    });
    expect(report.disclaimer).toContain("non costituisce consulenza legale");
    expect(report.job.status).toBe("partial");
  });
  it("rejects reports for queued jobs", () => {
    expect(() =>
      assembleScanReport({
        job: createScanJob(request, "scan-1", createdAt),
        generatedAt: createdAt,
        evidence: [],
        rules: [],
        evaluations: [],
        findings: [],
        limitations: ["Pending"],
      }),
    ).toThrow();
  });
});
