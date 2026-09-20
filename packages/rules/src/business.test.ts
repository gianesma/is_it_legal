import { describe, expect, it } from "vitest";
import {
  businessEvidenceIndexSchema,
  catalogRuleSchema,
  siteEvidenceIndexSchema,
} from "@site-compliance/shared";
import {
  businessRuleMetadata,
  BUSINESS_CATALOG_VERSION,
  BUSINESS_SOURCE_REVIEW_DATE,
  evaluateBusinessCatalog,
} from "./business.js";
import { evaluateConsentCatalog } from "./consent.js";
import { evaluateDocumentCatalog } from "./documents.js";
import { evaluateCatalog, technicalCatalog } from "./index.js";

const time = "2026-09-21T09:00:00Z";
const index = siteEvidenceIndexSchema.parse({
  categories: ["privacy", "cookie", "legal", "terms", "contact"].map((category) => ({
    category,
    status: "not_observed" as const,
    preferred: null,
    alternatives: [],
  })),
  limitations: [],
  ignoredEvidenceCount: 0,
});
const businessIndex = businessEvidenceIndexSchema.parse({
  categories: ["legal_notice", "organisation", "identifier", "address", "contact", "registry"].map(
    (category) => ({
      category,
      status: "not_observed" as const,
      preferred: null,
      alternatives: [],
    }),
  ),
  coverageIncomplete: true,
  limitations: ["absence_not_implied_by_incomplete_collection"],
  ignoredEvidenceCount: 0,
});
const job = (
  operatorCountry: string,
  targetMarkets: { kind: "country"; countryCode: string }[] | { kind: "worldwide" }[],
) => ({
  id: "test",
  status: "completed" as const,
  createdAt: time,
  startedAt: time,
  finishedAt: time,
  request: {
    url: "https://example.com/",
    operatorCountry,
    targetMarkets,
  },
});
const input = (
  operatorCountry = "IT",
  targetMarkets: { kind: "country"; countryCode: string }[] | { kind: "worldwide" }[] = [
    { kind: "country", countryCode: "IT" },
  ],
) => ({ job: job(operatorCountry, targetMarkets), evidence: [], evaluatedAt: time });

