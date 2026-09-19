import { describe, expect, it } from "vitest";
import type { ScanReport } from "@site-compliance/shared";
import { evaluateScanEvidence } from "../index.js";
import { buildSiteEvidenceIndex } from "./evidence-index.js";
import { collectOfflinePages } from "./fixtures/offline-collection.js";
import { CORPUS_ORIGIN, CORPUS_TIME, documentCorpus } from "./fixtures/document-corpus.js";
import type { DocumentaryScenario } from "./fixtures/document-corpus.js";

async function run(scenario: DocumentaryScenario, pages = scenario.pages) {
  const job = {
    id: `corpus:${scenario.id}`,
    request: { url: `${CORPUS_ORIGIN}/`, ...scenario.geography },
    status: "queued" as const,
    createdAt: CORPUS_TIME,
  };
  const collected = await collectOfflinePages(job, pages, CORPUS_TIME);
  const report = evaluateScanEvidence({
    job: {
      ...job,
      status: collected.coverage === "complete" ? "completed" : "partial",
      startedAt: CORPUS_TIME,
      finishedAt: CORPUS_TIME,
    },
    evidence: collected.evidence,
    evaluatedAt: CORPUS_TIME,
    limitations: collected.limitations,
    catalogVersion: "1.1.0",
  });
  // Independent inspection of the same pure selector; the production flow selects once.
  const index = buildSiteEvidenceIndex(collected.evidence);
  return { collected, report, index };
}

const semantics = (report: ScanReport) => ({
  catalogVersion: report.evaluationRun?.catalogVersion,
  applicability: report.evaluationRun?.applicability,
  evaluations: report.evaluations.map(
    ({
      ruleId,
      ruleVersion,
      outcome,
      risk,
      confidence,
      evidenceIds,
      rationale,
      requiresHumanReview,
    }) => ({
      ruleId,
      ruleVersion,
      outcome,
      risk,
      confidence,
      evidenceIds,
      rationale,
      requiresHumanReview,
    }),
  ),
  summary: report.evaluationRun?.summary,
});

