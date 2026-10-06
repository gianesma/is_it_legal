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
  /** The only provider this increment ships: it captures the message and sends nothing. */
  readonly emailProvider: "capture";
}

export type AuthConfig = DisabledAuthConfig | EnabledAuthConfig;

/** Every origin a mutating request may come from, without duplicates. */
export function allowedOrigins(config: EnabledAuthConfig): readonly string[] {
  return [...new Set([config.publicUrl, ...config.trustedOrigins])];
}

/**
 * An enabled configuration without a secret, a public origin or a provider is impossible: the
 * shared schema's refinement already reports all three fields, so this branch is defensive only
 * and its message names fields, never values.
 */
export function authConfigFromEnv(input: unknown): AuthConfig {
  const parsed = parseAuthEnv(input);
  if (!parsed.AUTH_ENABLED) return { enabled: false };
  const {
    AUTH_SECRET: secret,
    AUTH_PUBLIC_URL: publicUrl,
    AUTH_EMAIL_PROVIDER: emailProvider,
  } = parsed;
  if (secret === undefined || publicUrl === undefined || emailProvider === undefined)
    throw new Error(
      "Invalid environment fields: AUTH_SECRET, AUTH_PUBLIC_URL, AUTH_EMAIL_PROVIDER",
    );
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
    emailProvider,
  };
}
