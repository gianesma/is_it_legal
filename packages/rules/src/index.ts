import { complianceRuleSchema, ruleEvaluationSchema } from "@site-compliance/shared";
import type {
  ComplianceRule,
  ObservedEvidence,
  RuleEvaluation,
  ScanRequest,
} from "@site-compliance/shared";

export interface EvaluationContext {
  scanJobId: string;
  request: ScanRequest;
  scannedAt: string;
  evaluatedAt: string;
  evaluationId: string;
  /** Explicit decision by a future applicability policy; never inferred from country alone. */
  applicability: "applicable" | "not_applicable" | "unknown";
}

export type AutomaticDecision = Pick<
  RuleEvaluation,
  "outcome" | "evidenceIds" | "risk" | "confidence" | "rationale" | "requiresHumanReview"
>;
export type RuleEvaluator = (
  evidence: readonly ObservedEvidence[],
  context: EvaluationContext,
) => AutomaticDecision;

/** No shipped legal rules. Each future rule requires source review and a versioned evaluator. */
export const ruleCatalog: readonly ComplianceRule[] = Object.freeze([]);

export function evaluateRule(
  definition: ComplianceRule,
  evidence: readonly ObservedEvidence[],
  context: EvaluationContext,
  evaluator?: RuleEvaluator,
): RuleEvaluation {
  const rule = complianceRuleSchema.parse(definition);
  if (
    !Number.isFinite(Date.parse(context.scannedAt)) ||
    !Number.isFinite(Date.parse(context.evaluatedAt))
  )
    throw new Error("Invalid evaluation timestamps");
  if (evidence.some((item) => item.scanJobId !== context.scanJobId))
    throw new Error("Evidence belongs to another scan");
  const base = {
    id: context.evaluationId,
    scanJobId: context.scanJobId,
    ruleId: rule.id,
    ruleVersion: rule.version,
    jurisdiction: rule.jurisdiction,
    evaluatedAt: context.evaluatedAt,
    method: "automatic" as const,
  };
  const unresolved = (reason: string): RuleEvaluation =>
    ruleEvaluationSchema.parse({
      ...base,
      outcome: "inconclusive",
      evidenceIds: [],
      risk: null,
      confidence: "low",
      rationale: reason,
      requiresHumanReview: true,
    });
  const date = new Date(context.scannedAt).toISOString().slice(0, 10);
  if (date < rule.validFrom || (rule.validUntil && date > rule.validUntil))
    return unresolved("Rule version is outside its validity interval for this scan.");
  if (context.applicability === "not_applicable")
    return ruleEvaluationSchema.parse({
      ...base,
      outcome: "not_applicable",
      evidenceIds: [],
      risk: null,
      confidence: "high",
      rationale: "Explicit applicability decision excludes this rule.",
      requiresHumanReview: false,
    });
  if (context.applicability === "unknown")
    return unresolved("Jurisdiction or applicability requires human review.");
  if (rule.checkMode === "manual")
    return unresolved("This rule requires a manual evaluation; none has been performed.");
  if (!rule.requiredEvidenceKinds.every((kind) => evidence.some((item) => item.kind === kind)))
    return unresolved("Required evidence is missing. No compliance conclusion can be drawn.");
  if (!evaluator) return unresolved("No automatic evaluator is registered for this rule version.");
  const decision = evaluator(evidence, context);
  if (decision.evidenceIds.some((id) => !evidence.some((item) => item.id === id)))
    throw new Error("Evaluator referenced unknown evidence");
  return ruleEvaluationSchema.parse({
    ...decision,
    ...base,
    requiresHumanReview: rule.checkMode === "hybrid" || decision.requiresHumanReview,
  });
}
