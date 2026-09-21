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
  it("never presents a static consent absence as an all-clear", () => {
    const consentRule = complianceRuleSchema.parse({
      id: "consent.eu.consent-interface-review",
      version: "1.0.0",
      title: "Revisione manuale dell'interfaccia di consenso statica",
      jurisdiction: { code: "EU", kind: "supranational", name: "Unione europea" },
      normativeSources: [
        {
          kind: "regulation",
          title: "Regolamento (UE) 2016/679",
          url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
          reference: "Articoli 4(11) e 7.",
          retrievedAt: time,
          reviewedOn: "2026-09-20",
        },
      ],
      validFrom: "2026-09-20",
      checkMode: "automatic",
      requiredEvidenceKinds: ["other"],
      applicabilityNotes: "Solo ambiti UE27/GB.",
      limitations: "Solo markup statico.",
      suggestedCorrection: "Verificare manualmente l'interfaccia di consenso reale.",
    });
    const consentEvaluation = ruleEvaluationSchema.parse({
      id: "eval-consent",
      scanJobId: "scan-1",
      ruleId: consentRule.id,
      ruleVersion: "1.0.0",
      jurisdiction: consentRule.jurisdiction,
      evaluatedAt: time,
      method: "automatic",
      outcome: "no_concern_observed",
      evidenceIds: ["ev-1"],
      risk: "none_detected",
      confidence: "medium",
      rationale: "Nessun banner o indicatore CMP statico osservato.",
      requiresHumanReview: true,
    });
    const applicability = [
      {
        ruleId: rule.id,
        ruleVersion: rule.version,
        status: "applicable" as const,
        reason: "operator" as const,
        rationale: "Sede legale nell'Unione europea.",
      },
      {
        ruleId: consentRule.id,
        ruleVersion: "1.0.0",
        status: "applicable" as const,
        reason: "operator" as const,
        rationale: "Sede legale nell'Unione europea.",
      },
    ];
    const consentReport = scanReportSchema.parse({
      ...report,
      rules: [rule, consentRule],
      evaluations: [evaluation, consentEvaluation],
      evaluationRun: {
        catalogVersion: "1.2.0",
        engineVersion: "1.0.0",
        jurisdictionRegistryVersion: "1.0.0",
        evaluatedAt: time,
        applicability,
        consideredRules: [`${rule.id}@${rule.version}`, `${consentRule.id}@${consentRule.version}`],
        appliedRules: [`${rule.id}@${rule.version}`, `${consentRule.id}@${consentRule.version}`],
        notApplicableRules: [],
        undeterminedRules: [],
        evidenceIds: ["ev-1"],
        coverageWarnings: [],
        summary: summarizeEvaluations([evaluation, consentEvaluation], []),
      },
    });
    const consentResource = scanResourceV1Schema.parse({
      apiVersion: "v1",
      id: "scan-1",
      url: "https://example.com/",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "GB" }],
      catalogVersion: "1.2.0",
      status: "completed",
      phase: "completed",
      attempt: 1,
      createdAt: time,
      updatedAt: time,
      report: consentReport,
    });
    const view = summarizeScanResource(consentResource);
    const row = view?.rules.find((item) => item.title.includes("consenso"));
    expect(row).toBeDefined();
    expect(row?.outcome).toBe("Nessun banner/CMP osservato staticamente");
    expect(row?.outcome).not.toBe(OUTCOME_LABELS.no_concern_observed);
    expect(row?.suggestions.join(" ")).toContain("verifica dinamica");
    expect(row?.suggestions.join(" ")).toContain("non prova l'assenza di cookie non essenziali");
    expect(row?.requiresHumanReview).toBe(true);
    // The catalog outcome itself is untouched: only the presentation is prudent.
    expect(view?.counts.no_concern_observed).toBe(1);
    // A consent rule with a real manual-review outcome keeps its standard label.
    const manual = summarizeScanResource(completedResource);
    expect(manual?.rules[0]?.outcome).toBe(OUTCOME_LABELS.potential_concern);
  });
  it("never presents the business baseline as a legal verification", () => {
    const businessRule = complianceRuleSchema.parse({
      id: "business.eu.corporate-info-findability",
      version: "1.0.0",
      title: "Reperibilità tecnica di una pagina con informazioni aziendali",
      jurisdiction: { code: "EU", kind: "supranational", name: "Unione europea" },
      normativeSources: [
        {
          kind: "regulation",
          title: "Direttiva 2000/31/CE (commercio elettronico)",
          url: "https://eur-lex.europa.eu/eli/dir/2000/31/oj",
          reference: "Articolo 5(1).",
          retrievedAt: time,
          reviewedOn: "2026-09-21",
        },
      ],
      validFrom: "2026-09-21",
      checkMode: "automatic",
      requiredEvidenceKinds: ["company_details"],
      applicabilityNotes: "La sede UE/GB può rendere pertinente la baseline.",
      limitations: "Lookup e autenticità dei registri restano fuori ambito.",
      suggestedCorrection: "Verificare manualmente completezza, autenticità e titolarità.",
    });
    const businessEvaluation = ruleEvaluationSchema.parse({
      id: "eval-business",
      scanJobId: "scan-1",
      ruleId: businessRule.id,
      ruleVersion: "1.0.0",
      jurisdiction: businessRule.jurisdiction,
      evaluatedAt: time,
      method: "automatic",
      outcome: "no_concern_observed",
      evidenceIds: ["ev-1"],
      risk: "none_detected",
      confidence: "medium",
      rationale: "Pagina interna analizzata con più categorie coerenti.",
      requiresHumanReview: true,
    });
    const businessReport = scanReportSchema.parse({
      ...report,
      rules: [rule, businessRule],
      evaluations: [evaluation, businessEvaluation],
      evaluationRun: {
        catalogVersion: "1.3.0",
        engineVersion: "1.0.0",
        jurisdictionRegistryVersion: "1.0.0",
        evaluatedAt: time,
        applicability: [
          {
            ruleId: rule.id,
            ruleVersion: rule.version,
            status: "applicable" as const,
            reason: "operator" as const,
            rationale: "Sede legale nell'Unione europea.",
          },
          {
            ruleId: businessRule.id,
            ruleVersion: "1.0.0",
            status: "applicable" as const,
            reason: "operator" as const,
            rationale: "Sede legale nell'Unione europea.",
          },
        ],
        consideredRules: [
          `${rule.id}@${rule.version}`,
          `${businessRule.id}@${businessRule.version}`,
        ],
        appliedRules: [`${rule.id}@${rule.version}`, `${businessRule.id}@${businessRule.version}`],
        notApplicableRules: [],
        undeterminedRules: [],
        evidenceIds: ["ev-1"],
        coverageWarnings: [],
        summary: summarizeEvaluations([evaluation, businessEvaluation], []),
      },
    });
    const businessResource = scanResourceV1Schema.parse({
      apiVersion: "v1",
      id: "scan-1",
      url: "https://example.com/",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "GB" }],
      catalogVersion: "1.3.0",
      status: "completed",
      phase: "completed",
      attempt: 1,
      createdAt: time,
      updatedAt: time,
      report: businessReport,
    });
    const view = summarizeScanResource(businessResource);
    const row = view?.rules.find((item) => item.title.includes("aziendali"));
    expect(row).toBeDefined();
    expect(row?.outcome).toBe("Nessun rilievo osservato staticamente");
    expect(row?.outcome).not.toBe(OUTCOME_LABELS.no_concern_observed);
    expect(row?.suggestions.join(" ")).toContain("revisione legale");
    expect(row?.suggestions.join(" ")).toContain("nessun registro è consultato");
    expect(row?.requiresHumanReview).toBe(true);
    expect(view?.counts.no_concern_observed).toBe(1);
  });
  it("never presents a contact-form finding based on checkbox, link or POST as an all-clear", () => {
    const contactRule = complianceRuleSchema.parse({
      id: "contact-form.eu.privacy-findability",
      version: "1.0.0",
      title: "Reperibilità dell'informativa privacy presso un modulo contact/support",
      jurisdiction: { code: "EU", kind: "supranational", name: "Unione europea (UE27)" },
      normativeSources: [
        {
          kind: "regulation",
          title: "Regolamento (UE) 2016/679",
          url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
          reference: "Articoli 12 e 13.",
          retrievedAt: time,
          reviewedOn: "2026-09-21",
        },
      ],
      validFrom: "2026-09-21",
      checkMode: "automatic",
      requiredEvidenceKinds: ["form"],
      applicabilityNotes: "La sede UE/GB può rendere pertinente la baseline.",
      limitations: "Solo markup statico raccolto.",
      suggestedCorrection: "Verificare manualmente la reperibilità dell'informativa.",
    });
    const contactEvaluation = ruleEvaluationSchema.parse({
      id: "eval-contact",
      scanJobId: "scan-1",
      ruleId: contactRule.id,
      ruleVersion: "1.0.0",
      jurisdiction: contactRule.jurisdiction,
      evaluatedAt: time,
      method: "automatic",
      outcome: "no_concern_observed",
      evidenceIds: ["ev-1"],
      risk: "none_detected",
      confidence: "medium",
      rationale: "Riferimento privacy osservato dentro il modulo.",
      requiresHumanReview: true,
    });
    const contactReport = scanReportSchema.parse({
      ...report,
      rules: [rule, contactRule],
      evaluations: [evaluation, contactEvaluation],
      evaluationRun: {
        catalogVersion: "1.4.0",
        engineVersion: "1.0.0",
        jurisdictionRegistryVersion: "1.0.0",
        evaluatedAt: time,
        applicability: [
          {
            ruleId: rule.id,
            ruleVersion: rule.version,
            status: "applicable" as const,
            reason: "operator" as const,
            rationale: "Sede legale nell'Unione europea.",
          },
          {
            ruleId: contactRule.id,
            ruleVersion: "1.0.0",
            status: "applicable" as const,
            reason: "operator" as const,
            rationale: "Sede legale nell'Unione europea.",
          },
        ],
        consideredRules: [`${rule.id}@${rule.version}`, `${contactRule.id}@${contactRule.version}`],
        appliedRules: [`${rule.id}@${rule.version}`, `${contactRule.id}@${contactRule.version}`],
        notApplicableRules: [],
        undeterminedRules: [],
        evidenceIds: ["ev-1"],
        coverageWarnings: [],
        summary: summarizeEvaluations([evaluation, contactEvaluation], []),
      },
    });
    const contactResource = scanResourceV1Schema.parse({
      apiVersion: "v1",
      id: "scan-1",
      url: "https://example.com/",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "GB" }],
      catalogVersion: "1.4.0",
      status: "completed",
      phase: "completed",
      attempt: 1,
      createdAt: time,
      updatedAt: time,
      report: contactReport,
    });
    const view = summarizeScanResource(contactResource);
    const row = view?.rules.find((item) => item.title.includes("modulo contact/support"));
    expect(row).toBeDefined();
    expect(row?.outcome).toBe("Nessun rilievo osservato staticamente");
    expect(row?.outcome).not.toBe(OUTCOME_LABELS.no_concern_observed);
    expect(row?.suggestions.join(" ")).toContain("nessun invio è stato eseguito");
    expect(row?.suggestions.join(" ")).toContain("non provano consenso valido");
    expect(row?.requiresHumanReview).toBe(true);
    // The catalog outcome itself is untouched: only the presentation is prudent.
    expect(view?.counts.no_concern_observed).toBe(1);
  });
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