describe("business publication metadata and additive catalog 1.3.0", () => {
  it("publishes four versioned business rules for EU27 and GB, alongside the locked twelve", () => {
    expect(BUSINESS_CATALOG_VERSION).toBe("1.3.0");
    expect(businessRuleMetadata).toHaveLength(4);
    for (const rule of businessRuleMetadata) {
      expect(catalogRuleSchema.parse(rule)).toEqual(rule);
      expect(rule).toMatchObject({
        version: "1.0.0",
        status: "active",
        category: "documentary_baseline",
        validFrom: "2026-09-21",
        scope: { basis: "either" },
      });
      expect(rule.id).toMatch(
        /^business\.(eu|gb)\.(corporate-info-findability|corporate-indicators-review)$/,
      );
      expect(rule.requiredData.join(" ")).toContain("html-business@1.0.0");
      expect(rule.limitations).toContain("fuori ambito");
    }
    const result = evaluateBusinessCatalog(input(), index, businessIndex);
    expect(result.evaluationRun.catalogVersion).toBe("1.3.0");
    expect(result.rules).toHaveLength(16);
  });
  it("cites only verifiable official texts with the limited scope stated, and fixed review dates", () => {
    expect(BUSINESS_SOURCE_REVIEW_DATE).toBe("2026-09-21");
    for (const rule of businessRuleMetadata) {
      const source = rule.normativeSources[0];
      expect(source).toMatchObject({ kind: "regulation", reviewedOn: BUSINESS_SOURCE_REVIEW_DATE });
      expect(source?.reference).toContain("prestatori di servizi");
      if (rule.jurisdiction.code === "EU") {
        expect(source).toMatchObject({
          title: "Direttiva 2000/31/CE (commercio elettronico)",
          url: "https://eur-lex.europa.eu/eli/dir/2000/31/oj",
        });
        expect(source?.reference).toContain("Articolo 5(1)");
      } else {
        expect(source).toMatchObject({
          title: "The Electronic Commerce (EC Directive) Regulations 2002",
          url: "https://www.legislation.gov.uk/uksi/2002/2013/contents",
        });
        expect(source?.reference).toContain("Regulation 6");
      }
    }
  });
  it("keeps historical technical, documentary and consent evaluations unchanged inside the additive catalog", () => {
    const previous = evaluateCatalog(input());
    const documentary = evaluateDocumentCatalog(input(), index);
    const consent = evaluateConsentCatalog(input(), index);
    const additive = evaluateBusinessCatalog(input(), index, businessIndex);
    expect(additive.evaluationRun.catalogVersion).toBe("1.3.0");
    expect(additive.evaluations.filter((item) => item.ruleId.startsWith("transport."))).toEqual(
      previous.evaluations,
    );
    expect(additive.evaluations.filter((item) => item.ruleId.startsWith("document."))).toEqual(
      documentary.evaluations.filter((item) => item.ruleId.startsWith("document.")),
    );
    expect(additive.evaluations.filter((item) => item.ruleId.startsWith("consent."))).toEqual(
      consent.evaluations.filter((item) => item.ruleId.startsWith("consent.")),
    );
    expect(evaluateBusinessCatalog(input(), index, businessIndex)).toEqual(additive);
  });
  it("applies business rules through the existing seat and market registry, never with certain target-market applicability", () => {
    const decisions = evaluateBusinessCatalog(
      input("IT", [{ kind: "country", countryCode: "IT" }]),
      index,
      businessIndex,
    ).evaluationRun.applicability;
    expect(
      decisions.find((item) => item.ruleId === "business.eu.corporate-info-findability"),
    ).toMatchObject({
      status: "applicable",
      reason: "operator",
    });
    expect(
      decisions.find((item) => item.ruleId === "business.gb.corporate-info-findability"),
    ).toMatchObject({
      status: "not_applicable",
      reason: "outside_scope",
    });
    // A target market alone selects the rule for review, never as certain applicability.
    const gbMarket = evaluateBusinessCatalog(
      input("IT", [{ kind: "country", countryCode: "GB" }]),
      index,
      businessIndex,
    );
    expect(
      gbMarket.evaluationRun.applicability.find(
        (item) => item.ruleId === "business.gb.corporate-info-findability",
      ),
    ).toMatchObject({ status: "applicable", reason: "target_market" });
    // Worldwide selects supported scopes with the warning; the evaluator stays prudent.
    const worldwide = evaluateBusinessCatalog(
      input("IT", [{ kind: "worldwide" }]),
      index,
      businessIndex,
    );
    expect(
      worldwide.evaluationRun.applicability
        .filter((item) => item.ruleId.startsWith("business."))
        .every((item) => item.status === "applicable" && item.reason === "worldwide"),
    ).toBe(true);
    expect(worldwide.evaluationRun.coverageWarnings).toContain(
      "Worldwide expands supported scopes only; other jurisdictions require manual review.",
    );
  });
  it("requires human review when declared jurisdictions cannot be resolved", () => {
    const unsupported = evaluateBusinessCatalog(
      input("US", [{ kind: "country", countryCode: "US" }]),
      index,
      businessIndex,
    );
    expect(
      unsupported.evaluationRun.applicability
        .filter((item) => item.ruleId.startsWith("business."))
        .every((item) => item.status === "unknown" && item.reason === "unsupported_scope"),
    ).toBe(true);
    expect(
      unsupported.evaluations
        .filter((item) => item.ruleId.startsWith("business."))
        .every((item) => item.outcome === "manual_review_required" && item.requiresHumanReview),
    ).toBe(true);
  });
  it("reuses the locked technical catalog rules without mutating them", () => {
    expect(technicalCatalog.version).toBe("1.0.0");
    expect(technicalCatalog.rules).toHaveLength(4);
  });
});
