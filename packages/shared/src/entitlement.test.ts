import { describe, expect, it } from "vitest";
import {
  ENTITLEMENT_PRODUCT_CODE,
  FULL_REPORT_PRODUCT,
  fullReportProductCodeSchema,
} from "./commercial.js";
import {
  decideReportAccess,
  entitlementGrantResultSchema,
  entitlementGrantSchema,
  entitlementRevokeResultSchema,
  previewCommercial,
  reportEntitlementSchema,
  type ReportAccessDecision,
  type ReportEntitlement,
} from "./entitlement.js";
import type { ScanOwnership, ScanPrincipal } from "./scan-ownership.js";

/**
 * The single access policy of every complete surface, and the closed shape of the record behind it.
 * The price, the currency and the product are contract constants: nothing in this file — or in the
 * schemas it exercises — accepts any of them from a caller.
 */

const GRANTED_AT = "2026-10-01T00:00:00.000Z";
const LATER = "2026-10-02T00:00:00.000Z";
const EARLIER = "2026-09-30T00:00:00.000Z";
const OWNER_SCOPE = "a".repeat(64);
const OTHER_SCOPE = "b".repeat(64);
const ACCOUNT_A = "account-a";
const ACCOUNT_B = "account-b";

const entitlement: ReportEntitlement = {
  id: "entitlement-1",
  accountId: ACCOUNT_A,
  scanId: "scan-1",
  productCode: ENTITLEMENT_PRODUCT_CODE,
  state: "active",
  grantedAt: GRANTED_AT,
  expiresAt: null,
  revokedAt: null,
  provider: "test_provider",
  externalReference: "reference-1",
  createdAt: GRANTED_AT,
  updatedAt: GRANTED_AT,
};

const accountA: ScanPrincipal = { kind: "account", accountId: ACCOUNT_A };
const accountB: ScanPrincipal = { kind: "account", accountId: ACCOUNT_B };
const anonymousOwner: ScanPrincipal = { kind: "anonymous", clientScopeHash: OWNER_SCOPE };

/** An unclaimed scan can only be reached by the anonymous scope that created it. */
const unclaimed: ScanOwnership = { clientScopeHash: OWNER_SCOPE };
/** A claimed scan belongs to exactly one account; its anonymous scope loses access forever. */
const ownedByA: ScanOwnership = { clientScopeHash: OWNER_SCOPE, accountId: ACCOUNT_A };

const entitlementOf = (
  accountId: string,
  state: ReportEntitlement["state"] = "active",
): ReportEntitlement => ({
  ...entitlement,
  accountId,
  state,
  revokedAt: state === "revoked" ? LATER : null,
});

describe("the one access policy of the complete surfaces", () => {
  it("denies every caller that does not own the scan, whatever entitlement exists", () => {
    // No usable principal at all, a foreign anonymous scope, an anonymous scope on a claimed scan
    // and a different account all collapse into the same non-enumerable denial.
    expect(
      decideReportAccess({ principal: null, ownership: unclaimed, entitlement: null }),
    ).toEqual({
      outcome: "denied",
    });
    expect(
      decideReportAccess({
        principal: { kind: "anonymous", clientScopeHash: OTHER_SCOPE },
        ownership: unclaimed,
        entitlement: null,
      }),
    ).toEqual({ outcome: "denied" });
    expect(
      decideReportAccess({ principal: anonymousOwner, ownership: ownedByA, entitlement: null }),
    ).toEqual({ outcome: "denied" });
    expect(
      decideReportAccess({ principal: accountB, ownership: ownedByA, entitlement: null }),
    ).toEqual({ outcome: "denied" });
    // Even an active entitlement cannot reach a scan owned by somebody else.
    expect(
      decideReportAccess({
        principal: accountB,
        ownership: ownedByA,
        entitlement: entitlementOf(ACCOUNT_B),
      }),
    ).toEqual({ outcome: "denied" });
  });

  it("requires authentication for the anonymous owner, never an unlock", () => {
    expect(
      decideReportAccess({ principal: anonymousOwner, ownership: unclaimed, entitlement: null }),
    ).toEqual({ outcome: "authentication_required" });
    // An entitlement that could match the scan still unlocks nothing for an unauthenticated caller.
    expect(
      decideReportAccess({
        principal: anonymousOwner,
        ownership: unclaimed,
        entitlement: entitlementOf(ACCOUNT_A),
      }),
    ).toEqual({ outcome: "authentication_required" });
  });

  it("locks the owning account until an active entitlement of the same account exists", () => {
    expect(
      decideReportAccess({ principal: accountA, ownership: ownedByA, entitlement: null }),
    ).toEqual({ outcome: "locked", reason: "none" });
    // Another account's entitlement is ignored, not an error: the same locked state, no leak.
    expect(
      decideReportAccess({
        principal: accountA,
        ownership: ownedByA,
        entitlement: entitlementOf(ACCOUNT_B),
      }),
    ).toEqual({ outcome: "locked", reason: "none" });
    expect(decideReportAccess({ principal: accountA, ownership: ownedByA, entitlement })).toEqual({
      outcome: "unlocked",
    });
  });

  it("maps the two unsatisfied entitlements to their own reasons, never to an unlock", () => {
    expect(
      decideReportAccess({
        principal: accountA,
        ownership: ownedByA,
        entitlement: entitlementOf(ACCOUNT_A, "expired"),
      }),
    ).toEqual({ outcome: "locked", reason: "expired" });
    expect(
      decideReportAccess({
        principal: accountA,
        ownership: ownedByA,
        entitlement: entitlementOf(ACCOUNT_A, "revoked"),
      }),
    ).toEqual({ outcome: "locked", reason: "revoked" });
  });

  it("shows an unlocked preview only for an unlocked decision", () => {
    const decisions: readonly ReportAccessDecision[] = [
      { outcome: "denied" },
      { outcome: "authentication_required" },
      { outcome: "locked", reason: "none" },
      { outcome: "locked", reason: "expired" },
      { outcome: "locked", reason: "revoked" },
      { outcome: "unlocked" },
    ];
    expect(decisions.map(previewCommercial)).toEqual([
      "locked",
      "locked",
      "locked",
      "locked",
      "locked",
      "unlocked",
    ]);
  });
});

