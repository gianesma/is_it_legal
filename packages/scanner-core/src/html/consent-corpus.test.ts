import { describe, expect, it } from "vitest";
import {
  consentCollectionEvidenceSchema,
  htmlCollectionEvidenceSchema,
} from "@site-compliance/shared";
import type { ConsentEvidenceData } from "@site-compliance/shared";
import { buildSiteEvidenceIndex } from "./evidence-index.js";
import { SecureHttpUrl } from "../transport/contracts.js";
import { parseHtmlDocument } from "./parser.js";
import { sha256 } from "./policy.js";
import {
  CONSENT_CORPUS_ORIGIN,
  CONSENT_CORPUS_TIME,
  CONSENT_PRIVATE_MARKERS,
  consentCorpus,
} from "./fixtures/consent-corpus.js";

const context = {
  scanJobId: "scan",
  pageId: "page",
  // The pure parser is exercised alone: the transport record is added by the collector.
  transportEvidenceId: null,
  requestedUrl: `${CONSENT_CORPUS_ORIGIN}/`,
  observedAt: CONSENT_CORPUS_TIME,
  scanOrigin: CONSENT_CORPUS_ORIGIN,
};
function parse(body: string) {
  const bytes = Buffer.from(
    `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Pagina dimostrativa</title></head><body>${body}</body></html>`,
  );
  return parseHtmlDocument(
    {
      finalUrl: SecureHttpUrl.parse(context.requestedUrl),
      statusCode: 200,
      contentType: "text/html",
      charset: "utf-8",
      bytesRead: bytes.length,
      bodySha256: sha256(bytes),
      body: bytes,
    },
    context,
  );
}
function observe(result: ReturnType<typeof parse>) {
  const data = result.consent.map((item) => item.data);
  const of = <T extends ConsentEvidenceData["recordType"]>(recordType: T) =>
    data.filter(
      (item): item is Extract<ConsentEvidenceData, { recordType: T }> =>
        item.recordType === recordType,
    );
  const summary = of("consent_page")[0];
  const page = result.evidence.map((item) => item.data).find((item) => item.recordType === "page");
  if (!summary || !page) throw new Error("missing consent summary or locked page record");
  return {
    cookieCandidates: of("cookie_policy_candidate").map((candidate) => ({
      url: candidate.url,
      relation: candidate.relation,
      sources: candidate.sources,
      exclusion: candidate.exclusion,
    })),
    containers: of("consent_container").map((container) => ({
      visible: container.visible,
      signals: container.signals,
      actions: container.actions,
      controls: container.controlsObserved,
      checkbox: container.hasCheckbox,
    })),
    standaloneActions: of("consent_action")
      .filter((action) => action.containerEvidenceId === null)
      .map((action) => ({ action: action.action, label: action.label })),
    cmpHints: of("cmp_hint").map((hint) => ({ element: hint.element, tokens: hint.tokens })),
    consent: {
      observed: summary.containersObserved,
      retained: summary.containersRetained,
    },
    pageTruncated: page.truncated,
    analysisStatus: page.analysisStatus,
  };
}

describe("eight-case offline consent corpus", () => {
  it("contains exactly the eight requested stable scenarios", () => {
    expect(consentCorpus.map((scenario) => scenario.id)).toEqual([
      "internal-policy",
      "external-reference",
      "complete-choices",
      "accept-only",
      "navigation-false-positive",
      "ambiguous-markup",
      "static-cmp",
      "incomplete-collection",
    ]);
  });
  for (const scenario of consentCorpus) {
    it(`observes only the declared signals: ${scenario.id}`, () => {
      const result = parse(scenario.body);
      const observed = observe(result);
      expect(observed).toEqual(scenario.expected);
      expect(scenario.rationale.length).toBeGreaterThan(0);
      // Deterministic: the same static markup always produces the same evidence.
      expect(JSON.stringify(observe(parse(scenario.body)))).toBe(JSON.stringify(observed));
      // Cross-record references (page, link, container, resource) stay internally consistent.
      const combined = [...result.evidence, ...result.consent];
      expect(consentCollectionEvidenceSchema.safeParse(combined).success).toBe(true);
      // The published catalog sees exactly what it saw before: the locked schema still passes
      // with the consent records present, and none of them reaches the documentary index.
      expect(htmlCollectionEvidenceSchema.safeParse(combined).success).toBe(true);
      // The documentary index is byte-identical with and without the additive stream.
      expect(buildSiteEvidenceIndex(combined)).toEqual(buildSiteEvidenceIndex(result.evidence));
      const index = buildSiteEvidenceIndex(combined);
      expect(index.ignoredEvidenceCount).toBe(0);
      expect(index.limitations).toEqual([]);
      const indexedIds = new Set(
        index.categories
          .flatMap((category) => [
            ...(category.preferred ? [category.preferred] : []),
            ...category.alternatives,
          ])
          .flatMap((candidate) => candidate.evidenceIds),
      );
      const consentIds = new Set(result.consent.map((item) => item.id));
      expect([...indexedIds].filter((id) => consentIds.has(id))).toEqual([]);
    });
  }
  it("never retains fixture copy, inline script text or personal markers", () => {
    // The assertion is not vacuous: the corpus really does contain these markers.
    expect(
      consentCorpus.some((scenario) =>
        CONSENT_PRIVATE_MARKERS.some((marker) => scenario.body.includes(marker)),
      ),
    ).toBe(true);
    for (const scenario of consentCorpus) {
      const parsed = parse(scenario.body);
      const serialized = JSON.stringify([...parsed.evidence, ...parsed.consent]).toLowerCase();
      for (const marker of CONSENT_PRIVATE_MARKERS)
        expect(serialized).not.toContain(marker.toLowerCase());
    }
  });
});
