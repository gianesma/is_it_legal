import { describe, expect, it } from "vitest";
import { canAccessScan, scanClaimRequestSchema, scanPrincipalSchema } from "./scan-ownership.js";
import type { ScanPrincipal } from "./scan-ownership.js";

const scope = "a".repeat(64);
const otherScope = "b".repeat(64);
const anonymous: ScanPrincipal = { kind: "anonymous", clientScopeHash: scope };
const account: ScanPrincipal = { kind: "account", accountId: "account-1" };
const otherAccount: ScanPrincipal = { kind: "account", accountId: "account-2" };

describe("discriminated scan principal", () => {
  it("accepts exactly an anonymous scope or an internal account identifier", () => {
    expect(scanPrincipalSchema.parse(anonymous)).toEqual(anonymous);
    expect(scanPrincipalSchema.parse(account)).toEqual(account);
    for (const value of [
      { kind: "anonymous" },
      { kind: "account" },
      { kind: "anonymous", accountId: "account-1" },
      { kind: "account", clientScopeHash: scope },
      { kind: "anonymous", clientScopeHash: scope, accountId: "account-1" },
      { kind: "user", accountId: "account-1" },
      {},
      null,
      "account-1",
      { kind: "anonymous", clientScopeHash: "not-a-hash" },
      { kind: "account", accountId: "bad id" },
    ])
      expect(scanPrincipalSchema.safeParse(value).success).toBe(false);
  });
  it("accepts a claim request only with a scan, a scope and an internal account", () => {
    expect(
      scanClaimRequestSchema.parse({ scanId: "scan-1", clientScopeHash: scope, accountId: "a-1" }),
    ).toEqual({ scanId: "scan-1", clientScopeHash: scope, accountId: "a-1" });
    for (const value of [
      { scanId: "scan-1", clientScopeHash: scope },
      { scanId: "scan-1", accountId: "a-1" },
      { scanId: "scan-1", clientScopeHash: scope, accountId: "a-1", provider: "oidc" },
      { scanId: "", clientScopeHash: scope, accountId: "a-1" },
      { scanId: "scan-1", clientScopeHash: scope.toUpperCase(), accountId: "a-1" },
    ])
      expect(scanClaimRequestSchema.safeParse(value).success).toBe(false);
  });
});

describe("centralized scan ownership policy", () => {
  it("lets an anonymous principal reach exactly its own unclaimed scope", () => {
    expect(canAccessScan(anonymous, { clientScopeHash: scope })).toBe(true);
    expect(canAccessScan(anonymous, { clientScopeHash: otherScope })).toBe(false);
    // A legacy row has no scope, so no anonymous principal owns it.
    expect(canAccessScan(anonymous, {})).toBe(false);
    expect(canAccessScan({ kind: "anonymous", clientScopeHash: otherScope }, {})).toBe(false);
  });
  it("denies anonymous access as soon as the scan is claimed", () => {
    // The claiming scope itself loses anonymous access: the account owns the scan now.
    expect(canAccessScan(anonymous, { clientScopeHash: scope, accountId: "account-1" })).toBe(
      false,
    );
    expect(
      canAccessScan(
        { kind: "anonymous", clientScopeHash: otherScope },
        { clientScopeHash: otherScope, accountId: "account-2" },
      ),
    ).toBe(false);
  });
  it("lets the owning account reach its own scans in every lifecycle state", () => {
    for (const ownership of [
      { clientScopeHash: scope, accountId: "account-1" },
      { clientScopeHash: otherScope, accountId: "account-1" },
      { accountId: "account-1" },
    ])
      expect(canAccessScan(account, ownership)).toBe(true);
  });
  it("never lets another account or an unscoped job through", () => {
    expect(canAccessScan(otherAccount, { clientScopeHash: scope, accountId: "account-1" })).toBe(
      false,
    );
    expect(canAccessScan(account, { clientScopeHash: scope })).toBe(false);
    expect(canAccessScan(account, {})).toBe(false);
    // A missing scope never matches a missing account either.
    expect(canAccessScan({ kind: "anonymous", clientScopeHash: otherScope }, {})).toBe(false);
  });
});
