import { describe, expect, it } from "vitest";
import { scanReportSchema } from "@site-compliance/shared";
import { evaluateLocalFixture } from "./fixture.js";
import { collectLocalHtmlFixture, evaluateLocalHtmlFixture } from "./html-fixture.js";

describe("offline worker integration", () => {
  it("evaluates documentary and consent baselines through the offline HTML flow", async () => {
    const report = await evaluateLocalHtmlFixture();
    expect(scanReportSchema.parse(report)).toEqual(report);
    expect(report.evaluationRun?.catalogVersion).toBe("1.2.0");
    const documents = report.evaluations.filter((item) => item.ruleId.startsWith("document."));
    expect(documents).toHaveLength(4);
    expect(
      documents.every((item) => item.outcome === "no_concern_observed" && item.requiresHumanReview),
    ).toBe(true);
    const consent = report.evaluations.filter((item) => item.ruleId.startsWith("consent."));
    expect(consent).toHaveLength(4);
    expect(
      consent
        .filter((item) => item.ruleId.endsWith("cookie-policy-findability"))
        .every((item) => item.outcome === "potential_concern" && item.requiresHumanReview),
    ).toBe(true);
    expect(
      consent
        .filter((item) => item.ruleId.endsWith("consent-interface-review"))
        .every((item) => item.outcome === "no_concern_observed" && item.risk === "none_detected"),
    ).toBe(true);
    expect(await evaluateLocalHtmlFixture()).toEqual(report);
  });
  it("runs the static HTML collector on fixed local responses and exits without networking", async () => {
    const result = await collectLocalHtmlFixture();
    expect(await collectLocalHtmlFixture()).toEqual(result);
    expect(result.evidence.find((item) => item.data.recordType === "scan")?.data).toMatchObject({
      pagesAttempted: 2,
      status: "complete",
    });
    expect(result.evidence.some((item) => item.data.recordType === "form")).toBe(true);
    expect(result.evidence.some((item) => item.data.candidate === "privacy")).toBe(true);
    expect(JSON.stringify(result)).not.toContain("<!doctype");
  });
  it("assembles a deterministic versioned report through scanner-core", () => {
    const report = evaluateLocalFixture();
    expect(scanReportSchema.parse(report)).toEqual(report);
    expect(evaluateLocalFixture()).toEqual(report);
    expect(report.schemaVersion).toBe("1.1.0");
    expect(report.evaluationRun?.summary.counts.no_concern_observed).toBe(4);
    expect(report.evaluationRun?.consideredRules).toHaveLength(4);
    expect(report.evaluationRun?.evidenceIds).toEqual(["fixture-transport"]);
  });
  it("rejects a forged summary or evidence reference", () => {
    const report = evaluateLocalFixture();
    if (!report.evaluationRun) throw new Error("Missing trace");
    report.evaluationRun.summary.counts.no_concern_observed = 99;
    expect(scanReportSchema.safeParse(report).success).toBe(false);
    const other = evaluateLocalFixture();
    if (!other.evaluationRun) throw new Error("Missing trace");
    other.evaluationRun.evidenceIds = ["invented"];
    expect(scanReportSchema.safeParse(other).success).toBe(false);
  });
});
