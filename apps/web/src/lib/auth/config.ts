import { parseAuthEnv } from "@site-compliance/shared";

/**
 * Validated authentication configuration, derived from the shared auth parser only. The disabled
 * state carries no credential at all, and the enabled state is unreachable without a strong
 * secret, an absolute public origin and a named email provider: every production invariant is
 * refused by the shared schema, before this composition opens a pool, a socket or a sender.
 */
export interface DisabledAuthConfig {
  readonly enabled: false;
}

/**
 * The delivery choice, as a closed union: the provider that needs credentials cannot exist
 * without them, so a caller that reads `apiKey` has already proven it is on the branch that has
 * one. This is the only place a provider is named; nothing above it knows which one is wired.
 */
export type AuthEmailDelivery =
  | { readonly provider: "none" }
  | { readonly provider: "resend"; readonly apiKey: string; readonly from: string };

export interface EnabledAuthConfig {
  readonly enabled: true;
  /** Signing and keying material. Never logged, never serialized, never returned. */
  readonly secret: string;
  /** Absolute public origin of this deployment: the base URL every cookie and link is bound to. */
  readonly publicUrl: string;
  /** Additional origins accepted for mutating requests, in addition to `publicUrl`. */
  readonly trustedOrigins: readonly string[];
  readonly sessionTtlSeconds: number;
  readonly codeTtlSeconds: number;
  readonly codeResendCooldownSeconds: number;
  readonly codeMaxAttempts: number;
  readonly rateLimitWindowSeconds: number;
  readonly rateLimitMaxRequests: number;
  readonly recipientWindowSeconds: number;
  readonly recipientMaxPerWindow: number;
  /** Which adapter the composition builds, and the credentials that branch carries. */
  readonly email: AuthEmailDelivery;
}

export type AuthConfig = DisabledAuthConfig | EnabledAuthConfig;

/** Every origin a mutating request may come from, without duplicates. */
export function allowedOrigins(config: EnabledAuthConfig): readonly string[] {
  return [...new Set([config.publicUrl, ...config.trustedOrigins])];
}

/**
 * An enabled configuration without a secret, a public origin or a provider — or a provider that
 * sends without its credential and its sender — is impossible: the shared schema's refinement
 * already reports those fields, so these branches are defensive only and their messages name
 * fields, never values.
 */
export function authConfigFromEnv(input: unknown): AuthConfig {
  const parsed = parseAuthEnv(input);
  if (!parsed.AUTH_ENABLED) return { enabled: false };
  const {
    AUTH_SECRET: secret,
    AUTH_PUBLIC_URL: publicUrl,
    AUTH_EMAIL_PROVIDER: emailProvider,
    RESEND_API_KEY: apiKey,
    AUTH_EMAIL_FROM: from,
  } = parsed;
  if (secret === undefined || publicUrl === undefined || emailProvider === undefined)
    throw new Error(
      "Invalid environment fields: AUTH_SECRET, AUTH_PUBLIC_URL, AUTH_EMAIL_PROVIDER",
    );
  // The provider is never taken on trust: the branch that sends is built only from a credential
  // and a sender that exist, so no adapter can be composed half-configured.
  let email: AuthEmailDelivery = { provider: "none" };
  if (emailProvider === "resend") {
    if (apiKey === undefined || from === undefined)
      throw new Error("Invalid environment fields: RESEND_API_KEY, AUTH_EMAIL_FROM");
    email = { provider: "resend", apiKey, from };
  }
  return {
    enabled: true,
    secret,
    publicUrl,
    trustedOrigins: parsed.AUTH_TRUSTED_ORIGINS ?? [],
    sessionTtlSeconds: parsed.AUTH_SESSION_TTL_SECONDS,
    codeTtlSeconds: parsed.AUTH_CODE_TTL_SECONDS,
    codeResendCooldownSeconds: parsed.AUTH_CODE_RESEND_COOLDOWN_SECONDS,
    codeMaxAttempts: parsed.AUTH_CODE_MAX_ATTEMPTS,
    rateLimitWindowSeconds: parsed.AUTH_RATE_LIMIT_WINDOW_SECONDS,
    rateLimitMaxRequests: parsed.AUTH_RATE_LIMIT_MAX_REQUESTS,
    recipientWindowSeconds: parsed.AUTH_CODE_RECIPIENT_WINDOW_SECONDS,
    recipientMaxPerWindow: parsed.AUTH_CODE_RECIPIENT_MAX_PER_WINDOW,
    email,
  };
}
