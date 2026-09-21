import { evaluateScanEvidence } from "@site-compliance/scanner-core";
import { evaluateConsentScanEvidence } from "@site-compliance/scanner-core/consent";
import { evaluateBusinessScanEvidence } from "@site-compliance/scanner-core/business";
import { evaluateContactFormScanEvidence } from "@site-compliance/scanner-core/contact-form";
import { ScanExecutionError } from "@site-compliance/scanner-core/application";
import type { ManagedScanJob, ObservedEvidence, ScanJob } from "@site-compliance/shared";

/** Historical catalogs stay on the pinned entry; lookup only, no runtime fallback logic. */
const historicalCatalog: ReadonlyMap<string, "1.0.0" | "1.1.0"> = new Map([
  ["1.0.0", "1.0.0"],
  ["1.1.0", "1.1.0"],
]);

/**
 * Version dispatch for collected evidence. 1.0.0 and 1.1.0 stay on the pinned historical
 * entry (byte-locked by the publications); 1.2.0 uses the additive consent entry, 1.3.0 the
 * additive business entry and 1.4.0 the additive contact-form entry. An unknown version fails
 * loudly as a sanitized public error: there is never a fallback to another catalog, because the
 * persisted job version is the contract of the report.
 */
export function evaluateCollectedEvidence(input: {
  job: ScanJob;
  evidence: readonly ObservedEvidence[];
  evaluatedAt: string;
  limitations: readonly string[];
  catalogVersion: ManagedScanJob["catalogVersion"] | (string & {});
}) {
  if (input.catalogVersion === "1.4.0") return evaluateContactFormScanEvidence(input);
  if (input.catalogVersion === "1.3.0") return evaluateBusinessScanEvidence(input);
  if (input.catalogVersion === "1.2.0") return evaluateConsentScanEvidence(input);
  const replay = historicalCatalog.get(input.catalogVersion);
  if (replay !== undefined) return evaluateScanEvidence({ ...input, catalogVersion: replay });
  throw new ScanExecutionError("unsupported_catalog");
}
