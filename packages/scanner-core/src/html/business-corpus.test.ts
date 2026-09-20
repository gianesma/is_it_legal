import { describe, expect, it } from "vitest";
import {
  businessCollectionEvidenceSchema,
  businessIndexCategorySchema,
  consentCollectionEvidenceSchema,
  htmlCollectionEvidenceSchema,
} from "@site-compliance/shared";
import type { BusinessEvidenceData } from "@site-compliance/shared";
import { buildBusinessEvidenceIndex } from "../business/index.js";
import { SecureHttpUrl } from "../transport/contracts.js";
import { parseHtmlDocument } from "./parser.js";
import { sha256 } from "./policy.js";
import { buildSiteEvidenceIndex } from "./evidence-index.js";
import {
  BUSINESS_CORPUS_ORIGIN,
  BUSINESS_CORPUS_TIME,
  BUSINESS_PRIVATE_MARKERS,
  businessCorpus,
} from "./fixtures/business-corpus.js";
import type { BusinessScenario } from "./fixtures/business-corpus.js";

function parse(scenario: BusinessScenario) {
  const url = `${BUSINESS_CORPUS_ORIGIN}${scenario.path ?? "/"}`;
  const bytes = Buffer.from(
    `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${
      scenario.documentTitle ?? "Pagina dimostrativa"
    }</title></head><body>${scenario.body}</body></html>`,
  );
  return parseHtmlDocument(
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
      scanJobId: "scan",
      pageId: "page",
      // The pure parser is exercised alone: the transport record is added by the collector.
      transportEvidenceId: null,
      requestedUrl: url,
      observedAt: BUSINESS_CORPUS_TIME,
      scanOrigin: BUSINESS_CORPUS_ORIGIN,
    },
  );
}
function observe(result: ReturnType<typeof parse>) {
  const data = result.business.map((item) => item.data);
  const of = <T extends BusinessEvidenceData["recordType"]>(recordType: T) =>
    data.filter(
      (item): item is Extract<BusinessEvidenceData, { recordType: T }> =>
        item.recordType === recordType,
    );
  const summary = of("business_page")[0];
  if (!summary) throw new Error("missing business page summary");
  const counters: [string, number, number][] = [
    ["legal", summary.legalReferencesObserved, summary.legalReferencesRetained],
    ["organisation", summary.organisationSignalsObserved, summary.organisationSignalsRetained],
    ["identifier", summary.identifierSignalsObserved, summary.identifierSignalsRetained],
    ["address", summary.addressSignalsObserved, summary.addressSignalsRetained],
    ["contact", summary.contactSignalsObserved, summary.contactSignalsRetained],
    ["registry", summary.registryReferencesObserved, summary.registryReferencesRetained],
  ];
  return {
    pageRole: summary.pageRole,
    legalReferences: of("legal_reference").map((record) => ({
      url: record.url,
      relation: record.relation,
      terms: record.matchedTerms,
      sources: record.sources,
      exclusion: record.exclusion,
    })),
    organisation: of("organisation_signal").map((record) => ({
      signal: record.signal,
      terms: record.matchedTerms,
      position: record.position,
      exclusion: record.exclusion,
    })),
    identifiers: of("identifier_signal").map((record) => ({
      identifierType: record.identifierType,
      countryPrefix: record.countryPrefix,
      tokenLength: record.tokenLength,
      formatValid: record.formatValid,
      exclusion: record.exclusion,
    })),
    addresses: of("address_signal").map((record) => ({
      signal: record.signal,
      components: record.components,
      position: record.position,
      exclusion: record.exclusion,
    })),
    contacts: of("contact_signal").map((record) => ({
      kind: record.kind,
      format: record.format,
      position: record.position,
      exclusion: record.exclusion,
    })),
    registry: of("registry_reference").map((record) => ({
      terms: record.matchedTerms,
      sources: record.sources,
      relation: record.relation,
      position: record.position,
      exclusion: record.exclusion,
    })),
    counts: counters
      .filter(([, observed]) => observed > 0)
      .map(([name, observed, retained]) => `${name}:${observed}/${retained}`)
      .join(" "),
    sources: summary.sources,
    truncated: summary.truncated,
  };
}

