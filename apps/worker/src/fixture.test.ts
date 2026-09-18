import { describe, expect, it } from "vitest";
import { scanReportSchema } from "@site-compliance/shared";
import { evaluateLocalFixture } from "./fixture.js";

describe("offline worker integration", () => {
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
