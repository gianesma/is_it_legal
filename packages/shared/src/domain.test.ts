import { describe, expect, it } from "vitest";
import {
  complianceRuleSchema,
  riskLevelSchema,
  ruleEvaluationSchema,
  scanJobSchema,
  scanReportSchema,
  scanRequestSchema,
} from "./domain.js";
import { AUDIT_DISCLAIMER } from "./index.js";

const time = "2026-09-18T09:00:00Z";
const request = {
  url: "https://example.com",
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "DE" }],
};
const rule = {
  id: "test",
  version: "1.0.0",
  title: "Test only",
  jurisdiction: { code: "TEST", kind: "country", name: "Test" },
  normativeSources: [
    {
      title: "Test source",
      url: "https://example.com",
      reference: "Not a legal rule",
      retrievedAt: time,
    },
  ],
  validFrom: "2026-01-01",
  checkMode: "automatic",
  requiredEvidenceKinds: ["transport"],
  applicabilityNotes: "Test only",
  limitations: "Synthetic",
};
const evaluation = {
  id: "v1",
  scanJobId: "s1",
  ruleId: "test",
  ruleVersion: "1.0.0",
  jurisdiction: rule.jurisdiction,
  evaluatedAt: time,
  method: "automatic",
  outcome: "no_concern_observed",
  evidenceIds: ["e1"],
  risk: "none_detected",
  confidence: "high",
  rationale: "Test",
  requiresHumanReview: false,
};
const report = {
  schemaVersion: "1.0.0",
  job: {
    id: "s1",
    request,
    status: "completed",
    createdAt: time,
    startedAt: time,
    finishedAt: time,
  },
  generatedAt: time,
  rules: [rule],
  evaluations: [evaluation],
  findings: [],
  evidence: [
    {
      id: "e1",
      scanJobId: "s1",
      kind: "transport",
      sourceUrl: "https://example.com",
      observedAt: time,
      observation: "Synthetic fact",
      data: {},
      collectionMethod: "automatic",
      collector: { id: "test", version: "1.0.0" },
    },
  ],
  limitations: ["Synthetic report"],
  disclaimer: AUDIT_DISCLAIMER,
};

describe("domain invariants", () => {
  it.each(["legal", "illegal", "highly_illegal"])("rejects verdict terminology %s", (risk) =>
    expect(riskLevelSchema.safeParse(risk).success).toBe(false),
  );
  it("requires operator country and at least one target market", () => {
    expect(scanRequestSchema.safeParse({ ...request, targetMarkets: [] }).success).toBe(false);
    expect(scanRequestSchema.safeParse({ ...request, operatorCountry: "Italy" }).success).toBe(
      false,
    );
  });
  it("requires terminal timestamps", () =>
    expect(
      scanJobSchema.safeParse({ id: "s1", request, status: "completed", createdAt: time }).success,
    ).toBe(false));
  it("rejects reversed rule validity", () =>
    expect(complianceRuleSchema.safeParse({ ...rule, validUntil: "2025-01-01" }).success).toBe(
      false,
    ));
  it("rejects no-concern results without evidence", () =>
    expect(ruleEvaluationSchema.safeParse({ ...evaluation, evidenceIds: [] }).success).toBe(false));
  it("requires human review for critical risk", () =>
    expect(
      ruleEvaluationSchema.safeParse({
        ...evaluation,
        outcome: "potential_concern",
        risk: "critical_review_required",
      }).success,
    ).toBe(false));
  it("accepts a coherent report", () =>
    expect(scanReportSchema.safeParse(report).success).toBe(true));
  it("rejects mismatched rule versions", () =>
    expect(
      scanReportSchema.safeParse({
        ...report,
        evaluations: [{ ...evaluation, ruleVersion: "2.0.0" }],
      }).success,
    ).toBe(false));
  it("rejects missing evidence references", () =>
    expect(scanReportSchema.safeParse({ ...report, evidence: [] }).success).toBe(false));
  it("rejects cross-scan references", () =>
    expect(
      scanReportSchema.safeParse({ ...report, evaluations: [{ ...evaluation, scanJobId: "s2" }] })
        .success,
    ).toBe(false));
  it("rejects duplicate evidence identifiers", () =>
    expect(
      scanReportSchema.safeParse({ ...report, evidence: [...report.evidence, ...report.evidence] })
        .success,
    ).toBe(false));
  it("rejects findings without a matching evaluation", () =>
    expect(
      scanReportSchema.safeParse({
        ...report,
        findings: [
          {
            id: "f1",
            evaluationId: "unknown",
            title: "Test",
            interpretation: "Test",
            suggestedCorrections: [],
            humanReviewQuestions: [],
          },
        ],
      }).success,
    ).toBe(false));
});