describe("nine-case offline business corpus", () => {
  it("contains exactly the nine requested stable scenarios", () => {
    expect(businessCorpus.map((scenario) => scenario.id)).toEqual([
      "complete-legal-notice",
      "isolated-identifier",
      "contacts-only",
      "placeholder-template",
      "external-registry-reference",
      "personal-data-redaction",
      "contact-page-internal-link",
      "copyright-and-order-references",
      "truncated-collection",
    ]);
  });
  for (const scenario of businessCorpus) {
    it(`observes only the declared signals: ${scenario.id}`, () => {
      const result = parse(scenario);
      const observed = observe(result);
      expect(observed).toEqual(scenario.expected);
      expect(scenario.rationale.length).toBeGreaterThan(0);
      // Deterministic: the same static markup always produces the same evidence.
      expect(JSON.stringify(observe(parse(scenario)))).toBe(JSON.stringify(observed));
      const combined = [...result.evidence, ...result.consent, ...result.business];
      // Cross-record references (page, link) and the whole inherited chain stay valid.
      expect(businessCollectionEvidenceSchema.safeParse(combined).success).toBe(true);
      expect(consentCollectionEvidenceSchema.safeParse(combined).success).toBe(true);
      // The published catalogs see exactly what they saw before: the locked schema still passes
      // with the business records present, and none of them reaches the documentary index.
      expect(htmlCollectionEvidenceSchema.safeParse(combined).success).toBe(true);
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
      const businessIds = new Set(result.business.map((item) => item.id));
      expect([...indexedIds].filter((id) => businessIds.has(id))).toEqual([]);
    });
  }
  it("indexes the business stream with all six categories and keeps every source", () => {
    for (const scenario of businessCorpus) {
      const result = parse(scenario);
      const index = buildBusinessEvidenceIndex(result.business);
      expect(index.categories.map((entry) => entry.category)).toEqual([
        ...businessIndexCategorySchema.options,
      ]);
      // An incomplete collection is always declared, never turned into an absence claim.
      expect(index.limitations).toContain("absence_not_implied_by_incomplete_collection");
      expect(index.limitations).toContain(
        "presence_only_observation_no_registry_lookup_or_online_validation",
      );
      // Same evidence, same index: the builder reads no clock and no external state.
      expect(JSON.stringify(buildBusinessEvidenceIndex(result.business))).toBe(
        JSON.stringify(index),
      );
    }
  });
  it("ranks a collected page over a reference and keeps excluded signals as alternatives", () => {
    const legalNotice = buildBusinessEvidenceIndex(
      parse(businessCorpus[0] as BusinessScenario).business,
    );
    const legal = legalNotice.categories.find((entry) => entry.category === "legal_notice");
    // The legal notice link is an internal reference, never a page observation of its own.
    expect(legal?.status).toBe("referenced_only");
    expect(legal?.preferred?.outcome).toBe("internal_reference");
    expect(legal?.preferred?.sources).toEqual(["href_path", "text"]);
    expect(legalNotice.categories.find((entry) => entry.category === "identifier")?.status).toBe(
      "observed",
    );
    const placeholder = buildBusinessEvidenceIndex(
      parse(businessCorpus[3] as BusinessScenario).business,
    );
    const organisation = placeholder.categories.find((entry) => entry.category === "organisation");
    // Placeholder wording is kept with its exclusion: recorded presence, never certain proof.
    expect(organisation?.status).toBe("not_observed");
    expect(organisation?.preferred?.excluded).toBe(true);
    expect(organisation?.preferred?.reasons).toContain("excluded_placeholder_or_template");
    expect(placeholder.limitations).toContain("excluded_signals_are_presence_only");
    const truncated = buildBusinessEvidenceIndex(
      parse(businessCorpus[8] as BusinessScenario).business,
    );
    expect(truncated.coverageIncomplete).toBe(true);
    expect(truncated.limitations).toContain("page_or_signal_collection_incomplete");
  });
  it("never retains fixture copy, identifier values or personal markers", () => {
    // The assertion is not vacuous: the corpus really does contain these markers.
    expect(
      businessCorpus.some((scenario) =>
        BUSINESS_PRIVATE_MARKERS.some((marker) => scenario.body.includes(marker)),
      ),
    ).toBe(true);
    for (const scenario of businessCorpus) {
      const parsed = parse(scenario);
      // The additive streams carry no page text at all; the locked `html-static` records keep
      // their own published minimization, so only the additive streams are asserted here.
      const serialized = JSON.stringify([...parsed.consent, ...parsed.business]).toLowerCase();
      for (const marker of BUSINESS_PRIVATE_MARKERS)
        expect(serialized).not.toContain(marker.toLowerCase());
    }
  });
});
