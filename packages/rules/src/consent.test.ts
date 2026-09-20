import { describe, expect, it } from "vitest";
import { catalogRuleSchema, siteEvidenceIndexSchema } from "@site-compliance/shared";
import {
  consentRuleMetadata,
  CONSENT_CATALOG_VERSION,
  CONSENT_SOURCE_REVIEW_DATE,
  evaluateConsentCatalog,
} from "./consent.js";
import { evaluateDocumentCatalog } from "./documents.js";
import { evaluateCatalog, technicalCatalog } from "./index.js";

const time = "2026-09-20T09:00:00Z";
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

describe("consent publication metadata and additive catalog 1.2.0", () => {
  it("publishes four versioned consent rules for EU27 and GB, alongside the locked eight", () => {
    expect(CONSENT_CATALOG_VERSION).toBe("1.2.0");
    expect(consentRuleMetadata).toHaveLength(4);
    for (const rule of consentRuleMetadata) {
      expect(catalogRuleSchema.parse(rule)).toEqual(rule);
      expect(rule).toMatchObject({
        version: "1.0.0",
        status: "active",
        category: "documentary_baseline",
        validFrom: "2026-09-20",
        scope: { basis: "either" },
        requiredEvidenceKinds: ["other"],
      });
      expect(rule.id).toMatch(
        /^consent\.(eu|gb)\.(cookie-policy-findability|consent-interface-review)$/,
      );
    }
    const result = evaluateConsentCatalog(input(), index);
    expect(result.evaluationRun.catalogVersion).toBe("1.2.0");
    expect(result.rules.map((rule) => rule.id).sort()).toEqual([
      "consent.eu.consent-interface-review",
      "consent.eu.cookie-policy-findability",
      "consent.gb.consent-interface-review",
      "consent.gb.cookie-policy-findability",
      "document.eu.contact-privacy-access",
      "document.eu.privacy-discovery",
      "document.gb.contact-privacy-access",
      "document.gb.privacy-discovery",
      "transport.final-https",
      "transport.hsts-presence",
      "transport.no-downgrade",
      "transport.tls-connection",
    ]);
  });
  it("separates official norm and guidance sources with fixed review dates, never invented technical references", () => {
    expect(CONSENT_SOURCE_REVIEW_DATE).toBe("2026-09-20");
    for (const rule of consentRuleMetadata) {
      expect(rule.normativeSources.length).toBeGreaterThanOrEqual(2);
      for (const source of rule.normativeSources) {
        expect(source).toMatchObject({ reviewedOn: CONSENT_SOURCE_REVIEW_DATE });
        expect(["regulation", "regulator_guidance"]).toContain(source.kind);
        expect(source.url).toMatch(/^https:\/\//);
      }
      const titles = rule.normativeSources.map((source) => source.title).join(" ");
      if (rule.jurisdiction.code === "EU") {
        expect(titles).toContain("Regolamento (UE) 2016/679");
        expect(titles).toContain("Direttiva 2002/58/CE");
        expect(titles).toContain("Guidelines 05/2020");
      } else {
        expect(titles).toContain("2003");
        expect(titles).toContain("Cookies and similar technologies");
      }
    }
  });
  it("keeps historical technical and documentary evaluations unchanged inside the additive catalog", () => {
    const previous = evaluateCatalog(input());
    const documentary = evaluateDocumentCatalog(input(), index);
    const additive = evaluateConsentCatalog(input(), index);
    expect(additive.evaluationRun.catalogVersion).toBe("1.2.0");
    expect(additive.evaluationRun.engineVersion).toBe(previous.evaluationRun.engineVersion);
    expect(additive.evaluations.filter((item) => item.ruleId.startsWith("transport."))).toEqual(
      previous.evaluations,
    );
    expect(additive.evaluations.filter((item) => item.ruleId.startsWith("document."))).toEqual(
      documentary.evaluations.filter((item) => item.ruleId.startsWith("document.")),
    );
    expect(evaluateConsentCatalog(input(), index)).toEqual(additive);
  });
  it("applies consent rules only through the existing seat and market registry", () => {
    const applicable = evaluateConsentCatalog(
      input("IT", [{ kind: "country", countryCode: "IT" }]),
      index,
    );
    const decisions = applicable.evaluationRun.applicability;
    expect(
      decisions.find((item) => item.ruleId === "consent.eu.cookie-policy-findability"),
    ).toMatchObject({
      status: "applicable",
      reason: "operator",
    });
    expect(
      decisions.find((item) => item.ruleId === "consent.gb.cookie-policy-findability"),
    ).toMatchObject({
      status: "not_applicable",
      reason: "outside_scope",
    });
    expect(
      applicable.evaluations.find((item) => item.ruleId === "consent.gb.consent-interface-review"),
    ).toMatchObject({
      outcome: "not_applicable",
      risk: null,
      requiresHumanReview: false,
    });
  });
  it("selects GB rules through a declared target market and expands worldwide with the warning", () => {
    const gb = evaluateConsentCatalog(input("IT", [{ kind: "country", countryCode: "GB" }]), index);
    const decisions = gb.evaluationRun.applicability;
    expect(
      decisions.find((item) => item.ruleId === "consent.gb.cookie-policy-findability"),
    ).toMatchObject({
      status: "applicable",
      reason: "target_market",
    });
    const worldwide = evaluateConsentCatalog(input("IT", [{ kind: "worldwide" }]), index);
    expect(
      worldwide.evaluationRun.applicability.filter((item) => item.ruleId.startsWith("consent.")),
    ).toHaveLength(4);
    expect(
      worldwide.evaluationRun.applicability
        .filter((item) => item.ruleId.startsWith("consent."))
        .every((item) => item.status === "applicable" && item.reason === "worldwide"),
    ).toBe(true);
    expect(worldwide.evaluationRun.coverageWarnings).toContain(
      "Worldwide expands supported scopes only; other jurisdictions require manual review.",
    );
  });
  it("requires human review when declared jurisdictions cannot be resolved", () => {
    const unsupported = evaluateConsentCatalog(
      input("US", [{ kind: "country", countryCode: "US" }]),
      index,
    );
    expect(
      unsupported.evaluationRun.applicability
        .filter((item) => item.ruleId.startsWith("consent."))
        .every((item) => item.status === "unknown" && item.reason === "unsupported_scope"),
    ).toBe(true);
    expect(
      unsupported.evaluations
        .filter((item) => item.ruleId.startsWith("consent."))
        .every((item) => item.outcome === "manual_review_required" && item.requiresHumanReview),
    ).toBe(true);
  });
  it("reuses the locked technical catalog rules without mutating them", () => {
    expect(technicalCatalog.version).toBe("1.0.0");
    expect(technicalCatalog.rules).toHaveLength(4);
  });
});
