import { describe, expect, it } from "vitest";
import { allowedOrigins, authConfigFromEnv } from "./config";

const secret = "1f8c0d5b7a2e49386fb1c07d5a2e49386fb1c07d";
const origin = "https://app.example.com";

const enabled = {
  AUTH_ENABLED: "true",
  AUTH_SECRET: secret,
  AUTH_PUBLIC_URL: origin,
  AUTH_EMAIL_PROVIDER: "capture",
} as const;

describe("authentication configuration", () => {
  it("is disabled by default and reads no credential at all", () => {
    expect(authConfigFromEnv({})).toEqual({ enabled: false });
    expect(authConfigFromEnv({ AUTH_ENABLED: "false", AUTH_SECRET: secret })).toEqual({
      enabled: false,
    });
  });

  it("maps every bounded limit into the enabled configuration", () => {
    expect(authConfigFromEnv(enabled)).toEqual({
      enabled: true,
      secret,
      publicUrl: origin,
      trustedOrigins: [],
      emailProvider: "capture",
      sessionTtlSeconds: 2_592_000,
      codeTtlSeconds: 600,
      codeResendCooldownSeconds: 60,
      codeMaxAttempts: 5,
      rateLimitWindowSeconds: 60,
      rateLimitMaxRequests: 10,
      recipientWindowSeconds: 3600,
      recipientMaxPerWindow: 5,
    });
  });

  it("takes the strong defaults the contract recommends", () => {
    const config = authConfigFromEnv(enabled);
    if (!config.enabled) throw new Error("Expected an enabled configuration");
    expect(config.codeTtlSeconds).toBe(600);
    expect(config.codeResendCooldownSeconds).toBeGreaterThanOrEqual(60);
    expect(config.codeMaxAttempts).toBe(5);
    expect(config.sessionTtlSeconds).toBe(30 * 24 * 3600);
  });

  it.each([
    ["a missing secret", { ...enabled, AUTH_SECRET: undefined }],
    ["a short secret", { ...enabled, AUTH_SECRET: "short-secret" }],
    ["a secret without variety", { ...enabled, AUTH_SECRET: "a".repeat(48) }],
    ["a missing origin", { ...enabled, AUTH_PUBLIC_URL: undefined }],
    ["a missing provider", { ...enabled, AUTH_EMAIL_PROVIDER: undefined }],
    ["a wildcard origin", { ...enabled, AUTH_TRUSTED_ORIGINS: "https://*.example.com" }],
    ["a non-http trusted origin", { ...enabled, AUTH_TRUSTED_ORIGINS: "ftp://example.com" }],
    ["a trusted origin with a path", { ...enabled, AUTH_TRUSTED_ORIGINS: `${origin}/app` }],
    ["an origin without a scheme", { ...enabled, AUTH_PUBLIC_URL: "app.example.com" }],
    ["an origin with a trailing slash", { ...enabled, AUTH_PUBLIC_URL: `${origin}/` }],
  ])("refuses %s before any pool or socket exists", (_label, input) => {
    expect(() => authConfigFromEnv(input)).toThrow(/^Invalid environment fields: /);
  });

  it("refuses a plain-http origin in production", () => {
    expect(() =>
      authConfigFromEnv({
        ...enabled,
        NODE_ENV: "production",
        AUTH_PUBLIC_URL: "http://app.example.com",
      }),
    ).toThrow(/^Invalid environment fields: /);
  });

  it("refuses the capturing provider in production", () => {
    expect(() => authConfigFromEnv({ ...enabled, NODE_ENV: "production" })).toThrow(
      /^Invalid environment fields: AUTH_EMAIL_PROVIDER$/,
    );
  });

  it("never echoes a value, not even a weak secret, in its error", () => {
    try {
      authConfigFromEnv({ ...enabled, AUTH_SECRET: "leak-me-leak-me" });
      throw new Error("Expected a rejection");
    } catch (error) {
      expect(String(error)).not.toContain("leak-me");
    }
  });

  it("cannot enable authentication in production while only the capturing provider exists", () => {
    // The capturing adapter is the only provider this increment ships and production refuses it,
    // so an enabled production configuration is impossible by construction, not by convention.
    expect(() =>
      authConfigFromEnv({
        ...enabled,
        NODE_ENV: "production",
        AUTH_TRUSTED_ORIGINS: "https://admin.example.com",
      }),
    ).toThrow(/^Invalid environment fields: AUTH_EMAIL_PROVIDER$/);
  });

  it("accepts additional trusted origins and never duplicates the public one", () => {
    const config = authConfigFromEnv({
      ...enabled,
      AUTH_TRUSTED_ORIGINS: `https://admin.example.com, ${origin}`,
    });
    if (!config.enabled) throw new Error("Expected an enabled configuration");
    expect(allowedOrigins(config)).toEqual([origin, "https://admin.example.com"]);
  });
});