describe("six-case offline documentary corpus, catalog 1.1.0", () => {
  it("contains exactly the six requested stable scenarios", () => {
    expect(documentCorpus.map((scenario) => scenario.id)).toEqual([
      "clear-privacy",
      "alternative-label",
      "external-privacy",
      "privacy-not-observed",
      "contact-form",
      "false-contact",
    ]);
    expect(documentCorpus.every((scenario) => scenario.rationale.length > 0)).toBe(true);
  });

  it.each(documentCorpus)("$id — $title", async (scenario) => {
    const { collected, report, index } = await run(scenario);
    expect(collected.coverage).toBe(scenario.collection.coverage);
    expect(collected.visited).toHaveLength(scenario.collection.pages);
    expect([...collected.visited].sort()).toEqual(Object.keys(scenario.pages).sort());
    // Any unintended external request or form submission would be present in this list.
    expect(collected.visited.every((url) => new URL(url).origin === CORPUS_ORIGIN)).toBe(true);
    const pages = report.evidence.filter((item) => item.data.recordType === "page");
    const forms = report.evidence.filter((item) => item.data.recordType === "form");
    expect(pages).toHaveLength(scenario.collection.pages);
    expect(
      pages.every((item) => item.data.analysisStatus === "complete" && !item.data.truncated),
    ).toBe(true);
    expect(forms).toHaveLength(scenario.expected.forms);
    expect(report.evidence.find((item) => item.data.recordType === "scan")?.data).toMatchObject({
      status: scenario.collection.status,
      pagesAttempted: scenario.collection.pages,
      pagesObserved: scenario.collection.pages,
      pendingUrls: 0,
      queueTruncated: false,
      reason: null,
    });
    const privacy = index.categories.find((category) => category.category === "privacy");
    expect(privacy?.status).toBe(scenario.expected.indexStatus);
    expect(privacy?.preferred?.url ?? null).toBe(scenario.expected.preferredUrl);
    expect(index.ignoredEvidenceCount).toBe(0);
    expect(index.limitations).toEqual([]);
    expect(privacy?.preferred?.contentCollected ?? false).toBe(
      scenario.expected.indexStatus === "observed",
    );
    expect(report.evaluationRun?.catalogVersion).toBe("1.1.0");
    expect(report.rules.map((rule) => rule.id).sort()).toEqual([
      "document.eu.contact-privacy-access",
      "document.eu.privacy-discovery",
      "document.gb.contact-privacy-access",
      "document.gb.privacy-discovery",
      "transport.final-https",
      "transport.hsts-presence",
      "transport.no-downgrade",
      "transport.tls-connection",
    ]);
    const ids = new Set(report.evidence.map((item) => item.id));
    for (const region of ["eu", "gb"] as const) {
      const reason = scenario.expected.applicability[region];
      const applicable = reason !== "outside_scope";
      for (const [suffix, outcome, phrase] of [
        ["privacy-discovery", scenario.expected.privacy, scenario.expected.privacyRationale],
        ["contact-privacy-access", scenario.expected.contact, scenario.expected.contactRationale],
      ] as const) {
        const ruleId = `document.${region}.${suffix}`;
        const evaluation = report.evaluations.find((item) => item.ruleId === ruleId);
        expect(evaluation, scenario.rationale).toBeDefined();
        expect(evaluation?.outcome, scenario.rationale).toBe(
          applicable ? outcome : "not_applicable",
        );
        expect(
          report.evaluationRun?.applicability.find((item) => item.ruleId === ruleId),
        ).toMatchObject({ status: applicable ? "applicable" : "not_applicable", reason });
        if (!evaluation) throw new Error("Missing evaluation");
        expect(evaluation.evidenceIds.every((id) => ids.has(id))).toBe(true);
        if (!applicable) {
          expect(evaluation).toMatchObject({
            risk: null,
            evidenceIds: [],
            requiresHumanReview: false,
          });
          continue;
        }
        expect(evaluation.rationale).toContain(phrase);
        expect(evaluation.evidenceIds.length).toBeGreaterThan(0);
        if (suffix === "privacy-discovery") {
          expect(evaluation.evidenceIds).toEqual(
            expect.arrayContaining(pages.map((page) => page.id)),
          );
          if (privacy?.preferred) {
            expect(privacy.preferred.linkEvidenceIds.length).toBeGreaterThan(0);
            expect(evaluation.evidenceIds).toEqual(
              expect.arrayContaining(privacy.preferred.evidenceIds),
            );
          }
        } else if (forms.length) {
          expect(evaluation.evidenceIds).toEqual(
            expect.arrayContaining(forms.map((form) => form.id)),
          );
          expect(evaluation.evidenceIds).toEqual(
            expect.arrayContaining(
              report.evidence
                .filter((item) => item.data.recordType === "field")
                .map((item) => item.id),
            ),
          );
          if (outcome === "no_concern_observed") {
            expect(evaluation.evidenceIds).toEqual(
              expect.arrayContaining(privacy?.preferred?.linkEvidenceIds ?? []),
            );
            expect(evaluation.rationale).toContain("non prova consenso valido");
          }
        }
        expect(evaluation.risk).toBe(
          outcome === "no_concern_observed"
            ? "none_detected"
            : outcome === "potential_concern"
              ? "low"
              : null,
        );
        if (outcome !== "not_applicable") expect(evaluation.requiresHumanReview).toBe(true);
      }
    }
    const text = [
      ...report.evaluations.map((item) => item.rationale),
      ...report.findings.map((item) => item.interpretation),
      report.disclaimer,
    ].join(" ");
    expect(text).not.toMatch(
      /il sito (?:è (?:conforme|legale|illegale)|rispetta il GDPR|viola)|l'informativa privacy è valida|conforme al 100%/i,
    );
    expect(report.disclaimer).toContain("non costituisce consulenza legale");
    expect(JSON.stringify(report)).not.toContain("<!doctype");
    expect(report.evaluationRun?.summary.requiresHumanReview).toBe(true);
  });

  it("preserves semantic results when the same fixture pages are supplied in reverse order", async () => {
    const scenario = documentCorpus.find((item) => item.id === "clear-privacy");
    if (!scenario) throw new Error("Missing corpus scenario");
    const first = await run(scenario);
    const repeated = await run(
      scenario,
      Object.fromEntries(Object.entries(scenario.pages).reverse()),
    );
    expect(repeated.collected.visited).toEqual(first.collected.visited);
    expect(semantics(repeated.report)).toEqual(semantics(first.report));
    expect(
      repeated.index.categories.map(({ category, status, preferred }) => ({
        category,
        status,
        url: preferred?.url,
        evidenceIds: preferred?.evidenceIds,
      })),
    ).toEqual(
      first.index.categories.map(({ category, status, preferred }) => ({
        category,
        status,
        url: preferred?.url,
        evidenceIds: preferred?.evidenceIds,
      })),
    );
  });
});
