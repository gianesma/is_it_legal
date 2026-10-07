import { describe, expect, it } from "vitest";
import { allowedOrigins, authConfigFromEnv } from "./config";

const secret = "1f8c0d5b7a2e49386fb1c07d5a2e49386fb1c07d";
const origin = "https://app.example.com";
const apiKey = "re_1f8c0d5b7a2e49386fb1c07d5a2e4";
const sender = "no-reply@example.com";

/** Authentication on, delivering nothing: the state of a development environment. */
const enabled = {
  AUTH_ENABLED: "true",
  AUTH_SECRET: secret,
  AUTH_PUBLIC_URL: origin,
  AUTH_EMAIL_PROVIDER: "none",
} as const;

/** Authentication on with the transactional provider, fully configured. */
const sending = {
  ...enabled,
  AUTH_EMAIL_PROVIDER: "resend",
  RESEND_API_KEY: apiKey,
  AUTH_EMAIL_FROM: sender,
} as const;

describe("authentication configuration", () => {
  it("is disabled by default and reads no credential at all", () => {
    expect(authConfigFromEnv({})).toEqual({ enabled: false });
    expect(authConfigFromEnv({ AUTH_ENABLED: "false", AUTH_SECRET: secret })).toEqual({
      enabled: false,
    });
    // Nothing below the flag is even inspected: a provider and a key left in the environment of a
    // deployment that does not authenticate are not read, and do not make the configuration fail.
    expect(
      authConfigFromEnv({
        AUTH_ENABLED: "false",
        AUTH_EMAIL_PROVIDER: "resend",
        RESEND_API_KEY: "not-a-key",
      }),
    ).toEqual({ enabled: false });
  });

  it("maps every bounded limit into the enabled configuration", () => {
    expect(authConfigFromEnv(enabled)).toEqual({
      enabled: true,
      secret,
      publicUrl: origin,
      trustedOrigins: [],
      email: { provider: "none" },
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

  it("carries the credential and the sender only on the branch that sends", () => {
    const config = authConfigFromEnv(sending);
    if (!config.enabled) throw new Error("Expected an enabled configuration");
    expect(config.email).toEqual({ provider: "resend", apiKey, from: sender });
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
    ["an unknown provider", { ...enabled, AUTH_EMAIL_PROVIDER: "capture" }],
    ["a wildcard origin", { ...enabled, AUTH_TRUSTED_ORIGINS: "https://*.example.com" }],
    ["a non-http trusted origin", { ...enabled, AUTH_TRUSTED_ORIGINS: "ftp://example.com" }],
    ["a trusted origin with a path", { ...enabled, AUTH_TRUSTED_ORIGINS: `${origin}/app` }],
    ["an origin without a scheme", { ...enabled, AUTH_PUBLIC_URL: "app.example.com" }],
    ["an origin with a trailing slash", { ...enabled, AUTH_PUBLIC_URL: `${origin}/` }],
    // The provider that sends is refused here, before a pool or a socket, when either half of its
    // configuration is absent or unusable.
    ["a sending provider without a key", { ...sending, RESEND_API_KEY: undefined }],
    ["a sending provider with a blank key", { ...sending, RESEND_API_KEY: "" }],
    ["a key that is not a token", { ...sending, RESEND_API_KEY: "re_ key with spaces" }],
    ["a key carrying a line break", { ...sending, RESEND_API_KEY: `${apiKey}\r\nx` }],
    ["a sending provider without a sender", { ...sending, AUTH_EMAIL_FROM: undefined }],
    ["a sender that is not an address", { ...sending, AUTH_EMAIL_FROM: "no-reply" }],
    ["a sender with a display name", { ...sending, AUTH_EMAIL_FROM: `App <${sender}>` }],
    ["a sender with a line break", { ...sending, AUTH_EMAIL_FROM: `${sender}\r\nBcc: x@y.it` }],
    ["a sender on a domain without a dot", { ...sending, AUTH_EMAIL_FROM: "no-reply@localhost" }],
    // A malformed sender is refused even when nothing reads it, so a value that could never be
    // used is never mistaken for a configuration that works.
    ["a malformed sender without a provider", { ...enabled, AUTH_EMAIL_FROM: "no-reply@x" }],
  ])("refuses %s before any pool or socket exists", (_label, input) => {
    expect(() => authConfigFromEnv(input)).toThrow(/^Invalid environment fields: /);
  });

  it("refuses a plain-http origin in production", () => {
    expect(() =>
      authConfigFromEnv({
        ...sending,
        NODE_ENV: "production",
        AUTH_PUBLIC_URL: "http://app.example.com",
      }),
    ).toThrow(/^Invalid environment fields: /);
  });

  it("refuses a production deployment that would deliver nothing", () => {
    // The provider that sends nothing is refused in production: an enabled login there without a
    // real provider is a locked door, not a degraded service.
    expect(() => authConfigFromEnv({ ...enabled, NODE_ENV: "production" })).toThrow(
      /^Invalid environment fields: AUTH_EMAIL_PROVIDER$/,
    );
  });

  it("accepts a fully configured production deployment", () => {
    const config = authConfigFromEnv({ ...sending, NODE_ENV: "production" });
    if (!config.enabled) throw new Error("Expected an enabled configuration");
    expect(config.email.provider).toBe("resend");
  });

  it("never echoes a value, not even a weak secret, in its error", () => {
    try {
      authConfigFromEnv({ ...sending, AUTH_SECRET: "leak-me-leak-me" });
      throw new Error("Expected a rejection");
    } catch (error) {
      expect(String(error)).not.toContain("leak-me");
    }
    try {
      authConfigFromEnv({ ...sending, RESEND_API_KEY: "leak-me-too" });
      throw new Error("Expected a rejection");
    } catch (error) {
      expect(String(error)).not.toContain("leak-me-too");
    }
  });

  it("accepts additional trusted origins and never duplicates the public one", () => {
    const config = authConfigFromEnv({
      ...sending,
      AUTH_TRUSTED_ORIGINS: `https://admin.example.com, ${origin}`,
    });
    if (!config.enabled) throw new Error("Expected an enabled configuration");
    expect(allowedOrigins(config)).toEqual([origin, "https://admin.example.com"]);
  });
});
