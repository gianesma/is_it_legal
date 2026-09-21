import { describe, expect, it } from "vitest";
import { buildReportViewModel, filterCards, PRESENTATION_OUTCOMES } from "./report-view";
import { buildPreviewResource } from "./preview-fixture";

describe("development-only report preview fixture", () => {
  it("is a valid public resource with the expected aggregate shape", () => {
    const resource = buildPreviewResource();
    expect(resource.status).toBe("partial");
    expect(resource.catalogVersion).toBe("1.4.0");
    const model = buildReportViewModel(resource);
    expect(model?.counts).toEqual({
      potential_concern: 5,
      technical_error: 0,
      manual_review_required: 4,
      inconclusive: 0,
      no_concern_observed: 10,
      not_applicable: 2,
    });
    // The exclusive presentation categories sum to the displayed controls, so the preview
    // shows the corrected "Senza rilievi" (4) instead of the raw catalog bucket (10).
    if (!model) throw new Error("Missing view-model");
    expect(model.presentationCounts).toEqual({
      potential_concern: 5,
      technical_error: 0,
      manual_review_required: 4,
      inconclusive: 0,
      not_observed_static: 6,
      no_concern_observed: 4,
      not_applicable: 2,
    });
    expect(
      PRESENTATION_OUTCOMES.reduce((total, key) => total + model.presentationCounts[key], 0),
    ).toBe(model.orderedCards.length);
    for (const key of PRESENTATION_OUTCOMES)
      expect(filterCards(model.orderedCards, key)).toHaveLength(model.presentationCounts[key]);
    expect(model.hostname).toBe("detexify.kirelabs.org");
    expect(model.coverage.partialEvidence).toBe(true);
  });

  it("carries the real structured jurisdiction of every row, GB included", () => {
    const model = buildReportViewModel(buildPreviewResource());
    const of = (ruleId: string) =>
      model?.orderedCards.find((card) => card.ruleId === ruleId)?.jurisdiction;
    expect(of("document.gb.contact-privacy-access")).toBe("Regno Unito");
    expect(of("document.gb.privacy-discovery")).toBe("Regno Unito");
    expect(of("consent.gb.consent-interface-review")).toBe("Regno Unito");
    expect(of("document.eu.privacy-discovery")).toBe("Unione europea");
    expect(of("transport.final-https")).toBe("Baseline tecnica globale");
  });

  it("carries no internal identifiers, credentials or raw internals", () => {
    const serialized = JSON.stringify(buildPreviewResource());
    for (const forbidden of [
      "ownershipToken",
      "ownership_token",
      "leaseExpiresAt",
      "lease_expires_at",
      "idempotencyKey",
      "clientScopeHash",
      "password",
    ])
      expect(serialized).not.toContain(forbidden);
    // The synthetic evidence stays free of raw content beyond the redacted public shape.
    expect(serialized).toContain("Osservazione di anteprima");
  });

  it("renders every known limitation as a localized semantic entry", () => {
    const model = buildReportViewModel(buildPreviewResource());
    expect(model?.limitations.length).toBeGreaterThanOrEqual(9);
    expect(model?.unknownLimitations).toEqual([]);
    expect(model?.limitations.some((item) => item.key === "worldwide_scope")).toBe(true);
  });
});
