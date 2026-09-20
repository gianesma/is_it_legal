import { describe, expect, it } from "vitest";
import {
  complianceRuleSchema,
  observedEvidenceSchema,
  ruleEvaluationSchema,
  scanReportSchema,
  summarizeEvaluations,
  publicScanError,
} from "@site-compliance/shared";
import { scanResourceV1Schema } from "@site-compliance/shared/scan-api-v1";
import {
  CONFIDENCE_LABELS,
  OUTCOME_LABELS,
  RISK_LABELS,
  SCAN_PHASE_LABELS,
  SCAN_STATUS_LABELS,
  isTerminalScan,
  summarizeScanResource,
} from "./summary";

const time = "2026-09-20T09:00:00.000Z";

const rule = complianceRuleSchema.parse({
  id: "document.eu.privacy-discovery",
  version: "1.1.0",
  title: "Reperibilità dell'informativa privacy",
  jurisdiction: { code: "EU", kind: "supranational", name: "Unione europea" },
  normativeSources: [
    {
      title: "GDPR",
      url: "https://gdpr-info.eu/",
      reference: "Art. 12",
      retrievedAt: time,
    },
  ],
  validFrom: "2026-09-01",
  checkMode: "hybrid",
  requiredEvidenceKinds: ["policy"],
  applicabilityNotes: "Siti con destinatari nell'Unione europea.",
  limitations: "Solo reperibilità del riferimento, non adeguatezza dei contenuti.",
  suggestedCorrection: "Aggiungere un riferimento informativo nella pagina.",
});

const evaluation = ruleEvaluationSchema.parse({
  id: "eval-1",
  scanJobId: "scan-1",
  ruleId: rule.id,
  ruleVersion: "1.1.0",
  jurisdiction: rule.jurisdiction,
  evaluatedAt: time,
  method: "automatic",
  outcome: "potential_concern",
  evidenceIds: ["ev-1"],
  risk: "low",
  confidence: "medium",
  rationale: "Nessun riferimento informativo individuato nella pagina.",
  requiresHumanReview: false,
});

const evidence = observedEvidenceSchema.parse({
  id: "ev-1",
  scanJobId: "scan-1",
  kind: "policy",
  sourceUrl: "https://example.com/",
  observedAt: time,
  observation: "Nessun riferimento informativo individuato nella pagina.",
  data: {},
  collectionMethod: "automatic",
  collector: { id: "html-static", version: "1.0.0" },
});

const finding = {
  id: "finding-1",
  evaluationId: "eval-1",
  title: "Riferimento informativo non individuato",
  interpretation: "La pagina osservata non espone un collegamento informativo evidente.",
  suggestedCorrections: ["Valutare l'inserimento di un collegamento informativo."],
  humanReviewQuestions: ["Il sito ha una sezione informativa raggiungibile?"],
};

const report = scanReportSchema.parse({
  schemaVersion: "1.1.0",
  job: {
    id: "scan-1",
    request: {
      url: "https://example.com/",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "GB" }],
    },
    status: "completed",
    createdAt: time,
    startedAt: time,
    finishedAt: time,
  },
  generatedAt: time,
  evidence: [evidence],
  rules: [rule],
  evaluations: [evaluation],
  findings: [finding],
  limitations: ["Raccolta limitata al trasporto."],
  disclaimer:
    "Audit informativo: non costituisce consulenza legale né certificazione di conformità.",
  evaluationRun: {
    catalogVersion: "1.1.0",
    engineVersion: "1.0.0",
    jurisdictionRegistryVersion: "1.0.0",
    evaluatedAt: time,
    applicability: [
      {
        ruleId: rule.id,
        ruleVersion: rule.version,
        status: "applicable",
        reason: "operator",
        rationale: "Sede legale nell'Unione europea.",
      },
    ],
    consideredRules: [`${rule.id}@${rule.version}`],
    appliedRules: [`${rule.id}@${rule.version}`],
    notApplicableRules: [],
    undeterminedRules: [],
    evidenceIds: ["ev-1"],
    coverageWarnings: [],
    summary: summarizeEvaluations([evaluation], []),
  },
});

const completedResource = scanResourceV1Schema.parse({
  apiVersion: "v1",
  id: "scan-1",
  url: "https://example.com/",
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "GB" }],
  catalogVersion: "1.1.0",
  status: "completed",
  phase: "completed",
  attempt: 1,
  createdAt: time,
  updatedAt: time,
  report,
});

const failedResource = scanResourceV1Schema.parse({
  apiVersion: "v1",
  id: "scan-2",
  url: "https://example.com/",
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "GB" }],
  catalogVersion: "1.1.0",
  status: "failed",
  phase: "validating_target",
  attempt: 1,
  createdAt: time,
  updatedAt: time,
  error: publicScanError("timeout", "validating_target"),
});

const queuedResource = scanResourceV1Schema.parse({
  apiVersion: "v1",
  id: "scan-3",
  url: "https://example.com/",
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "GB" }],
  catalogVersion: "1.1.0",
  status: "queued",
  phase: "waiting",
  attempt: 0,
  createdAt: time,
  updatedAt: time,
});

describe("labels", () => {
  it("cover every status, phase, outcome, risk and confidence without legal verdicts", () => {
    for (const labels of [
      SCAN_STATUS_LABELS,
      SCAN_PHASE_LABELS,
      OUTCOME_LABELS,
      RISK_LABELS,
      CONFIDENCE_LABELS,
    ]) {
      expect(JSON.stringify(labels)).not.toMatch(/\b(legale|illegale|certifica)\b/i);
    }
  });
});

describe("summarizeScanResource", () => {
  it("projects a completed resource into a prudent summary", () => {
    const view = summarizeScanResource(completedResource);
    expect(view).not.toBeNull();
    expect(view?.counts.potential_concern).toBe(1);
    expect(view?.counts.no_concern_observed).toBe(0);
    expect(view?.maxRisk).toBe(RISK_LABELS.low);
    expect(view?.hasUndetermined).toBe(false);
    expect(view?.requiresHumanReview).toBe(false);
    expect(view?.limitations).toEqual(["Raccolta limitata al trasporto."]);
    expect(view?.rules).toHaveLength(1);
    expect(view?.rules[0]).toEqual({
      title: rule.title,
      jurisdiction: "Unione europea",
      outcome: OUTCOME_LABELS.potential_concern,
      risk: RISK_LABELS.low,
      confidence: CONFIDENCE_LABELS.medium,
      requiresHumanReview: false,
      suggestions: [finding.suggestedCorrections[0], rule.suggestedCorrection],
    });
    expect(view?.findings).toHaveLength(1);
    expect(view?.findings[0]?.suggestions).toEqual(finding.suggestedCorrections);
    expect(JSON.stringify(view)).not.toMatch(/\b(legale|illegale)\b/i);
  });

  it("returns null for failed and queued resources", () => {
    expect(summarizeScanResource(failedResource)).toBeNull();
    expect(summarizeScanResource(queuedResource)).toBeNull();
  });

  it("recognizes terminal states only for completed, partial and failed", () => {
    expect(isTerminalScan(completedResource)).toBe(true);
    expect(isTerminalScan(failedResource)).toBe(true);
    expect(isTerminalScan(queuedResource)).toBe(false);
  });
});
