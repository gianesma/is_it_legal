import {
  AUDIT_DISCLAIMER,
  scanJobSchema,
  scanReportSchema,
  scanRequestSchema,
} from "@site-compliance/shared";
import type {
  ComplianceRule,
  Finding,
  ObservedEvidence,
  RuleEvaluation,
  ScanJob,
  ScanReport,
} from "@site-compliance/shared";
import { evaluateCatalog } from "@site-compliance/rules";
import { evaluateDocumentCatalog } from "@site-compliance/rules/documents";
import { buildSiteEvidenceIndex } from "./html/evidence-index.js";
export { evaluateRule } from "@site-compliance/rules";
export * from "./security.js";

/** Dependency-injected identifiers and timestamps keep orchestration deterministic. */
export function createScanJob(input: unknown, id: string, createdAt: string): ScanJob {
  return scanJobSchema.parse({
    id,
    request: scanRequestSchema.parse(input),
    status: "queued",
    createdAt,
  });
}

export interface EvidenceCollector {
  /** Network implementations must use the Node-only secure transport and enforce security.md. */
  collect(
    job: ScanJob,
    signal: AbortSignal,
  ): Promise<{
    evidence: ObservedEvidence[];
    coverage: "complete" | "partial";
    limitations: string[];
  }>;
}

/** Assemble supplied evidence; this does not fetch, collect, or certify anything. */
export function assembleScanReport(input: {
  job: ScanJob;
  generatedAt: string;
  evidence: ObservedEvidence[];
  rules: ComplianceRule[];
  evaluations: RuleEvaluation[];
  findings: Finding[];
  limitations: string[];
}): ScanReport {
  return scanReportSchema.parse({ ...input, schemaVersion: "1.0.0", disclaimer: AUDIT_DISCLAIMER });
}

/** Pure integration after collection: never starts network activity. */
export function evaluateScanEvidence(input: {
  job: ScanJob;
  evidence: readonly ObservedEvidence[];
  evaluatedAt: string;
  limitations?: readonly string[];
  /** Explicit replay of the historical technical catalog remains available. */
  catalogVersion?: "1.0.0" | "1.1.0";
}): ScanReport {
  const legacy = input.catalogVersion === "1.0.0";
  const result = legacy
    ? evaluateCatalog(input)
    : evaluateDocumentCatalog(input, buildSiteEvidenceIndex(input.evidence));
  return scanReportSchema.parse({
    schemaVersion: "1.1.0",
    job: input.job,
    generatedAt: input.evaluatedAt,
    ...result,
    limitations: [
      ...new Set([
        ...(legacy
          ? [
              "Transport-only technical baseline: legal obligations and site-wide compliance are not determined.",
              "No HTML, cookie, banner, policy or form assessment has been performed.",
            ]
          : [
              "Transport and static documentary baselines only: legal obligations, document adequacy and site-wide compliance are not determined.",
              "No cookie, banner, consent or legal-content assessment. Same-page privacy references do not prove functional association to a form.",
            ]),
        ...result.evaluationRun.coverageWarnings,
        ...(input.limitations ?? []),
      ]),
    ].sort(),
    disclaimer: AUDIT_DISCLAIMER,
  });
}
