import { describe, expect, it } from "vitest";
import { scanReportSchema } from "@site-compliance/shared";
import type { ObservedEvidence, ScanReport } from "@site-compliance/shared";
import { evaluateScanEvidence } from "../index.js";
import { evaluateConsentScanEvidence } from "../consent/index.js";
import { SecureHttpUrl } from "../transport/contracts.js";
import { parseHtmlDocument } from "../html/parser.js";
import { sha256 } from "../html/policy.js";
import {
  BUSINESS_CORPUS_ORIGIN,
  BUSINESS_CORPUS_TIME,
  businessCorpus,
} from "../html/fixtures/business-corpus.js";
import type { BusinessScenario } from "../html/fixtures/business-corpus.js";
import { evaluateBusinessScanEvidence } from "./index.js";

const queuedJob = (id: string, operatorCountry = "IT") => ({
  id,
  status: "queued" as const,
  createdAt: BUSINESS_CORPUS_TIME,
  request: {
    url: `${BUSINESS_CORPUS_ORIGIN}/`,
    operatorCountry,
    targetMarkets: [
      { kind: "country" as const, countryCode: "IT" },
      { kind: "country" as const, countryCode: "GB" },
    ],
  },
});
const evaluatedJob = (id: string, operatorCountry = "IT") => ({
  ...queuedJob(id, operatorCountry),
  status: "completed" as const,
  startedAt: BUSINESS_CORPUS_TIME,
  finishedAt: BUSINESS_CORPUS_TIME,
});

function parseEvidence(scenario: BusinessScenario, id = "scan"): ObservedEvidence[] {
  const url = `${BUSINESS_CORPUS_ORIGIN}${scenario.path ?? "/"}`;
  const bytes = Buffer.from(
    `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${
      scenario.documentTitle ?? "Pagina dimostrativa"
    }</title></head><body>${scenario.body}</body></html>`,
  );
  const parsed = parseHtmlDocument(
    {
      finalUrl: SecureHttpUrl.parse(url),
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
      requestedUrl: url,
      observedAt: BUSINESS_CORPUS_TIME,
      scanOrigin: BUSINESS_CORPUS_ORIGIN,
    },
  );
  return [...parsed.evidence, ...parsed.consent, ...parsed.business];
}
const byRule = (report: ScanReport, ruleId: string) =>
  report.evaluations.find((item) => item.ruleId === ruleId);

/** Prudent outcome matrix per corpus scenario for the matching seat; EU and GB agree. */
const matrix: Record<string, { findability: string; review: string; phrases: string[] }> = {
  "complete-legal-notice": {
    findability: "no_concern_observed",
    review: "manual_review_required",
    phrases: ["Completezza, autenticità e titolarità non sono state verificate", "fuori ambito"],
  },
  "isolated-identifier": {
    findability: "potential_concern",
    review: "manual_review_required",
    phrases: ["senza una pagina informativa"],
  },
  "contacts-only": {
    findability: "manual_review_required",
    review: "manual_review_required",
    phrases: ["segnali deboli"],
  },
  "placeholder-template": {
    findability: "manual_review_required",
    review: "manual_review_required",
    phrases: ["non contano come prova"],
  },
  "external-registry-reference": {
    findability: "potential_concern",
    review: "manual_review_required",
    phrases: ["Segnali aziendali rilevanti"],
  },
  "personal-data-redaction": {
    findability: "potential_concern",
    review: "manual_review_required",
    phrases: ["Segnali aziendali rilevanti"],
  },
  "contact-page-internal-link": {
    findability: "manual_review_required",
    review: "manual_review_required",
    phrases: ["riferimento a una pagina di note legali"],
  },
  "copyright-and-order-references": {
    findability: "manual_review_required",
    review: "manual_review_required",
    phrases: ["non contano come prova"],
  },
  "truncated-collection": {
    findability: "inconclusive",
    review: "inconclusive",
    phrases: ["Raccolta incompleta o troncata"],
  },
};

