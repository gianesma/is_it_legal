import { createRealScanApiEntry, createSharedScanApiComposition } from "../scan-api/compose";
import type { ScanApiAccountSurface, ScanApiPoolEntry } from "../scan-api/compose";
import { authConfigFromEnv, allowedOrigins } from "./config";
import type { AuthConfig, EnabledAuthConfig } from "./config";
import { createMemoryCodeThrottle } from "./code-throttle";
import type { CodeThrottle } from "./code-throttle";
import { AuthenticationEmailError, createUnavailableEmailSender } from "./email-sender";
import type { AuthenticationEmailSender } from "./email-sender";
import { opaqueKey } from "./keys";
import { createAuthLogger, consoleAuthLogSink, logEmailDelivery } from "./log";
import type { AuthLogSink } from "./log";
import { createResendEmailSender } from "./resend-email-sender";

/** Where the public authentication routes are mounted; every cookie and link is bound to it. */
export const AUTH_BASE_PATH = "/api/v1/auth";

/** Display name only: it never appears in a cookie name, a token or a URL. */
const AUTH_APP_NAME = "site-compliance-scanner";

/**
 * The composition of the authentication layer: the shared PostgreSQL pool of the process (never a
 * second one), the delivery port, the per-recipient budget and the account surface a verified
 * identity is linked through. It is built lazily on the first enabled request; with authentication
 * disabled nothing here is imported beyond this module's own graph, no pool is opened and no
 * sender exists.
 */
export interface AuthRuntime {
  readonly config: EnabledAuthConfig;
  /** The pinned library's own API surface, already configured; the raw handler is never mounted. */
  readonly authentication: AuthenticationInstance;
  /** Per-recipient budget: the cooldown and the ceiling that protect one mailbox. */
  readonly throttle: CodeThrottle;
  /**
   * Per-origin budget for every mutating operation. The library's own limiter runs inside its
   * router, which this layer deliberately never mounts, so this instance is what actually bounds
   * one origin; the origin is hashed, so no bucket holds a readable value either.
   */
  readonly originThrottle: CodeThrottle;
  /** Identity resolution and scan claim: the application's provider-neutral operations. */
  readonly accounts: ScanApiAccountSurface;
  /** Milliseconds since the epoch, injected so a test can advance time instead of waiting. */
  now(): number;
}

