import { describe, expect, it } from "vitest";
import { catalogRuleSchema, siteEvidenceIndexSchema } from "@site-compliance/shared";
import {
  documentRuleMetadata,
  DOCUMENT_CATALOG_VERSION,
  DOCUMENT_SOURCE_REVIEW_DATE,
  evaluateDocumentCatalog,
} from "./documents.js";
import { technicalCatalog, evaluateCatalog } from "./index.js";

const time = "2026-09-19T00:00:00Z";
const index = siteEvidenceIndexSchema.parse({
  categories: ["privacy", "cookie", "legal", "terms", "contact"].map((category) => ({
    category,
    status: "not_observed",
    preferred: null,
    alternatives: [],
  })),
  limitations: [],
  ignoredEvidenceCount: 0,
});
const input = {
  job: {
    id: "test",
    status: "partial" as const,
    createdAt: time,
    startedAt: time,
    finishedAt: time,
    request: {
      url: "https://example.com/",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "worldwide" as const }],
    },
  },
  evidence: [],
  evaluatedAt: time,
};

describe("documentary publication metadata and compatibility", () => {
  it("publishes four versioned active rules, with no speculative cookie rule", () => {
    expect(DOCUMENT_CATALOG_VERSION).toBe("1.1.0");
    expect(documentRuleMetadata).toHaveLength(4);
    for (const rule of documentRuleMetadata) {
      expect(catalogRuleSchema.parse(rule)).toEqual(rule);
      expect(rule).toMatchObject({
        version: "1.0.0",
        status: "active",
        category: "documentary_baseline",
        validFrom: "2026-09-19",
        scope: { basis: "either" },
      });
      expect(rule.id).toMatch(/^document\.(eu|gb)\.(privacy-discovery|contact-privacy-access)$/);
    }
  });
  it("stores separate verified EU and GB sources and fixed review dates", () => {
    expect(DOCUMENT_SOURCE_REVIEW_DATE).toBe("2026-09-19");
    for (const rule of documentRuleMetadata) {
      const source = rule.normativeSources[0];
      expect(source).toMatchObject({ reviewedOn: "2026-09-19", retrievedAt: time });
      if (rule.jurisdiction.code === "EU") {
        expect(source).toMatchObject({
          kind: "regulation",
          url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
        });
        expect(source?.reference).toContain("12 e 13");
      } else {
        expect(source).toMatchObject({
          kind: "regulator_guidance",
          title: "ICO: Right to be informed",
          url: "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/",
        });
        expect(source?.reference).toContain("revisione");
      }
    }
  });
  it("requires explicitly classified reviewed documentary sources without weakening technical validation", () => {
    const documentary = documentRuleMetadata[0];
    const technical = technicalCatalog.rules[0]?.metadata;
    if (!documentary || !technical) throw new Error("Missing fixture metadata");
    expect(
      catalogRuleSchema.safeParse({ ...documentary, normativeSources: technical.normativeSources })
        .success,
    ).toBe(false);
    expect(
      catalogRuleSchema.safeParse({ ...technical, normativeSources: documentary.normativeSources })
        .success,
    ).toBe(false);
    expect(
      catalogRuleSchema.safeParse({
        ...documentary,
        normativeSources: documentary.normativeSources.map((source) => ({
          ...source,
          reviewedOn: undefined,
        })),
      }).success,
    ).toBe(false);
  });
  it("keeps the historical engine/catalog API and technical evaluations unchanged", () => {
    const previous = evaluateCatalog(input);
    const current = evaluateDocumentCatalog(input, index);
    expect(previous.evaluationRun.catalogVersion).toBe("1.0.0");
    expect(current.evaluationRun.catalogVersion).toBe("1.1.0");
    expect(current.evaluationRun.engineVersion).toBe(previous.evaluationRun.engineVersion);
    expect(current.evaluations.filter((item) => item.ruleId.startsWith("transport."))).toEqual(
      previous.evaluations,
    );
    expect(evaluateDocumentCatalog(input, index)).toEqual(current);
  });
  it("validates the derived index contract rather than accepting duplicated categories", () => {
    expect(() =>
      evaluateDocumentCatalog(input, {
        ...index,
        categories: [...index.categories, ...index.categories],
      }),
    ).toThrow();
  });
});