describe("business catalog 1.3.0 over the nine-case offline corpus", () => {
  it.each(businessCorpus)("$id — $title", (scenario) => {
    const evidence = parseEvidence(scenario);
    const report = evaluateBusinessScanEvidence({
      job: evaluatedJob("scan"),
      evidence,
      evaluatedAt: BUSINESS_CORPUS_TIME,
    });
    expect(scanReportSchema.parse(report)).toEqual(report);
    expect(report.evaluationRun?.catalogVersion).toBe("1.3.0");
    expect(report.evaluationRun?.engineVersion).toBe("1.0.0");
    expect(report.rules).toHaveLength(16);
    const expected = matrix[scenario.id];
    if (!expected) throw new Error(`Missing outcome matrix for ${scenario.id}`);
    const ids = new Set(evidence.map((item) => item.id));
    const rationales: string[] = [];
    const findability = byRule(report, "business.eu.corporate-info-findability");
    const review = byRule(report, "business.eu.corporate-indicators-review");
    const gbFindability = byRule(report, "business.gb.corporate-info-findability");
    const gbReview = byRule(report, "business.gb.corporate-indicators-review");
    expect(findability, scenario.rationale).toBeDefined();
    expect(review, scenario.rationale).toBeDefined();
    expect(gbFindability, scenario.rationale).toBeDefined();
    expect(gbReview, scenario.rationale).toBeDefined();
    if (!findability || !review || !gbFindability || !gbReview)
      throw new Error("Missing business evaluation");
    expect(findability.outcome, scenario.rationale).toBe(expected.findability);
    expect(review.outcome, scenario.rationale).toBe(expected.review);
    // The GB rules were selected only through the target market: seat-based pertinence is
    // not demonstrable, so the prudent outcome is always manual review, never a verdict.
    expect(gbFindability.outcome, scenario.rationale).toBe("manual_review_required");
    expect(gbReview.outcome, scenario.rationale).toBe("manual_review_required");
    expect(gbFindability.rationale).toContain("non dimostra stabilimento");
    rationales.push(
      findability.rationale,
      review.rationale,
      gbFindability.rationale,
      gbReview.rationale,
    );
    for (const evaluation of [findability, review, gbFindability, gbReview]) {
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
    for (const phrase of expected.phrases)
      expect(rationales.join(" "), scenario.rationale).toContain(phrase);
    // Deterministic: same markup, same report; order-independent: shuffled evidence, same report.
    expect(
      evaluateBusinessScanEvidence({
        job: evaluatedJob("scan"),
        evidence,
        evaluatedAt: BUSINESS_CORPUS_TIME,
      }),
    ).toEqual(report);
    const reversed = [...evidence].reverse();
    expect(
      JSON.stringify(
        evaluateBusinessScanEvidence({
          job: evaluatedJob("scan"),
          evidence: reversed,
          evaluatedAt: BUSINESS_CORPUS_TIME,
        }),
      ),
    ).toBe(JSON.stringify(report));
  });

  it("applies the prudent seat rule for every geography combination", () => {
    const scenario = businessCorpus.find((item) => item.id === "complete-legal-notice");
    if (!scenario) throw new Error("Missing corpus scenario");
    const evidence = parseEvidence(scenario, "seat");
    const run = (operatorCountry: string, markets: unknown[]) =>
      evaluateBusinessScanEvidence({
        job: {
          id: "seat",
          status: "completed",
          createdAt: BUSINESS_CORPUS_TIME,
          startedAt: BUSINESS_CORPUS_TIME,
          finishedAt: BUSINESS_CORPUS_TIME,
          request: {
            url: `${BUSINESS_CORPUS_ORIGIN}/`,
            operatorCountry,
            targetMarkets: markets as { kind: "country"; countryCode: string }[],
          },
        },
        evidence,
        evaluatedAt: BUSINESS_CORPUS_TIME,
      });
    // GB seat: the GB baseline is pertinent, the EU rule is outside scope.
    const gb = run("GB", [{ kind: "country", countryCode: "GB" }]);
    expect(byRule(gb, "business.gb.corporate-info-findability")?.outcome).toBe(
      "no_concern_observed",
    );
    expect(byRule(gb, "business.eu.corporate-info-findability")?.outcome).toBe("not_applicable");
    // IT seat with a worldwide market: the EU baseline proceeds on the seat, GB stays manual review.
    const worldwide = run("IT", [{ kind: "worldwide" }]);
    expect(byRule(worldwide, "business.eu.corporate-info-findability")?.outcome).toBe(
      "no_concern_observed",
    );
    expect(byRule(worldwide, "business.gb.corporate-info-findability")?.outcome).toBe(
      "manual_review_required",
    );
    // US seat with a worldwide market: no seat pertinence, both baselines stay manual review.
    const us = run("US", [{ kind: "worldwide" }]);
    expect(byRule(us, "business.eu.corporate-info-findability")?.outcome).toBe(
      "manual_review_required",
    );
    expect(byRule(us, "business.gb.corporate-info-findability")?.outcome).toBe(
      "manual_review_required",
    );
  });

  it("keeps explicit 1.0.0/1.1.0/1.2.0 replay identical and blind to the business stream", () => {
    const scenario = businessCorpus.find((item) => item.id === "complete-legal-notice");
    if (!scenario) throw new Error("Missing corpus scenario");
    const evidence = parseEvidence(scenario, "replay");
    const withoutBusiness = evidence.filter((item) => item.collector.id !== "html-business");
    const base = { job: evaluatedJob("replay"), evaluatedAt: BUSINESS_CORPUS_TIME };
    const semantics = (report: ScanReport) => ({
      rules: report.rules,
      evaluations: report.evaluations,
      findings: report.findings,
      evaluationRun: report.evaluationRun,
      limitations: report.limitations,
    });
    for (const catalogVersion of ["1.0.0", "1.1.0"] as const) {
      const full = evaluateScanEvidence({ ...base, evidence, catalogVersion });
      const stripped = evaluateScanEvidence({ ...base, evidence: withoutBusiness, catalogVersion });
      expect(semantics(full)).toEqual(semantics(stripped));
    }
    const consentFull = evaluateConsentScanEvidence({ ...base, evidence });
    const consentStripped = evaluateConsentScanEvidence({ ...base, evidence: withoutBusiness });
    expect(semantics(consentFull)).toEqual(semantics(consentStripped));
    expect(consentFull.evaluationRun?.catalogVersion).toBe("1.2.0");
    // The additive catalog is a strict superset: the locked twelve evaluate identically.
    const current = evaluateBusinessScanEvidence({ ...base, evidence });
    expect(current.evaluations.filter((item) => !item.ruleId.startsWith("business."))).toEqual(
      consentFull.evaluations,
    );
    expect(current.rules.filter((rule) => !rule.id.startsWith("business."))).toEqual(
      consentFull.rules,
    );
    expect(current.evaluationRun?.catalogVersion).toBe("1.3.0");
  });
});