async function buildAuthentication(
  config: EnabledAuthConfig,
  pool: ScanApiPoolEntry["pool"],
  sender: AuthenticationEmailSender,
  now: () => number,
  logSink: AuthLogSink,
) {
  const [{ betterAuth }, { emailOTP }] = await Promise.all([
    import("better-auth"),
    import("better-auth/plugins"),
  ]);
  return betterAuth({
    appName: AUTH_APP_NAME,
    secret: config.secret,
    baseURL: config.publicUrl,
    basePath: AUTH_BASE_PATH,
    // Never a wildcard and never a value the client chooses: exactly the origins this
    // deployment serves, checked again by the routes themselves.
    trustedOrigins: [...allowedOrigins(config)],
    // The shared pool, reused as is: the adapter wraps it and never opens a connection of its own.
    database: pool,
    // Migration 011 is the only source of this schema, so every model is bound to the namespaced
    // table it created. The library's own defaults (`user`, `session`, `account`, `verification`)
    // are never used: nothing here may collide with a project table. These four names are the
    // contract between the migration and this configuration and must change together.
    user: { modelName: "auth_users" },
    account: { modelName: "auth_accounts" },
    verification: { modelName: "auth_verifications" },
    session: {
      modelName: "auth_sessions",
      expiresIn: config.sessionTtlSeconds,
      // An absolute lifetime: a session is never extended by being used, so its expiry is
      // predictable and revocation is the only way trust is prolonged.
      updateAge: config.sessionTtlSeconds,
      // A signed cookie cache would answer without consulting the database, which would keep a
      // revoked session alive until the cache expires. Revocation must be immediate.
      cookieCache: { enabled: false },
    },
    advanced: {
      // The migration is the source of truth for this schema, so introspection would only report
      // the deliberate differences (structural CHECKs, unique identifier) and fail every request.
      // A missing table or column therefore surfaces as an error on the operation that needs it.
      database: { validateSchema: false },
      useSecureCookies: config.publicUrl.startsWith("https://"),
    },
    rateLimit: {
      // Declared for completeness, and deliberately not the load-bearing limit: the library applies
      // it inside its own router, and this layer calls its API directly instead of mounting that
      // router, so nothing here runs. The origin budget of this composition is what bounds a
      // caller; these values are kept identical so mounting the handler later changes nothing.
      enabled: true,
      window: config.rateLimitWindowSeconds,
      max: config.rateLimitMaxRequests,
      storage: "memory",
    },
    // The only place any library output is produced: already redacted, and only from there.
    logger: createAuthLogger(logSink),
    plugins: [
      emailOTP({
        // Six digits, the lifetime and the retry budget from the validated configuration.
        otpLength: 6,
        expiresIn: config.codeTtlSeconds,
        allowedAttempts: config.codeMaxAttempts,
        // The code is stored as a SHA-256 digest and compared in constant time; a database dump
        // never yields a usable code, and the attempt counter travels with the digest.
        storeOTP: "hashed",
        // Every request rotates: the previous code stops being valid the moment a new one exists.
        resendStrategy: "rotate",
        // Minimum interval and ceiling for one address, before any code is generated.
        rateLimit: {
          window: config.rateLimitWindowSeconds,
          max: config.rateLimitMaxRequests,
        },
        sendVerificationOTP: async ({ email, otp, type }) => {
          // This increment issues sign-in codes only: any other flow is a configuration error and
          // must fail loudly here rather than silently deliver a message.
          if (type !== "sign-in")
            throw new Error("Unsupported authentication code type for delivery");
          const startedAt = now();
          try {
            await sender.sendAuthenticationCode({
              recipient: email,
              code: otp,
              expiresAt: new Date(now() + config.codeTtlSeconds * 1000).toISOString(),
              // Derived from the address and the code this issuance generated: the same issuance
              // always yields the same key, a new code always yields a new one, and the digest is
              // one-way, so the key names a delivery without carrying it.
              idempotencyKey: opaqueKey(config.secret, "code-delivery", `${email}\u0000${otp}`),
            });
          } catch (error) {
            // The only record of a failed delivery, and the reason the client's answer can stay
            // generic: the code is logged, the message, the address and the provider's own answer
            // never are. A sender that throws anything else is reported as an unavailable one.
            const failure =
              error instanceof AuthenticationEmailError
                ? error
                : new AuthenticationEmailError("unavailable");
            logEmailDelivery(logSink, {
              outcome: "failed",
              code: failure.code,
              durationMs: now() - startedAt,
            });
            // Rethrown contentless: the library logs a sanitized form and answers its own
            // generic response, so nothing about this failure reaches the caller.
            throw failure;
          }
          logEmailDelivery(logSink, {
            outcome: "sent",
            code: "none",
            durationMs: now() - startedAt,
          });
        },
      }),
    ],
  });
}

type AuthenticationInstance = Awaited<ReturnType<typeof buildAuthentication>>;

/**
 * The adapter the validated configuration asks for, and the only place the choice is made. The
 * branch that sends is reachable only through credentials that were validated before this
 * function ran; a configuration without a provider gets an adapter that refuses every delivery
 * instead of one that would silently succeed.
 */
function createConfiguredEmailSender(config: EnabledAuthConfig): AuthenticationEmailSender {
  if (config.email.provider === "resend")
    return createResendEmailSender({ apiKey: config.email.apiKey, from: config.email.from });
  return createUnavailableEmailSender("no_provider");
}

