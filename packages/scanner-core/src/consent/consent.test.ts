import { describe, expect, it } from "vitest";
import { scanReportSchema } from "@site-compliance/shared";
import type { ObservedEvidence, ScanReport } from "@site-compliance/shared";
import { evaluateScanEvidence } from "../index.js";
import { SecureHttpUrl } from "../transport/contracts.js";
import { parseHtmlDocument } from "../html/parser.js";
import { sha256 } from "../html/policy.js";
import { collectOfflinePages } from "../html/fixtures/offline-collection.js";
import {
  CONSENT_CORPUS_ORIGIN,
  CONSENT_CORPUS_TIME,
  consentCorpus,
} from "../html/fixtures/consent-corpus.js";
import { evaluateConsentScanEvidence } from "./index.js";

const markets = [
  { kind: "country" as const, countryCode: "IT" },
  { kind: "country" as const, countryCode: "GB" },
];
const queuedJob = (id: string) => ({
  id,
  status: "queued" as const,
  createdAt: CONSENT_CORPUS_TIME,
  request: {
    url: `${CONSENT_CORPUS_ORIGIN}/`,
    operatorCountry: "IT",
    targetMarkets: markets,
  },
});
const evaluatedJob = (id: string, status: "completed" | "partial" = "completed") => ({
  ...queuedJob(id),
  status,
  startedAt: CONSENT_CORPUS_TIME,
  finishedAt: CONSENT_CORPUS_TIME,
});

function parseEvidence(body: string, id = "scan"): ObservedEvidence[] {
  const bytes = Buffer.from(
    `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Pagina dimostrativa</title></head><body>${body}</body></html>`,
  );
  const parsed = parseHtmlDocument(
    {
      finalUrl: SecureHttpUrl.parse(`${CONSENT_CORPUS_ORIGIN}/`),
      statusCode: 200,
      contentType: "text/html",
      charset: "utf-8",
      bytesRead: bytes.length,
      bodySha256: sha256(bytes),
      body: bytes,
    },
    {
      scanJobId: id,
      pageId: "page",
      transportEvidenceId: null,
      requestedUrl: `${CONSENT_CORPUS_ORIGIN}/`,
      observedAt: CONSENT_CORPUS_TIME,
      scanOrigin: CONSENT_CORPUS_ORIGIN,
    },
  );
  return [...parsed.evidence, ...parsed.consent];
}
const consentEvaluations = (report: ScanReport) =>
  report.evaluations.filter((item) => item.ruleId.startsWith("consent."));
const byRule = (report: ScanReport, ruleId: string) =>
  report.evaluations.find((item) => item.ruleId === ruleId);

/** Prudent outcome matrix per corpus scenario; both markets always agree. */
const matrix: Record<string, { findability: string; interface: string; phrases: string[] }> = {
  "internal-policy": {
    findability: "manual_review_required",
    interface: "no_concern_observed",
    phrases: ["documento non è stato analizzato", "Nessuna violazione è dedotta"],
  },
  "external-reference": {
    findability: "manual_review_required",
    interface: "no_concern_observed",
    phrases: ["collegamento esterno"],
  },
  "complete-choices": {
    findability: "potential_concern",
    interface: "manual_review_required",
    phrases: ["sempre revisione manuale", "Nessun candidato Cookie Policy"],
  },
  "accept-only": {
    findability: "potential_concern",
    interface: "manual_review_required",
    phrases: ["nessun controllo alternativo"],
  },
  "navigation-false-positive": {
    findability: "potential_concern",
    interface: "manual_review_required",
    phrases: ["Controllo di consenso isolato", "Nessun candidato Cookie Policy"],
  },
  "ambiguous-markup": {
    findability: "potential_concern",
    interface: "manual_review_required",
    phrases: ["accettazione e alternativa"],
  },
  "static-cmp": {
    findability: "potential_concern",
    interface: "manual_review_required",
    phrases: ["senza interfaccia statica"],
  },
  "incomplete-collection": {
    findability: "inconclusive",
    interface: "inconclusive",
    phrases: ["Raccolta incompleta o troncata"],
  },
};

