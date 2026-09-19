import { z } from "zod";
import { publicHttpUrlSchema } from "./url.js";

const id = z.string().min(1).max(120);
const text = z.string().min(1).max(4000);
const timestamp = z.iso.datetime();
export const versionSchema = z
  .string()
  .max(32)
  .regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
const version = versionSchema;
// Format validation only. A reviewed ISO 3166-1 catalog will back the future selectors.
export const countryCodeSchema = z.string().regex(/^[A-Z]{2}$/);
export const jurisdictionSchema = z.object({
  code: id,
  kind: z.enum(["country", "supranational", "global"]),
  name: z.string().min(1).max(200),
});
export const targetMarketSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("country"), countryCode: countryCodeSchema }),
  z.object({ kind: z.literal("region"), code: id }),
  z.object({ kind: z.literal("worldwide") }),
]);
export const riskLevelSchema = z.enum([
  "none_detected",
  "low",
  "medium",
  "high",
  "critical_review_required",
]);
export const confidenceLevelSchema = z.enum(["low", "medium", "high"]);
export const scanStatusSchema = z.enum([
  "queued",
  "running",
  "completed",
  "partial",
  "failed",
  "cancelled",
]);
export const scanRequestSchema = z.object({
  url: publicHttpUrlSchema,
  operatorCountry: countryCodeSchema,
  targetMarkets: z.array(targetMarketSchema).min(1).max(100),
  siteContext: z
    .object({
      siteType: z.enum(["informational", "ecommerce", "service", "other", "unknown"]),
      declaredProcessing: z.array(
        z.enum(["analytics", "advertising", "contact_forms", "accounts", "payments", "unknown"]),
      ),
    })
    .optional(),
});
export const scanJobSchema = z
  .object({
    id,
    request: scanRequestSchema,
    status: scanStatusSchema,
    createdAt: timestamp,
    startedAt: timestamp.optional(),
    finishedAt: timestamp.optional(),
    failureCode: z
      .enum(["unsafe_destination", "limits_exceeded", "collector_failure", "cancelled"])
      .optional(),
  })
  .superRefine((job, ctx) => {
    const terminal = ["completed", "partial", "failed", "cancelled"].includes(job.status);
    if (
      (job.status === "running" || job.status === "completed" || job.status === "partial") &&
      !job.startedAt
    )
      ctx.addIssue({ code: "custom", message: "Started timestamp required" });
    if (terminal !== Boolean(job.finishedAt))
      ctx.addIssue({
        code: "custom",
        message: "Terminal status requires finish timestamp; active status forbids it",
      });
    if (job.status === "queued" && job.startedAt)
      ctx.addIssue({ code: "custom", message: "Queued job cannot have started" });
    if (job.startedAt && Date.parse(job.startedAt) < Date.parse(job.createdAt))
      ctx.addIssue({ code: "custom", message: "Job cannot start before creation" });
    if (job.finishedAt && Date.parse(job.finishedAt) < Date.parse(job.startedAt ?? job.createdAt))
      ctx.addIssue({ code: "custom", message: "Job cannot finish before starting" });
  });