export interface AuthCompositionDeps {
  env?(): unknown;
  /**
   * Delivery port, injected by tests — the capturing adapter and nothing else, since it is not
   * selectable from the environment. Production composes the adapter the configuration names.
   */
  sender?: AuthenticationEmailSender;
  logSink?: AuthLogSink;
  now?(): number;
  /** The shared entry of the process: its pool is reused, never duplicated. */
  loadSharedEntry?(): Promise<ScanApiPoolEntry | null>;
}

async function buildRuntime(deps: AuthCompositionDeps): Promise<AuthRuntime> {
  const readEnv = deps.env ?? (() => process.env);
  const config = authConfigFromEnv(readEnv());
  if (!config.enabled) throw new Error("Authentication is disabled");
  const now = deps.now ?? Date.now;
  const sender = deps.sender ?? createConfiguredEmailSender(config);
  const logSink = deps.logSink ?? consoleAuthLogSink;
  const loadSharedEntry =
    deps.loadSharedEntry ??
    createSharedScanApiComposition({
      env: readEnv,
      createEntry: createRealScanApiEntry(readEnv),
    }).loadEntry;
  const entry = await loadSharedEntry();
  if (!entry) throw new Error("Shared PostgreSQL entry is unavailable");
  const authentication = await buildAuthentication(config, entry.pool, sender, now, logSink);
  return {
    config,
    authentication,
    throttle: createMemoryCodeThrottle({
      cooldownSeconds: config.codeResendCooldownSeconds,
      windowSeconds: config.recipientWindowSeconds,
      maxPerWindow: config.recipientMaxPerWindow,
    }),
    // No cooldown on this dimension: two different callers behind one origin must not have to wait
    // for each other. Only the ceiling applies, over the configured window.
    originThrottle: createMemoryCodeThrottle({
      cooldownSeconds: 0,
      windowSeconds: config.rateLimitWindowSeconds,
      maxPerWindow: config.rateLimitMaxRequests,
    }),
    accounts: entry.accounts,
    now,
  };
}

declare global {
  // Survives Next.js hot reload in development; holds no credential of its own.
  var authCompositionState: { runtime: Promise<AuthRuntime> | undefined } | undefined;
}

export interface AuthGate {
  /** Enabled state only: the routes answer a bare 404 while authentication is off. */
  isEnabled(): boolean;
  /** Lazily composed at most once per process; null means the dependency is unavailable. */
  loadRuntime(): Promise<AuthRuntime | null>;
  /** Test/shutdown only, idempotent. The shared pool belongs to the entry, which owns its end. */
  dispose(): Promise<void>;
}

/**
 * The gate the routes depend on. With authentication disabled it reads one boolean and never
 * touches the composition; with it enabled the first request builds exactly one runtime, shared
 * by every concurrent request, and a failed build clears the state for a retry.
 */
export function createAuthGate(deps: AuthCompositionDeps = {}): AuthGate {
  const readEnv = deps.env ?? (() => process.env);
  const state =
    globalThis.authCompositionState ?? (globalThis.authCompositionState = { runtime: undefined });
  const config: AuthConfig = authConfigFromEnv(readEnv());
  return {
    isEnabled: () => config.enabled,
    async loadRuntime(): Promise<AuthRuntime | null> {
      if (!config.enabled) return null;
      let runtime = state.runtime;
      if (!runtime) {
        runtime = buildRuntime({ ...deps, env: readEnv }).then(
          (built) => {
            if (state.runtime === runtime) state.runtime = Promise.resolve(built);
            return built;
          },
          (error: unknown) => {
            if (state.runtime === runtime) state.runtime = undefined;
            throw error;
          },
        );
        state.runtime = runtime;
      }
      try {
        return await runtime;
      } catch {
        // Reported as an unavailable service by the handlers, never as an exception or a cause.
        return null;
      }
    },
    async dispose(): Promise<void> {
      const runtime = state.runtime;
      state.runtime = undefined;
      await runtime?.catch(() => undefined);
    },
  };
}