describe("consent catalog 1.2.0 over the eight-case offline corpus", () => {
  it.each(consentCorpus)("$id — $title", (scenario) => {
    const evidence = parseEvidence(scenario.body);
    const report = evaluateConsentScanEvidence({
      job: evaluatedJob("scan"),
      evidence,
      evaluatedAt: CONSENT_CORPUS_TIME,
    });
    expect(scanReportSchema.parse(report)).toEqual(report);
    expect(report.evaluationRun?.catalogVersion).toBe("1.2.0");
    expect(report.evaluationRun?.engineVersion).toBe("1.0.0");
    expect(report.rules).toHaveLength(12);
    const expected = matrix[scenario.id];
    if (!expected) throw new Error(`Missing outcome matrix for ${scenario.id}`);
    const ids = new Set(evidence.map((item) => item.id));
    const rationales: string[] = [];
    for (const region of ["eu", "gb"] as const) {
      const findability = byRule(report, `consent.${region}.cookie-policy-findability`);
      const interfaceReview = byRule(report, `consent.${region}.consent-interface-review`);
      expect(findability, scenario.rationale).toBeDefined();
      expect(interfaceReview, scenario.rationale).toBeDefined();
      if (!findability || !interfaceReview) throw new Error("Missing consent evaluation");
      expect(findability.outcome, scenario.rationale).toBe(expected.findability);
      expect(interfaceReview.outcome, scenario.rationale).toBe(expected.interface);
      rationales.push(findability.rationale, interfaceReview.rationale);
      for (const evaluation of [findability, interfaceReview]) {
        expect(evaluation.evidenceIds.every((id) => ids.has(id))).toBe(true);
        expect(evaluation.requiresHumanReview).toBe(true);
        expect(evaluation.risk).toBe(
          evaluation.outcome === "no_concern_observed"
            ? "none_detected"
            : evaluation.outcome === "potential_concern"
              ? "low"
              : null,
        );
        expect(evaluation.confidence).toBe(
          evaluation.outcome === "no_concern_observed" ? "medium" : "low",
        );
      }
    }
    for (const phrase of expected.phrases)
      expect(rationales.join(" "), scenario.rationale).toContain(phrase);
    // The culinary and settings links never become Cookie Policy candidates.
    if (scenario.id === "navigation-false-positive")
      expect(
        evidence.some(
          (item) =>
            item.collector.id === "html-consent" &&
            item.data.recordType === "cookie_policy_candidate",
        ),
      ).toBe(false);
    // Deterministic: same markup, same report; order-independent: shuffled evidence, same report.
    expect(
      evaluateConsentScanEvidence({
        job: evaluatedJob("scan"),
        evidence,
        evaluatedAt: CONSENT_CORPUS_TIME,
      }),
    ).toEqual(report);
    const rotated = [...evidence.slice(1), ...evidence.slice(0, 1)];
    expect(
      JSON.stringify(
        evaluateConsentScanEvidence({
          job: evaluatedJob("scan"),
          evidence: rotated,
          evaluatedAt: CONSENT_CORPUS_TIME,
        }),
      ),
    ).toBe(JSON.stringify(report));
    const reversed = [...evidence].reverse();
    expect(
      JSON.stringify(
        evaluateConsentScanEvidence({
          job: evaluatedJob("scan"),
          evidence: reversed,
          evaluatedAt: CONSENT_CORPUS_TIME,
        }),
      ),
    ).toBe(JSON.stringify(report));
  });

  it("returns a positive technical finding only for an analyzed internal Cookie Policy", async () => {
    const pages = {
      [`${CONSENT_CORPUS_ORIGIN}/`]:
        '<!doctype html><html lang="it"><head><title>Home</title></head><body><a href="/cookie-policy">Cookie Policy</a></body></html>',
      [`${CONSENT_CORPUS_ORIGIN}/cookie-policy`]:
        '<!doctype html><html lang="it"><head><title>Cookie Policy</title></head><body><p>Documento sintetico.</p></body></html>',
    };
    const collected = await collectOfflinePages(queuedJob("positive"), pages, CONSENT_CORPUS_TIME);
    const report = evaluateConsentScanEvidence({
      job: evaluatedJob("positive"),
      evidence: collected.evidence,
      evaluatedAt: CONSENT_CORPUS_TIME,
      limitations: collected.limitations,
    });
    expect(scanReportSchema.parse(report)).toEqual(report);
    const candidate = report.evidence.find(
      (item) =>
        item.collector.id === "html-consent" && item.data.recordType === "cookie_policy_candidate",
    );
    const policyPage = report.evidence.find(
      (item) =>
        item.collector.id === "html-static" &&
        item.data.recordType === "page" &&
        item.data.finalUrl === `${CONSENT_CORPUS_ORIGIN}/cookie-policy`,
    );
    expect(candidate).toBeDefined();
    expect(policyPage).toBeDefined();
    for (const region of ["eu", "gb"] as const) {
      const evaluation = byRule(report, `consent.${region}.cookie-policy-findability`);
      expect(evaluation).toMatchObject({
        outcome: "no_concern_observed",
        risk: "none_detected",
        confidence: "medium",
        requiresHumanReview: true,
      });
      expect(evaluation?.rationale).toContain("non sono stati verificati");
      expect(evaluation?.evidenceIds ?? []).toEqual(
        expect.arrayContaining([candidate?.id ?? "", policyPage?.id ?? ""]),
      );
      expect(byRule(report, `consent.${region}.consent-interface-review`)?.outcome).toBe(
        "no_concern_observed",
      );
    }
  });

  it("reports a collection error as technical_error, never as a consent verdict", async () => {
    const collected = await collectOfflinePages(
      queuedJob("error"),
      { [`${CONSENT_CORPUS_ORIGIN}/`]: "" },
      CONSENT_CORPUS_TIME,
      "tls_error",
    );
    const report = evaluateConsentScanEvidence({
      job: evaluatedJob("error", "partial"),
      evidence: collected.evidence,
      evaluatedAt: CONSENT_CORPUS_TIME,
      limitations: collected.limitations,
    });
    expect(consentEvaluations(report)).toHaveLength(4);
    for (const evaluation of consentEvaluations(report))
      expect(evaluation).toMatchObject({
        outcome: "technical_error",
        risk: null,
        requiresHumanReview: true,
      });
  });

  it("keeps explicit 1.0.0 and 1.1.0 replay identical and blind to the consent stream", async () => {
    const pages = {
      [`${CONSENT_CORPUS_ORIGIN}/`]:
        '<!doctype html><html lang="it"><head><title>Home</title></head><body><a href="/cookie-policy">Cookie Policy</a><div id="cookie-banner"><button>Accetta</button><button>Rifiuta</button></div></body></html>',
      [`${CONSENT_CORPUS_ORIGIN}/cookie-policy`]:
        '<!doctype html><html lang="it"><head><title>Cookie Policy</title></head><body><p>Documento sintetico.</p></body></html>',
    };
    const collected = await collectOfflinePages(queuedJob("replay"), pages, CONSENT_CORPUS_TIME);
    expect(collected.evidence.some((item) => item.collector.id === "html-consent")).toBe(true);
    const withoutConsent = collected.evidence.filter(
      (item) => item.collector.id !== "html-consent",
    );
    const base = {
      job: evaluatedJob("replay"),
      evaluatedAt: CONSENT_CORPUS_TIME,
      limitations: collected.limitations,
    };
    const semantics = (report: ScanReport) => ({
      rules: report.rules,
      evaluations: report.evaluations,
      findings: report.findings,
      evaluationRun: report.evaluationRun,
      limitations: report.limitations,
    });
    const legacy11 = evaluateScanEvidence({
      ...base,
      evidence: collected.evidence,
      catalogVersion: "1.1.0",
    });
    const legacy11Stripped = evaluateScanEvidence({
      ...base,
      evidence: withoutConsent,
      catalogVersion: "1.1.0",
    });
    expect(semantics(legacy11)).toEqual(semantics(legacy11Stripped));
    const legacy10 = evaluateScanEvidence({
      ...base,
      evidence: collected.evidence,
      catalogVersion: "1.0.0",
    });
    const legacy10Stripped = evaluateScanEvidence({
      ...base,
      evidence: withoutConsent,
      catalogVersion: "1.0.0",
    });
    expect(semantics(legacy10)).toEqual(semantics(legacy10Stripped));
    // The additive catalog is a strict superset: the locked eight rules evaluate identically.
    const current = evaluateConsentScanEvidence({ ...base, evidence: collected.evidence });
    expect(current.evaluations.filter((item) => !item.ruleId.startsWith("consent."))).toEqual(
      legacy11.evaluations,
    );
    expect(current.rules.filter((rule) => !rule.id.startsWith("consent."))).toEqual(legacy11.rules);
    expect(current.evaluationRun?.catalogVersion).toBe("1.2.0");
    expect(legacy11.evaluationRun?.catalogVersion).toBe("1.1.0");
    expect(legacy10.evaluationRun?.catalogVersion).toBe("1.0.0");
  });
});