export const observedEvidenceSchema = z.object({
  id,
  scanJobId: id,
  kind: z.enum([
    "transport",
    "cookie",
    "tracker",
    "consent_banner",
    "policy",
    "company_details",
    "form",
    "third_party_script",
    "other",
  ]),
  sourceUrl: publicHttpUrlSchema,
  observedAt: timestamp,
  observation: text,
  // Keep raw responses/cookie values out of the domain object. Redact at collection.
  data: z.record(
    z.string(),
    z.union([z.string().max(4000), z.number().finite(), z.boolean(), z.null()]),
  ),
  collectionMethod: z.enum(["automatic", "manual"]),
  collector: z.object({ id, version }),
  artifact: z.object({ reference: id, sha256: z.string().regex(/^[a-f0-9]{64}$/) }).optional(),
});
export const ruleScopeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("global") }),
  z
    .object({
      kind: z.literal("geographic"),
      basis: z.enum(["operator", "target_market", "either"]),
      countries: z.array(countryCodeSchema),
      groups: z.array(id),
    })
    .refine((scope) => scope.countries.length + scope.groups.length > 0, "Empty geographic scope"),
]);
const catalogMetadata = {
  description: text,
  category: z.enum(["technical_baseline", "documentary_baseline"]),
  status: z.enum(["draft", "active", "retired"]),
  scope: ruleScopeSchema,
  requiredData: z.array(text).min(1),
  suggestedCorrection: text,
  defaultRisk: riskLevelSchema.nullable(),
};
export const complianceRuleSchema = z
  .object({
    id,
    version,
    title: text,
    jurisdiction: jurisdictionSchema,
    normativeSources: z
      .array(
        z.object({
          title: text,
          url: z.url({ protocol: /^https?$/ }),
          reference: text,
          retrievedAt: timestamp,
          kind: z.enum(["technical_reference", "regulation", "regulator_guidance"]).optional(),
          reviewedOn: z.iso.date().optional(),
        }),
      )
      .min(1),
    validFrom: z.iso.date(),
    validUntil: z.iso.date().optional(),
    checkMode: z.enum(["automatic", "manual", "hybrid"]),
    requiredEvidenceKinds: z.array(observedEvidenceSchema.shape.kind).min(1),
    applicabilityNotes: text,
    limitations: text,
    // Additive metadata: legacy reports remain readable; catalog entries require every field.
    description: catalogMetadata.description.optional(),
    category: catalogMetadata.category.optional(),
    status: catalogMetadata.status.optional(),
    scope: catalogMetadata.scope.optional(),
    requiredData: catalogMetadata.requiredData.optional(),
    suggestedCorrection: catalogMetadata.suggestedCorrection.optional(),
    defaultRisk: catalogMetadata.defaultRisk.optional(),
  })
  .refine((rule) => !rule.validUntil || rule.validUntil >= rule.validFrom, {
    message: "Invalid rule validity interval",
  });
export const catalogRuleSchema = complianceRuleSchema
  .safeExtend({ ...catalogMetadata, id: id.max(79) })
  .refine(
    (rule) =>
      rule.normativeSources.every((source) =>
        rule.category === "technical_baseline"
          ? source.kind === "technical_reference"
          : (source.kind === "regulation" || source.kind === "regulator_guidance") &&
            Boolean(source.reviewedOn),
      ),
    "Catalog sources require explicit classification and documentary review dates",
  );
export const evaluationOutcomeSchema = z.enum([
  "no_concern_observed",
  "potential_concern",
  "inconclusive",
  "not_applicable",
  "manual_review_required",
  "technical_error",
]);
export const ruleEvaluationSchema = z
  .object({
    id,
    scanJobId: id,
    ruleId: id,
    ruleVersion: version,
    jurisdiction: jurisdictionSchema,
    evaluatedAt: timestamp,
    method: z.enum(["automatic", "manual"]),
    outcome: evaluationOutcomeSchema,
    evidenceIds: z.array(id),
    risk: riskLevelSchema.nullable(),
    confidence: confidenceLevelSchema,
    rationale: text,
    requiresHumanReview: z.boolean(),
  })
  .superRefine((evaluation, ctx) => {
    if (
      ["inconclusive", "not_applicable", "manual_review_required", "technical_error"].includes(
        evaluation.outcome,
      ) &&
      evaluation.risk !== null
    )
      ctx.addIssue({ code: "custom", message: "Unevaluated risk must be null" });
    if (
      ["inconclusive", "manual_review_required", "technical_error"].includes(evaluation.outcome) &&
      !evaluation.requiresHumanReview
    )
      ctx.addIssue({ code: "custom", message: "Inconclusive results require human review" });
    if (
      evaluation.outcome === "no_concern_observed" &&
      (evaluation.risk !== "none_detected" || !evaluation.evidenceIds.length)
    )
      ctx.addIssue({
        code: "custom",
        message: "No concern requires evidence and none_detected risk",
      });
    if (
      evaluation.outcome === "potential_concern" &&
      (!evaluation.risk || evaluation.risk === "none_detected" || !evaluation.evidenceIds.length)
    )
      ctx.addIssue({
        code: "custom",
        message: "Potential concern requires evidence and a risk level",
      });
    if (evaluation.risk === "critical_review_required" && !evaluation.requiresHumanReview)
      ctx.addIssue({ code: "custom", message: "Critical risk requires human review" });
  });
