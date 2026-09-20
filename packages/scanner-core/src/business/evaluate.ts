import { AUDIT_DISCLAIMER, scanReportSchema } from "@site-compliance/shared";
import type { ObservedEvidence, ScanJob, ScanReport } from "@site-compliance/shared";
import { evaluateBusinessCatalog } from "@site-compliance/rules/business";
import { buildSiteEvidenceIndex } from "../html/evidence-index.js";
import { buildBusinessEvidenceIndex } from "./index.js";

/**
 * Pure integration after collection, catalog 1.3.0: never starts network activity. The pinned
 * `evaluateScanEvidence` keeps serving explicit 1.0.0/1.1.0 replay; the additive consent entry
 * keeps 1.2.0; this entry extends the same report schema (1.1.0) with the business baselines
 * and never touches the locked files.
 */
export function evaluateBusinessScanEvidence(input: {
  job: ScanJob;
  evidence: readonly ObservedEvidence[];
  evaluatedAt: string;
  limitations?: readonly string[];
}): ScanReport {
  const result = evaluateBusinessCatalog(
    input,
    buildSiteEvidenceIndex(input.evidence),
    buildBusinessEvidenceIndex(input.evidence),
  );
  return scanReportSchema.parse({
    schemaVersion: "1.1.0",
    job: input.job,
    generatedAt: input.evaluatedAt,
    ...result,
    limitations: [
      ...new Set([
        "Transport, documentary, static consent and static business baselines only: legal obligations, cookie purposes, storage, consent validity, company authenticity and site-wide compliance are not determined.",
        "Consent signals are static markup observations: an observed banner or accept/reject pair never proves valid consent and a static absence proves nothing about real cookies, because JavaScript, CSS, network traffic and Set-Cookie are not observed.",
        "Business signals are presence-only static observations: no registry lookup, online validation, company identity, ownership or authenticity verification is performed, no value is retained and an incomplete collection never implies absence.",
        ...result.evaluationRun.coverageWarnings,
        ...(input.limitations ?? []),
      ]),
    ].sort(),
    disclaimer: AUDIT_DISCLAIMER,
  });
}
