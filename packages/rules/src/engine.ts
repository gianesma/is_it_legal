import {
  observedEvidenceSchema,
  scanJobSchema,
  ruleEvaluationSchema,
  evaluationRunSchema,
  summarizeEvaluations,
} from "@site-compliance/shared";
import type { Finding, ObservedEvidence, RuleEvaluation, ScanJob } from "@site-compliance/shared";
import { evaluateRule } from "./index.js";
import { defineCatalog, technicalCatalog } from "./catalog.js";
import type { RuleCatalog } from "./catalog.js";
import {
  jurisdictionWarnings,
  resolveApplicability,
  JURISDICTION_REGISTRY_VERSION,
} from "./applicability.js";
import { immutable } from "./immutable.js";

export const ENGINE_VERSION = "1.0.0";
const key = (evaluation: { ruleId: string; ruleVersion: string }) =>
  `${evaluation.ruleId}@${evaluation.ruleVersion}`;
const undetermined = (evaluation: RuleEvaluation) =>
  ["inconclusive", "manual_review_required", "technical_error"].includes(evaluation.outcome);

/** No clock, IO, random IDs or mutable configuration. Inputs and catalog identify the result. */
export function evaluateCatalog(
  input: { job: ScanJob; evidence: readonly ObservedEvidence[]; evaluatedAt: string },
  suppliedCatalog: RuleCatalog = technicalCatalog,
) {
  const job = scanJobSchema.parse(input.job);
  if (!["completed", "partial"].includes(job.status) || !job.startedAt || !job.finishedAt)
    throw new Error("Evaluation requires a completed or partial scan");
  evaluationRunSchema.shape.evaluatedAt.parse(input.evaluatedAt);
  if (Date.parse(input.evaluatedAt) < Date.parse(job.finishedAt))
    throw new Error("Invalid evaluation timestamp");
  const evidence = input.evidence
    .map((item) => observedEvidenceSchema.parse(item))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const startedAt = Date.parse(job.startedAt);
  const finishedAt = Date.parse(job.finishedAt);
  if (new Set(evidence.map((item) => item.id)).size !== evidence.length)
    throw new Error("Duplicate evidence identifiers");
  if (
    evidence.some(
      (item) =>
        item.scanJobId !== job.id ||
        Date.parse(item.observedAt) < startedAt ||
        Date.parse(item.observedAt) > finishedAt,
    )
  )
    throw new Error("Invalid evidence scan or timestamp");
  immutable(evidence);
  immutable(job);
  const catalog = defineCatalog(suppliedCatalog);
  const applicability = catalog.rules.map((entry) =>
    resolveApplicability(entry.metadata, job.request, job.startedAt ?? job.createdAt),
  );
  const evaluations: RuleEvaluation[] = catalog.rules.map((entry, index) => {
    const rule = entry.metadata;
    const applicable = applicability[index];
    if (!applicable) throw new Error("Missing applicability decision");
    const context = {
      scanJobId: job.id,
      request: job.request,
      scannedAt: job.startedAt ?? job.createdAt,
      evaluatedAt: input.evaluatedAt,
      evaluationId: `${rule.id}@${rule.version}`,
      applicability: applicable.status,
    };
    const unresolved = (
      outcome: "not_applicable" | "manual_review_required" | "technical_error",
      rationale: string,
    ) =>
      ruleEvaluationSchema.parse({
        id: context.evaluationId,
        scanJobId: job.id,
        ruleId: rule.id,
        ruleVersion: rule.version,
        jurisdiction: rule.jurisdiction,
        evaluatedAt: input.evaluatedAt,
        method: "automatic",
        outcome,
        evidenceIds: [],
        risk: null,
        confidence: outcome === "not_applicable" ? "high" : "low",
        rationale,
        requiresHumanReview: outcome !== "not_applicable",
      });
    if (applicable.status === "not_applicable")
      return unresolved("not_applicable", applicable.rationale);
    if (applicable.status === "unknown" || rule.checkMode === "manual")
      return unresolved(
        "manual_review_required",
        applicable.status === "unknown"
          ? applicable.rationale
          : "This rule requires human interpretation; no manual assessment has been performed.",
      );
    try {
      return evaluateRule(rule, evidence, immutable(context), entry.evaluate);
    } catch {
      // Neither exception messages nor invented references may cross the reporting boundary.
      return unresolved(
        "technical_error",
        "The evaluator could not produce a valid result; technical review is required.",
      );
    }
  });
  const coverageWarnings = jurisdictionWarnings(job.request);
  const run = evaluationRunSchema.parse({
    catalogVersion: catalog.version,
    engineVersion: ENGINE_VERSION,
    jurisdictionRegistryVersion: JURISDICTION_REGISTRY_VERSION,
    evaluatedAt: input.evaluatedAt,
    applicability,
    consideredRules: evaluations.map(key),
    appliedRules: applicability.filter((item) => item.status === "applicable").map(key),
    notApplicableRules: evaluations.filter((item) => item.outcome === "not_applicable").map(key),
    undeterminedRules: evaluations.filter(undetermined).map(key),
    evidenceIds: [...new Set(evaluations.flatMap((item) => item.evidenceIds))].sort(),
    coverageWarnings,
    summary: summarizeEvaluations(evaluations, coverageWarnings),
  });
  const findings: Finding[] = evaluations
    .filter((evaluation) => evaluation.outcome === "potential_concern" || undetermined(evaluation))
    .map((evaluation) => {
      const rule = catalog.rules.find((entry) => entry.metadata.id === evaluation.ruleId)?.metadata;
      if (!rule) throw new Error("Missing rule metadata");
      return {
        id: `finding:${evaluation.id}`,
        evaluationId: evaluation.id,
        title: rule.title,
        interpretation: evaluation.rationale,
        suggestedCorrections:
          evaluation.outcome === "potential_concern" ? [rule.suggestedCorrection] : [],
        humanReviewQuestions: evaluation.requiresHumanReview
          ? ["Which additional evidence or technical review is needed to resolve this check?"]
          : [],
      };
    });
  return {
    rules: catalog.rules.map((entry) => entry.metadata),
    evidence,
    evaluations,
    findings,
    evaluationRun: run,
  };
}