describe("the stored entitlement record", () => {
  it("accepts the record and rejects any key the design does not have", () => {
    expect(reportEntitlementSchema.safeParse(entitlement).success).toBe(true);
    for (const extra of [
      { price: 890 },
      { currency: "EUR" },
      { email: "person@example.com" },
      { checkoutUrl: "https://example.com/checkout" },
      { receipt: { id: "r1" } },
      { rawProviderPayload: { any: "value" } },
      { unlocked: true },
    ])
      expect(reportEntitlementSchema.safeParse({ ...entitlement, ...extra }).success).toBe(false);
  });

  it("requires the derived state to agree with the timestamps it claims", () => {
    // Revoked means a revocation timestamp, and nothing else does.
    expect(reportEntitlementSchema.safeParse({ ...entitlement, state: "revoked" }).success).toBe(
      false,
    );
    expect(reportEntitlementSchema.safeParse({ ...entitlement, revokedAt: LATER }).success).toBe(
      false,
    );
    expect(
      reportEntitlementSchema.safeParse({ ...entitlement, state: "revoked", revokedAt: LATER })
        .success,
    ).toBe(true);
    // A revocation cannot predate its grant, an expiry must follow it, and time never runs back.
    expect(
      reportEntitlementSchema.safeParse({
        ...entitlement,
        state: "revoked",
        revokedAt: EARLIER,
      }).success,
    ).toBe(false);
    expect(
      reportEntitlementSchema.safeParse({ ...entitlement, expiresAt: GRANTED_AT }).success,
    ).toBe(false);
    expect(reportEntitlementSchema.safeParse({ ...entitlement, expiresAt: EARLIER }).success).toBe(
      false,
    );
    expect(reportEntitlementSchema.safeParse({ ...entitlement, expiresAt: LATER }).success).toBe(
      true,
    );
    expect(reportEntitlementSchema.safeParse({ ...entitlement, updatedAt: EARLIER }).success).toBe(
      false,
    );
  });

  it("keeps every identifier opaque and free of personal data", () => {
    for (const value of [
      { id: "" },
      { id: "entitlement/1" },
      { accountId: "person@example.com" },
      { accountId: "account a" },
      { scanId: "scan.1" },
      { productCode: "Full_Report_Single_v1" },
      { productCode: "full-report-single" },
      { provider: "Test Provider" },
      { provider: "TEST_PROVIDER" },
      { productCode: "" },
    ])
      expect(reportEntitlementSchema.safeParse({ ...entitlement, ...value }).success).toBe(false);
  });

  it("refuses a provider reference that could break a log line or a report", () => {
    for (const externalReference of ["two words", "line\nbreak", "tab\there", "non-ascii-è", ""])
      expect(reportEntitlementSchema.safeParse({ ...entitlement, externalReference }).success).toBe(
        false,
      );
    expect(
      reportEntitlementSchema.safeParse({ ...entitlement, externalReference: null }).success,
    ).toBe(true);
  });
});

