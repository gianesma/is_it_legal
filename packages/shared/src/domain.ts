import { z } from "zod";
import { publicHttpUrlSchema } from "./url.js";

const id = z.string().min(1).max(120);
const text = z.string().min(1).max(4000);
const timestamp = z.iso.datetime();
const version = z.string().regex(/^\d+\.\d+\.\d+$/);
// Format validation only. A reviewed ISO 3166-1 catalog will back the future selectors.
export const countryCodeSchema = z.string().regex(/^[A-Z]{2}$/);
export const jurisdictionSchema = z.object({
  code: id,
  kind: z.enum(["country", "supranational"]),
  name: z.string().min(1).max(200),
});
export const targetMarketSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("country"), countryCode: countryCodeSchema }),
  z.object({ kind: z.literal("region"), code: id }),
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
        }),
      )
      .min(1),
    validFrom: z.iso.date(),
    validUntil: z.iso.date().optional(),
    checkMode: z.enum(["automatic", "manual", "hybrid"]),
    requiredEvidenceKinds: z.array(observedEvidenceSchema.shape.kind).min(1),
    applicabilityNotes: text,
    limitations: text,
  })
  .refine((rule) => !rule.validUntil || rule.validUntil >= rule.validFrom, {
    message: "Invalid rule validity interval",
  });
export const ruleEvaluationSchema = z
  .object({
    id,
    scanJobId: id,
    ruleId: id,
    ruleVersion: version,
    jurisdiction: jurisdictionSchema,
    evaluatedAt: timestamp,
    method: z.enum(["automatic", "manual"]),
    outcome: z.enum(["no_concern_observed", "potential_concern", "inconclusive", "not_applicable"]),
    evidenceIds: z.array(id),
    risk: riskLevelSchema.nullable(),
    confidence: confidenceLevelSchema,
    rationale: text,
    requiresHumanReview: z.boolean(),
  })
  .superRefine((evaluation, ctx) => {
    if (["inconclusive", "not_applicable"].includes(evaluation.outcome) && evaluation.risk !== null)
      ctx.addIssue({ code: "custom", message: "Unevaluated risk must be null" });
    if (evaluation.outcome === "inconclusive" && !evaluation.requiresHumanReview)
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
    schemaVersion: z.literal("1.0.0"),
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
