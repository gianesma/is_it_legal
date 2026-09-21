import { describe, expect, it } from "vitest";
import { scanReportSchema } from "@site-compliance/shared";
import { evaluateScanEvidence } from "@site-compliance/scanner-core";
import { ScanExecutionError } from "@site-compliance/scanner-core/application";
import { collectLocalHtmlFixture } from "./html-fixture.js";
import { evaluateCollectedEvidence } from "./evaluate.js";

const time = "2026-09-20T09:00:00Z";
const businessTime = "2026-09-21T09:00:00Z";
const evaluatedJob = {
  id: "local-html-fixture",
  status: "partial" as const,
  createdAt: time,
  startedAt: time,
  finishedAt: time,
  request: {
    url: "https://example.com/",
    operatorCountry: "IT",
    targetMarkets: [{ kind: "country" as const, countryCode: "GB" }],
  },
};

describe("catalog version dispatch for collected evidence", () => {
  it("resolves 1.2.0 through the additive entry with all twelve rules", async () => {
    const collected = await collectLocalHtmlFixture();
    const report = evaluateCollectedEvidence({
      job: evaluatedJob,
      evidence: collected.evidence,
      evaluatedAt: time,
      limitations: collected.limitations,
      catalogVersion: "1.2.0",
    });
    expect(scanReportSchema.parse(report)).toEqual(report);
    expect(report.evaluationRun?.catalogVersion).toBe("1.2.0");
    expect(report.rules).toHaveLength(12);
    expect(report.evaluations.filter((item) => item.ruleId.startsWith("consent."))).toHaveLength(4);
  });
  it("resolves 1.3.0 through the additive business entry with all sixteen rules", async () => {
    const collected = await collectLocalHtmlFixture(
      {
        id: "local-html-fixture",
        status: "queued" as const,
        createdAt: businessTime,
        request: evaluatedJob.request,
      },
      () => businessTime,
    );
    const report = evaluateCollectedEvidence({
      job: {
        ...evaluatedJob,
        createdAt: businessTime,
        startedAt: businessTime,
        finishedAt: businessTime,
      },
      evidence: collected.evidence,
      evaluatedAt: businessTime,
      limitations: collected.limitations,
      catalogVersion: "1.3.0",
    });
    expect(scanReportSchema.parse(report)).toEqual(report);
    expect(report.evaluationRun?.catalogVersion).toBe("1.3.0");
    expect(report.rules).toHaveLength(16);
    expect(report.evaluations.filter((item) => item.ruleId.startsWith("business."))).toHaveLength(
      4,
    );
  });
  it("resolves 1.4.0 through the additive contact-form entry with all twenty-one rules", async () => {
    const collected = await collectLocalHtmlFixture(
      {
        id: "local-html-fixture",
        status: "queued" as const,
        createdAt: businessTime,
        request: evaluatedJob.request,
      },
      () => businessTime,
    );
    const report = evaluateCollectedEvidence({
      job: {
        ...evaluatedJob,
        createdAt: businessTime,
        startedAt: businessTime,
        finishedAt: businessTime,
      },
      evidence: collected.evidence,
      evaluatedAt: businessTime,
      limitations: collected.limitations,
      catalogVersion: "1.4.0",
    });
    expect(scanReportSchema.parse(report)).toEqual(report);
    expect(report.evaluationRun?.catalogVersion).toBe("1.4.0");
    expect(report.rules).toHaveLength(21);
    expect(
      report.evaluations.filter((item) => item.ruleId.startsWith("contact-form.")),
    ).toHaveLength(5);
  });
  it("keeps 1.0.0 and 1.1.0 on the pinned historical evaluators, ignoring the consent stream", async () => {
    const collected = await collectLocalHtmlFixture();
    const withoutConsent = collected.evidence.filter(
      (item) => item.collector.id !== "html-consent",
    );
    const semantics = (report: ReturnType<typeof evaluateScanEvidence>) => ({
      rules: report.rules,
      evaluations: report.evaluations,
      findings: report.findings,
      evaluationRun: report.evaluationRun,
    });
    for (const catalogVersion of ["1.0.0", "1.1.0"] as const) {
      const dispatched = evaluateCollectedEvidence({
        job: evaluatedJob,
        evidence: collected.evidence,
        evaluatedAt: time,
        limitations: collected.limitations,
        catalogVersion,
      });
      const pinned = evaluateScanEvidence({
        job: evaluatedJob,
        evidence: withoutConsent,
        evaluatedAt: time,
        limitations: collected.limitations,
        catalogVersion,
      });
      expect(semantics(dispatched)).toEqual(semantics(pinned));
      expect(dispatched.evaluationRun?.catalogVersion).toBe(catalogVersion);
      expect(dispatched.rules.some((rule) => rule.id.startsWith("consent."))).toBe(false);
    }
  });
  it("fails loudly for an unknown version, never falling back to another catalog", async () => {
    const collected = await collectLocalHtmlFixture();
    expect(() =>
      evaluateCollectedEvidence({
        job: evaluatedJob,
        evidence: collected.evidence,
        evaluatedAt: time,
        limitations: collected.limitations,
        catalogVersion: "9.9.9",
      }),
    ).toThrowError(ScanExecutionError);
    try {
      evaluateCollectedEvidence({
        job: evaluatedJob,
        evidence: collected.evidence,
        evaluatedAt: time,
        limitations: collected.limitations,
        catalogVersion: "9.9.9",
      });
    } catch (error) {
      expect(error).toMatchObject({ code: "unsupported_catalog" });
      expect(JSON.stringify(error)).not.toContain("9.9.9");
    }
  });
});
