import { describe, expect, it } from "vitest";
import {
  accountIdSchema,
  accountLookupSchema,
  accountResolutionSchema,
  authProviderSchema,
  authSubjectSchema,
  externalIdentitySchema,
  scanClaimOutcomeSchema,
} from "./account.js";

describe("provider-neutral account contracts", () => {
  it("accepts only opaque internal account identifiers", () => {
    for (const value of ["a", "account-1", "A_0-z", "x".repeat(120)])
      expect(accountIdSchema.parse(value)).toBe(value);
    for (const value of ["", "x".repeat(121), "has space", "a@b", "id\n", "../etc", "café"])
      expect(accountIdSchema.safeParse(value).success).toBe(false);
  });
  it("accepts only lowercase, stable provider keys and ASCII subjects", () => {
    for (const value of ["oidc", "google", "a", "paddle-classic", "x".repeat(32)])
      expect(authProviderSchema.parse(value)).toBe(value);
    for (const value of ["", "OIDC", "-leading", "x".repeat(33), "a b", "with/slash"])
      expect(authProviderSchema.safeParse(value).success).toBe(false);
    for (const value of ["1", "subject-1", "x".repeat(255), "!~", "a*&^%"])
      expect(authSubjectSchema.parse(value)).toBe(value);
    // A subject can never inject a separator, a line break or a non-ASCII sequence.
    for (const value of [
      "",
      "x".repeat(256),
      "with space",
      "line\nbreak",
      "tab\t",
      "café",
      "a\u0000b",
    ])
      expect(authSubjectSchema.safeParse(value).success).toBe(false);
  });
  it("rejects extra identity fields instead of silently ignoring them", () => {
    expect(externalIdentitySchema.safeParse({ provider: "oidc", subject: "s" }).success).toBe(true);
    for (const value of [
      { provider: "oidc" },
      { subject: "s" },
      { provider: "oidc", subject: "s", email: "a@b.test" },
      { provider: "oidc", subject: "s", subject_hash: "x" },
    ])
      expect(externalIdentitySchema.safeParse(value).success).toBe(false);
  });
  it("carries only an account identifier in a resolution or a lookup", () => {
    expect(accountResolutionSchema.parse({ status: "created", accountId: "a-1" })).toEqual({
      status: "created",
      accountId: "a-1",
    });
    expect(accountLookupSchema.parse({ status: "not_found" })).toEqual({ status: "not_found" });
    // Unknown statuses and smuggled identity values are rejected, never carried through.
    for (const schema of [accountResolutionSchema, accountLookupSchema, scanClaimOutcomeSchema])
      for (const value of [
        { status: "unknown" },
        { status: "created", accountId: "a-1", provider: "oidc", subject: "s" },
        { status: "found", accountId: "a-1", subject: "s" },
        { status: "claimed", accountId: "a-1" },
      ])
        expect(schema.safeParse(value).success).toBe(false);
  });
  it("models an idempotent claim with exactly two indistinguishable outcomes", () => {
    expect(scanClaimOutcomeSchema.parse({ status: "claimed" })).toEqual({ status: "claimed" });
    expect(scanClaimOutcomeSchema.parse({ status: "not_found" })).toEqual({ status: "not_found" });
    expect(scanClaimOutcomeSchema.options.map((option) => option.shape.status.value)).toEqual([
      "claimed",
      "not_found",
    ]);
  });
});
