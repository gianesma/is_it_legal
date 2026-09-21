import { describe, expect, it } from "vitest";
import {
  businessEvidenceIndexSchema,
  catalogRuleSchema,
  contactFormEvidenceIndexSchema,
  siteEvidenceIndexSchema,
} from "@site-compliance/shared";
import {
  CONTACT_FORM_CATALOG_VERSION,
  CONTACT_FORM_SOURCE_REVIEW_DATE,
  contactFormRuleMetadata,
  contactFormSendConfigurationRuleMetadata,
  evaluateContactFormCatalog,
} from "./contact-form.js";
import { evaluateBusinessCatalog } from "./business.js";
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
const contactIndex = contactFormEvidenceIndexSchema.parse({
  categories: [
    "contact",
    "support",
    "excluded",
    "privacy_reference",
    "terms_reference",
    "anti_automation",
  ].map((category) => ({
    category,
    status: "not_observed" as const,
    preferred: null,
    alternatives: [],
  })),
  pages: [],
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

describe("contact-form publication metadata and additive catalog 1.4.0", () => {
  it("publishes four versioned UE27/GB rules and one shared global technical rule, alongside the locked sixteen", () => {
    expect(CONTACT_FORM_CATALOG_VERSION).toBe("1.4.0");
    expect(contactFormRuleMetadata).toHaveLength(4);
    for (const rule of contactFormRuleMetadata) {
      expect(catalogRuleSchema.parse(rule)).toEqual(rule);
      expect(rule).toMatchObject({
        version: "1.0.0",
        status: "active",
        category: "documentary_baseline",
        validFrom: "2026-09-21",
        scope: { basis: "either" },
        checkMode: "automatic",
      });
      expect(rule.id).toMatch(/^contact-form\.(eu|gb)\.(privacy-findability|marketing-review)$/);
      expect(rule.requiredData.join(" ")).toContain("html-contact-form@1.0.0");
    }
    expect(catalogRuleSchema.parse(contactFormSendConfigurationRuleMetadata)).toEqual(
      contactFormSendConfigurationRuleMetadata,
    );
    expect(contactFormSendConfigurationRuleMetadata).toMatchObject({
      id: "contact-form.send-configuration",
      category: "technical_baseline",
      scope: { kind: "global" },
      jurisdiction: { code: "GLOBAL" },
      requiredEvidenceKinds: ["form"],
    });
    const result = evaluateContactFormCatalog(input(), index, businessIndex, contactIndex);
    expect(result.evaluationRun.catalogVersion).toBe("1.4.0");
    expect(result.rules).toHaveLength(21);
  });
  it("cites only verifiable official texts with the limited scope stated, and fixed review dates", () => {
    expect(CONTACT_FORM_SOURCE_REVIEW_DATE).toBe("2026-09-21");
    for (const rule of contactFormRuleMetadata) {
      for (const source of rule.normativeSources)
        expect(source).toMatchObject({ reviewedOn: CONTACT_FORM_SOURCE_REVIEW_DATE });
      const urls = rule.normativeSources.map((source) => source.url);
      if (rule.jurisdiction.code === "EU")
        expect(urls).toEqual(
          expect.arrayContaining(["https://eur-lex.europa.eu/eli/reg/2016/679/oj"]),
        );
      else if (rule.id.endsWith("marketing-review"))
        expect(urls).toEqual(
          expect.arrayContaining(["https://www.legislation.gov.uk/uksi/2003/2426/contents"]),
        );
      else {
        expect(urls).toEqual(
          expect.arrayContaining([
            "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/",
          ]),
        );
        expect(rule.normativeSources[0]?.kind).toBe("regulator_guidance");
      }
    }
    const technical = contactFormSendConfigurationRuleMetadata.normativeSources[0];
    expect(technical).toMatchObject({
      kind: "technical_reference",
      title: "RFC 9110: HTTP Semantics",
      url: "https://www.rfc-editor.org/rfc/rfc9110.html",
    });
    expect(technical?.reference).toContain("9.2.1");
  });
  it("keeps historical technical, documentary, consent and business evaluations unchanged inside the additive catalog", () => {
    const previous = evaluateCatalog(input());
    const documentary = evaluateDocumentCatalog(input(), index);
    const consent = evaluateConsentCatalog(input(), index);
    const business = evaluateBusinessCatalog(input(), index, businessIndex);
    const additive = evaluateContactFormCatalog(input(), index, businessIndex, contactIndex);
    expect(additive.evaluationRun.catalogVersion).toBe("1.4.0");
    expect(additive.evaluations.filter((item) => item.ruleId.startsWith("transport."))).toEqual(
      previous.evaluations,
    );
    expect(additive.evaluations.filter((item) => item.ruleId.startsWith("document."))).toEqual(
      documentary.evaluations.filter((item) => item.ruleId.startsWith("document.")),
    );
    expect(additive.evaluations.filter((item) => item.ruleId.startsWith("consent."))).toEqual(
      consent.evaluations.filter((item) => item.ruleId.startsWith("consent.")),
    );
    expect(additive.evaluations.filter((item) => item.ruleId.startsWith("business."))).toEqual(
      business.evaluations.filter((item) => item.ruleId.startsWith("business.")),
    );
    expect(evaluateContactFormCatalog(input(), index, businessIndex, contactIndex)).toEqual(
      additive,
    );
  });
  it("applies contact-form rules through the existing seat and market registry", () => {
    const decisions = evaluateContactFormCatalog(
      input("IT", [{ kind: "country", countryCode: "IT" }]),
      index,
      businessIndex,
      contactIndex,
    ).evaluationRun.applicability;
    expect(
      decisions.find((item) => item.ruleId === "contact-form.eu.privacy-findability"),
    ).toMatchObject({
      status: "applicable",
      reason: "operator",
    });
    expect(
      decisions.find((item) => item.ruleId === "contact-form.gb.marketing-review"),
    ).toMatchObject({
      status: "not_applicable",
      reason: "outside_scope",
    });
    // A target market alone selects the rule for review, never as certain applicability.
    const gbMarket = evaluateContactFormCatalog(
      input("IT", [{ kind: "country", countryCode: "GB" }]),
      index,
      businessIndex,
      contactIndex,
    );
    expect(
      gbMarket.evaluationRun.applicability.find(
        (item) => item.ruleId === "contact-form.gb.marketing-review",
      ),
    ).toMatchObject({ status: "applicable", reason: "target_market" });
    // Worldwide selects supported scopes with the warning; the global technical rule always applies.
    const worldwide = evaluateContactFormCatalog(
      input("IT", [{ kind: "worldwide" }]),
      index,
      businessIndex,
      contactIndex,
    );
    expect(
      worldwide.evaluationRun.applicability
        .filter((item) => item.ruleId.startsWith("contact-form."))
        .filter((item) => !item.ruleId.endsWith("send-configuration"))
        .every((item) => item.status === "applicable" && item.reason === "worldwide"),
    ).toBe(true);
    expect(
      worldwide.evaluationRun.applicability.find(
        (item) => item.ruleId === "contact-form.send-configuration",
      ),
    ).toMatchObject({ status: "applicable", reason: "global" });
    expect(worldwide.evaluationRun.coverageWarnings).toContain(
      "Worldwide expands supported scopes only; other jurisdictions require manual review.",
    );
  });
  it("requires human review when declared jurisdictions cannot be resolved", () => {
    const unsupported = evaluateContactFormCatalog(
      input("US", [{ kind: "country", countryCode: "US" }]),
      index,
      businessIndex,
      contactIndex,
    );
    expect(
      unsupported.evaluationRun.applicability
        .filter((item) => item.ruleId.startsWith("contact-form."))
        .filter((item) => !item.ruleId.endsWith("send-configuration"))
        .every((item) => item.status === "unknown" && item.reason === "unsupported_scope"),
    ).toBe(true);
    expect(
      unsupported.evaluations
        .filter((item) => item.ruleId.startsWith("contact-form."))
        .filter((item) => !item.ruleId.endsWith("send-configuration"))
        .every((item) => item.outcome === "manual_review_required" && item.requiresHumanReview),
    ).toBe(true);
  });
  it("reuses the locked technical catalog rules without mutating them", () => {
    expect(technicalCatalog.version).toBe("1.0.0");
    expect(technicalCatalog.rules).toHaveLength(4);
  });
});
