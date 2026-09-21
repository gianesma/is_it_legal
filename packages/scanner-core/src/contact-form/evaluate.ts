import { AUDIT_DISCLAIMER, scanReportSchema } from "@site-compliance/shared";
import type { ObservedEvidence, ScanJob, ScanReport } from "@site-compliance/shared";
import { evaluateContactFormCatalog } from "@site-compliance/rules/contact-form";
import { buildSiteEvidenceIndex } from "../html/evidence-index.js";
import { buildBusinessEvidenceIndex } from "../business/index.js";
import { buildContactFormEvidenceIndex } from "./index.js";

/**
 * Pure integration after collection, catalog 1.4.0: never starts network activity. The pinned
 * `evaluateScanEvidence` keeps serving explicit 1.0.0/1.1.0 replay; the additive consent and
 * business entries keep 1.2.0 and 1.3.0; this entry extends the same report schema (1.1.0) with
 * the contact-form baselines and never touches the locked files.
 */
export function evaluateContactFormScanEvidence(input: {
  job: ScanJob;
  evidence: readonly ObservedEvidence[];
  evaluatedAt: string;
  limitations?: readonly string[];
}): ScanReport {
  const result = evaluateContactFormCatalog(
    input,
    buildSiteEvidenceIndex(input.evidence),
    buildBusinessEvidenceIndex(input.evidence),
    buildContactFormEvidenceIndex(input.evidence),
  );
  return scanReportSchema.parse({
    schemaVersion: "1.1.0",
    job: input.job,
    generatedAt: input.evaluatedAt,
    ...result,
    limitations: [
      ...new Set([
        "Transport, documentary, static consent, static business and static contact-form baselines only: legal obligations, consent validity, legal basis, document adequacy, security and site-wide compliance are not determined.",
        "Contact-form records are static markup observations: no form is submitted and no JavaScript is executed, a checkbox or link observed is never a valid consent, POST or same-origin never proves security, CAPTCHA never proves compliance, an observed classification is an apparent purpose and never a verdict, and an incomplete collection never proves the absence of a form or of a marketing choice.",
        ...result.evaluationRun.coverageWarnings,
        ...(input.limitations ?? []),
      ]),
    ].sort(),
    disclaimer: AUDIT_DISCLAIMER,
  });
}