export const applicabilityDecisionSchema = z.object({
  ruleId: id,
  ruleVersion: version,
  status: z.enum(["applicable", "not_applicable", "unknown"]),
  reason: z.enum([
    "global",
    "operator",
    "target_market",
    "worldwide",
    "outside_scope",
    "unsupported_scope",
    "inactive",
    "outside_validity",
  ]),
  rationale: text,
});
export const evaluationSummarySchema = z.object({
  counts: z.object({
    no_concern_observed: z.number().int().nonnegative(),
    potential_concern: z.number().int().nonnegative(),
    inconclusive: z.number().int().nonnegative(),
    not_applicable: z.number().int().nonnegative(),
    manual_review_required: z.number().int().nonnegative(),
    technical_error: z.number().int().nonnegative(),
  }),
  maxTechnicalRisk: riskLevelSchema.nullable(),
  hasUndetermined: z.boolean(),
  requiresHumanReview: z.boolean(),
});
export const evaluationRunSchema = z.object({
  catalogVersion: version,
  engineVersion: version,
  jurisdictionRegistryVersion: version,
  evaluatedAt: timestamp,
  applicability: z.array(applicabilityDecisionSchema),
  consideredRules: z.array(id),
  appliedRules: z.array(id),
  notApplicableRules: z.array(id),
  undeterminedRules: z.array(id),
  evidenceIds: z.array(id),
  coverageWarnings: z.array(text),
  summary: evaluationSummarySchema,
});

