import { describe, expect, it, vi } from "vitest";
import type { ComplianceRule, ObservedEvidence } from "@site-compliance/shared";
import { evaluateRule, ruleCatalog } from "./index.js";
import type { EvaluationContext, RuleEvaluator } from "./index.js";

// Synthetic metadata for engine tests only. Not a normative rule and not in the catalog.
const rule: ComplianceRule = {
  id: "test.transport",
  version: "1.0.0",
  title: "Synthetic test rule",
  jurisdiction: { code: "TEST", kind: "supranational", name: "Test jurisdiction" },
  normativeSources: [
    {
      title: "Test placeholder",
      url: "https://example.com/test",
      reference: "Test only; no legal authority",
      retrievedAt: "2026-01-01T00:00:00Z",
    },
  ],
  validFrom: "2026-01-01",
  validUntil: "2026-12-31",
  checkMode: "automatic",
  requiredEvidenceKinds: ["transport"],
  applicabilityNotes: "Explicit test applicability",
  limitations: "Synthetic test only",
};
const evidence: ObservedEvidence = {
  id: "e1",
  scanJobId: "s1",
  kind: "transport",
  sourceUrl: "https://example.com/",
  observedAt: "2026-09-18T09:00:00Z",
  observation: "Synthetic observation",
  data: { https: true },
  collectionMethod: "automatic",
  collector: { id: "test", version: "1.0.0" },
};
const context: EvaluationContext = {
  scanJobId: "s1",
  evaluationId: "v1",
  request: {
    url: "https://example.com/",
    operatorCountry: "IT",
    targetMarkets: [{ kind: "country", countryCode: "FR" }],
  },
  scannedAt: "2026-09-18T09:00:00Z",
  evaluatedAt: "2026-09-18T09:01:00Z",
  applicability: "applicable",
};
const evaluator: RuleEvaluator = () => ({
  outcome: "no_concern_observed",
  evidenceIds: ["e1"],
  risk: "none_detected",
  confidence: "high",
  rationale: "Synthetic evidence supports this single test check",
  requiresHumanReview: false,
});

describe("versioned rule evaluation", () => {
  it("ships technical baselines only, not normative rules", () => {
    expect(ruleCatalog).toHaveLength(4);
    expect(ruleCatalog.every((rule) => rule.category === "technical_baseline")).toBe(true);
  });
  it("preserves rule identity, version, jurisdiction and evidence", () => {
    expect(evaluateRule(rule, [evidence], context, evaluator)).toMatchObject({
      ruleId: rule.id,
      ruleVersion: "1.0.0",
      jurisdiction: rule.jurisdiction,
      evidenceIds: ["e1"],
      risk: "none_detected",
    });
  });
  it.each(["2025-12-31T23:59:59Z", "2027-01-01T00:00:00Z"])(
    "does not apply rules outside validity: %s",
    (scannedAt) => {
      const check = vi.fn(evaluator);
      expect(evaluateRule(rule, [evidence], { ...context, scannedAt }, check)).toMatchObject({
        outcome: "inconclusive",
        risk: null,
        requiresHumanReview: true,
      });
      expect(check).not.toHaveBeenCalled();
    },
  );
  it("does not turn missing evidence into no concern", () => {
    expect(evaluateRule(rule, [], context, evaluator)).toMatchObject({
      outcome: "inconclusive",
      risk: null,
    });
  });
  it("does not infer applicability from the operator country", () => {
    expect(
      evaluateRule(rule, [evidence], { ...context, applicability: "unknown" }, evaluator).outcome,
    ).toBe("inconclusive");
  });
  it("respects explicit exclusions", () => {
    expect(
      evaluateRule(rule, [], { ...context, applicability: "not_applicable" }, evaluator).outcome,
    ).toBe("not_applicable");
  });
  it("never claims to have performed a manual check", () => {
    const check = vi.fn(evaluator);
    expect(
      evaluateRule({ ...rule, checkMode: "manual" }, [evidence], context, check),
    ).toMatchObject({ method: "automatic", outcome: "inconclusive", requiresHumanReview: true });
    expect(check).not.toHaveBeenCalled();
  });
  it("retains human review for hybrid checks", () => {
    expect(
      evaluateRule({ ...rule, checkMode: "hybrid" }, [evidence], context, evaluator)
        .requiresHumanReview,
    ).toBe(true);
  });
  it("fails closed when an evaluator is absent", () =>
    expect(evaluateRule(rule, [evidence], context).outcome).toBe("inconclusive"));
  it("rejects invented evidence references", () => {
    expect(() =>
      evaluateRule(rule, [evidence], context, () => ({
        ...evaluator([evidence], context),
        evidenceIds: ["invented"],
      })),
    ).toThrow("unknown evidence");
  });
  it("rejects evidence from another scan", () => {
    expect(() =>
      evaluateRule(rule, [{ ...evidence, scanJobId: "s2" }], context, evaluator),
    ).toThrow("another scan");
  });
});
