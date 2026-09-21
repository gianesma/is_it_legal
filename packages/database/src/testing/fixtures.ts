import {
  managedScanJobSchema,
  scanSubmissionSchema,
  scanReportSchema,
  summarizeEvaluations,
  AUDIT_DISCLAIMER,
} from "@site-compliance/shared";
import type { ManagedScanJob } from "@site-compliance/shared";
export const time = "2026-09-19T10:00:00.000Z";
export function job(
  id = "one",
  key?: string,
  clientScopeHash?: string,
  url = "https://example.com/",
) {
  return managedScanJobSchema.parse({
    id,
    ...scanSubmissionSchema.parse({
      url,
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "FR" }],
      idempotencyKey: key,
      clientScopeHash,
    }),
    status: "queued",
    phase: "waiting",
    createdAt: time,
    updatedAt: time,
    attempt: 0,
  });
}
export function report(input: ManagedScanJob, status: "completed" | "partial" = "partial") {
  return scanReportSchema.parse({
    schemaVersion: "1.1.0",
    job: { ...input, status, finishedAt: time },
    generatedAt: time,
    evidence: [],
    rules: [],
    evaluations: [],
    findings: [],
    limitations: ["Synthetic repository fixture, no collection"],
    disclaimer: AUDIT_DISCLAIMER,
    evaluationRun: {
      catalogVersion: input.catalogVersion,
      engineVersion: "1.0.0",
      jurisdictionRegistryVersion: "1.0.0",
      evaluatedAt: time,
      applicability: [],
      consideredRules: [],
      appliedRules: [],
      notApplicableRules: [],
      undeterminedRules: [],
      evidenceIds: [],
      coverageWarnings: [],
      summary: summarizeEvaluations([], []),
    },
  });
}
