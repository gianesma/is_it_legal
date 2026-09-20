import { AUDIT_DISCLAIMER, scanReportSchema } from "@site-compliance/shared";
import type { ObservedEvidence, ScanJob, ScanReport } from "@site-compliance/shared";
import { evaluateConsentCatalog } from "@site-compliance/rules/consent";
import { buildSiteEvidenceIndex } from "../html/evidence-index.js";

/**
 * Pure integration after collection, catalog 1.2.0: never starts network activity. The pinned
 * `evaluateScanEvidence` keeps serving explicit 1.0.0/1.1.0 replay; this additive entry extends
 * the same report schema (1.1.0) with the consent baselines and never touches the locked files.
 */
export function evaluateConsentScanEvidence(input: {
  job: ScanJob;
  evidence: readonly ObservedEvidence[];
  evaluatedAt: string;
  limitations?: readonly string[];
}): ScanReport {
  const result = evaluateConsentCatalog(input, buildSiteEvidenceIndex(input.evidence));
  return scanReportSchema.parse({
    schemaVersion: "1.1.0",
    job: input.job,
    generatedAt: input.evaluatedAt,
    ...result,
    limitations: [
      ...new Set([
        "Transport, documentary and static consent baselines only: cookie purposes, storage, consent validity, legal obligations and site-wide compliance are not determined.",
        "Consent signals are static markup observations: an observed banner or accept/reject pair never proves valid consent and a static absence proves nothing about real cookies, because JavaScript, CSS, network traffic and Set-Cookie are not observed.",
        ...result.evaluationRun.coverageWarnings,
        ...(input.limitations ?? []),
      ]),
    ].sort(),
    disclaimer: AUDIT_DISCLAIMER,
  });
}