/** Shared aggregation keeps persisted summaries and runtime results consistent. */
export function summarizeEvaluations(
  evaluations: readonly RuleEvaluation[],
  coverageWarnings: readonly string[],
) {
  const counts = {
    no_concern_observed: 0,
    potential_concern: 0,
    inconclusive: 0,
    not_applicable: 0,
    manual_review_required: 0,
    technical_error: 0,
  };
  let maxTechnicalRisk: RiskLevel | null = null;
  for (const evaluation of evaluations) {
    counts[evaluation.outcome]++;
    if (
      evaluation.risk !== null &&
      (maxTechnicalRisk === null ||
        riskLevelSchema.options.indexOf(evaluation.risk) >
          riskLevelSchema.options.indexOf(maxTechnicalRisk))
    )
      maxTechnicalRisk = evaluation.risk;
  }
  return {
    counts,
    maxTechnicalRisk,
    hasUndetermined:
      counts.inconclusive + counts.manual_review_required + counts.technical_error > 0,
    requiresHumanReview:
      coverageWarnings.length > 0 ||
      evaluations.some((evaluation) => evaluation.requiresHumanReview),
  };
}
export const findingSchema = z.object({
  id,
  evaluationId: id,
  title: text,
  interpretation: text,
  suggestedCorrections: z.array(text),
  humanReviewQuestions: z.array(text),
});
export const scanReportSchema = z
  .object({
    schemaVersion: z.enum(["1.0.0", "1.1.0"]),
    evaluationRun: evaluationRunSchema.optional(),
    job: scanJobSchema,
    generatedAt: timestamp,
    evidence: z.array(observedEvidenceSchema),
    rules: z.array(complianceRuleSchema),
    evaluations: z.array(ruleEvaluationSchema),
    findings: z.array(findingSchema),
    limitations: z.array(text).min(1),
    disclaimer: z.literal(
      "Audit informativo: non costituisce consulenza legale né certificazione di conformità.",
    ),
  })
  .superRefine((report, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if (report.schemaVersion === "1.1.0" && !report.evaluationRun)
      issue("Version 1.1.0 requires evaluation metadata");
    if (!["completed", "partial"].includes(report.job.status))
      issue("Report requires a completed or partial job");
    if (report.job.finishedAt && Date.parse(report.generatedAt) < Date.parse(report.job.finishedAt))
      issue("Report cannot predate scan completion");
    const evidenceIds = new Set(report.evidence.map((item) => item.id));
    const evaluationIds = new Set(report.evaluations.map((item) => item.id));
    const ruleKeys = new Set(report.rules.map((rule) => `${rule.id}@${rule.version}`));
    if (
      evidenceIds.size !== report.evidence.length ||
      evaluationIds.size !== report.evaluations.length ||
      ruleKeys.size !== report.rules.length ||
      new Set(report.findings.map((f) => f.id)).size !== report.findings.length
    )
      issue("Duplicate identifiers");
    for (const evidence of report.evidence) {
      if (evidence.scanJobId !== report.job.id) issue("Evidence belongs to a different scan");
      if (
        report.job.startedAt &&
        Date.parse(evidence.observedAt) < Date.parse(report.job.startedAt)
      )
        issue("Evidence predates scan");
      if (
        report.job.finishedAt &&
        Date.parse(evidence.observedAt) > Date.parse(report.job.finishedAt)
      )
        issue("Evidence postdates scan");
    }
    for (const evaluation of report.evaluations) {
      const rule = report.rules.find(
        (r) => r.id === evaluation.ruleId && r.version === evaluation.ruleVersion,
      );
      if (
        !rule ||
        rule.jurisdiction.code !== evaluation.jurisdiction.code ||
        rule.jurisdiction.kind !== evaluation.jurisdiction.kind
      )
        issue("Unknown rule version or mismatched jurisdiction");
      if (
        evaluation.scanJobId !== report.job.id ||
        evaluation.evidenceIds.some((key) => !evidenceIds.has(key))
      )
        issue("Invalid evaluation evidence/scan reference");
      if (Date.parse(evaluation.evaluatedAt) > Date.parse(report.generatedAt))
        issue("Evaluation postdates report");
    }
    if (report.findings.some((finding) => !evaluationIds.has(finding.evaluationId)))
      issue("Unknown finding evaluation");
    const run = report.evaluationRun;
    if (run) {
      const keys = report.evaluations
        .map((evaluation) => `${evaluation.ruleId}@${evaluation.ruleVersion}`)
        .sort();
      const same = (left: readonly string[], right: readonly string[]) =>
        JSON.stringify([...left].sort()) === JSON.stringify([...right].sort());
      const decisions = run.applicability.map(
        (decision) => `${decision.ruleId}@${decision.ruleVersion}`,
      );
      if (!same(keys, run.consideredRules) || !same(keys, [...ruleKeys]) || !same(keys, decisions))
        issue("Incomplete catalog evaluation trace");
      for (const decision of run.applicability) {
        const evaluation = report.evaluations.find(
          (item) => item.ruleId === decision.ruleId && item.ruleVersion === decision.ruleVersion,
        );
        if (
          (decision.status === "not_applicable" && evaluation?.outcome !== "not_applicable") ||
          (decision.status === "unknown" && evaluation?.outcome !== "manual_review_required")
        )
          issue("Evaluation contradicts applicability");
      }
      if (
        !same(
          run.appliedRules,
          run.applicability
            .filter((decision) => decision.status === "applicable")
            .map((decision) => `${decision.ruleId}@${decision.ruleVersion}`),
        )
      )
        issue("Invalid applied rules");
      if (
        !same(
          run.notApplicableRules,
          report.evaluations
            .filter((evaluation) => evaluation.outcome === "not_applicable")
            .map((evaluation) => `${evaluation.ruleId}@${evaluation.ruleVersion}`),
        )
      )
        issue("Invalid excluded rules");
      if (
        !same(
          run.undeterminedRules,
          report.evaluations
            .filter((evaluation) =>
              ["inconclusive", "manual_review_required", "technical_error"].includes(
                evaluation.outcome,
              ),
            )
            .map((evaluation) => `${evaluation.ruleId}@${evaluation.ruleVersion}`),
        )
      )
        issue("Invalid undetermined rules");
      if (
        !same(run.evidenceIds, [
          ...new Set(report.evaluations.flatMap((evaluation) => evaluation.evidenceIds)),
        ])
      )
        issue("Invalid evidence trace");
      if (
        JSON.stringify(run.summary) !==
        JSON.stringify(summarizeEvaluations(report.evaluations, run.coverageWarnings))
      )
        issue("Invalid evaluation summary");
      if (
        run.evaluatedAt !== report.generatedAt ||
        report.evaluations.some((evaluation) => evaluation.evaluatedAt !== run.evaluatedAt)
      )
        issue("Mismatched evaluation timestamps");
    }
  });

export type ScanRequest = z.infer<typeof scanRequestSchema>;
export type ScanJob = z.infer<typeof scanJobSchema>;
export type ScanStatus = z.infer<typeof scanStatusSchema>;
export type ObservedEvidence = z.infer<typeof observedEvidenceSchema>;
export type ComplianceRule = z.infer<typeof complianceRuleSchema>;
export type RuleEvaluation = z.infer<typeof ruleEvaluationSchema>;
export type Jurisdiction = z.infer<typeof jurisdictionSchema>;
export type TargetMarket = z.infer<typeof targetMarketSchema>;
export type Finding = z.infer<typeof findingSchema>;
export type RiskLevel = z.infer<typeof riskLevelSchema>;
export type ConfidenceLevel = z.infer<typeof confidenceLevelSchema>;
export type ScanReport = z.infer<typeof scanReportSchema>;
export type CatalogRule = z.infer<typeof catalogRuleSchema>;
export type RuleScope = z.infer<typeof ruleScopeSchema>;
export type ApplicabilityDecision = z.infer<typeof applicabilityDecisionSchema>;
export type EvaluationRun = z.infer<typeof evaluationRunSchema>;