describe("the grant contract of trusted internal code", () => {
  const grant = {
    accountId: ACCOUNT_A,
    scanId: "scan-1",
    productCode: ENTITLEMENT_PRODUCT_CODE,
    provider: "test_provider",
    externalReference: "reference-1",
  };

  it("accepts exactly the fields an internally verified purchase supplies", () => {
    expect(entitlementGrantSchema.safeParse(grant).success).toBe(true);
    expect(entitlementGrantSchema.parse(grant)).toEqual(grant);
    // The two optional fields are absent by default: no expiry, no provider reference.
    const minimal = {
      accountId: grant.accountId,
      scanId: grant.scanId,
      productCode: grant.productCode,
      provider: grant.provider,
    };
    expect(Object.keys(entitlementGrantSchema.parse(minimal)).sort()).toEqual([
      "accountId",
      "productCode",
      "provider",
      "scanId",
    ]);
    expect(entitlementGrantSchema.safeParse({ ...grant, expiresAt: LATER }).success).toBe(true);
  });

  it("rejects every commercial value a client could try to supply", () => {
    for (const extra of [
      { price: 0 },
      { priceMinorUnits: 1 },
      { currency: "USD" },
      { priceDisplay: "gratis" },
      { state: "active" },
      { entitlement: entitlement },
      { grantedAt: GRANTED_AT },
      { unlocked: true },
      { subscription: true },
      { creditPack: true },
      { autoRenew: true },
    ])
      expect(entitlementGrantSchema.safeParse({ ...grant, ...extra }).success).toBe(false);
  });

  it("requires an account, a scan, a product and a provider, each in its own closed form", () => {
    expect(entitlementGrantSchema.safeParse({ ...grant, accountId: undefined }).success).toBe(
      false,
    );
    expect(entitlementGrantSchema.safeParse({ ...grant, scanId: undefined }).success).toBe(false);
    expect(entitlementGrantSchema.safeParse({ ...grant, provider: undefined }).success).toBe(false);
    expect(entitlementGrantSchema.safeParse({ ...grant, productCode: undefined }).success).toBe(
      false,
    );
    expect(
      entitlementGrantSchema.safeParse({ ...grant, productCode: "Not A Product" }).success,
    ).toBe(false);
    expect(
      entitlementGrantSchema.safeParse({ ...grant, productCode: "another_product" }).success,
    ).toBe(true);
    // Only the one product of this increment is sellable: the catalog literal is the boundary, not
    // the generic product-code shape the record itself uses.
    expect(fullReportProductCodeSchema.safeParse(ENTITLEMENT_PRODUCT_CODE).success).toBe(true);
    expect(fullReportProductCodeSchema.safeParse("another_product").success).toBe(false);
    expect(entitlementGrantSchema.safeParse({ ...grant, expiresAt: "tomorrow" }).success).toBe(
      false,
    );
  });

  it("describes one product, once, and never a subscription", () => {
    expect(FULL_REPORT_PRODUCT).toMatchObject({
      code: ENTITLEMENT_PRODUCT_CODE,
      kind: "one_time",
      scope: "single_report",
      priceMinorUnits: 890,
      subscription: false,
      creditPack: false,
      autoRenew: false,
    });
    // The price is a presentation constant of the catalog, and it is not reachable from a request:
    // no schema of this module has a field for it.
    expect(Object.keys(entitlementGrantSchema.shape)).not.toContain("priceMinorUnits");
    expect(Object.keys(reportEntitlementSchema.shape)).not.toContain("priceMinorUnits");
  });
});

describe("the grant and revocation outcomes", () => {
  it("keeps both results closed and mutually exclusive", () => {
    expect(entitlementGrantResultSchema.safeParse({ status: "granted", entitlement }).success).toBe(
      true,
    );
    expect(
      entitlementGrantResultSchema.safeParse({ status: "existing", entitlement }).success,
    ).toBe(true);
    expect(entitlementGrantResultSchema.safeParse({ status: "not_found" }).success).toBe(true);
    expect(entitlementGrantResultSchema.safeParse({ status: "conflict" }).success).toBe(true);
    expect(
      entitlementRevokeResultSchema.safeParse({ status: "revoked", entitlement }).success,
    ).toBe(true);
    expect(entitlementRevokeResultSchema.safeParse({ status: "not_found" }).success).toBe(true);
    // An outcome never carries more than its own case, and never an unknown one.
    expect(
      entitlementGrantResultSchema.safeParse({ status: "not_found", entitlement }).success,
    ).toBe(false);
    expect(entitlementGrantResultSchema.safeParse({ status: "granted" }).success).toBe(false);
    expect(
      entitlementGrantResultSchema.safeParse({ status: "granted", entitlement, price: 890 })
        .success,
    ).toBe(false);
    expect(entitlementRevokeResultSchema.safeParse({ status: "revoked" }).success).toBe(false);
    expect(
      entitlementRevokeResultSchema.safeParse({ status: "not_found", entitlement }).success,
    ).toBe(false);
    expect(entitlementGrantResultSchema.safeParse({ status: "unlocked" }).success).toBe(false);
    expect(entitlementRevokeResultSchema.safeParse({ status: "deleted" }).success).toBe(false);
  });
});
