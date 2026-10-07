import { z } from "zod";
import { checkoutProviderSchema } from "./checkout.js";
import { REPORT_FREE_PREVIEW_DAYS, REPORT_UNLOCKED_AVAILABILITY_DAYS } from "./commercial.js";
import { countryCodeSchema } from "./domain.js";
import { DEFAULT_SCAN_USER_AGENT } from "./identity.js";
import {
  isPaddleApiKeyForEnvironment,
  isPaddleClientTokenForEnvironment,
  paddleEnvironmentSchema,
  paddlePriceIdSchema,
  PADDLE_API_BASE_URLS,
} from "./paddle.js";
import type { PaddleEnvironment } from "./paddle.js";

const base = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});
/** Explicit opt-in only: HTTP scan routes answer a generic 404 unless "true". */
const scanApiEnabled = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");
const quotaLimit = (min: number, max: number, fallback: number) =>
  z.coerce.number().int().min(min).max(max).default(fallback);
const web = base
  .extend({
    SCAN_API_ENABLED: scanApiEnabled,
    /** Distributed creation quotas; disabled by default, always required in production. */
    SCAN_RATE_LIMIT_ENABLED: scanApiEnabled,
    /** Explicit local/test opt-in only; refused in production by the refinement below. */
    SCAN_RATE_LIMIT_BYPASS: scanApiEnabled,
    SCAN_RATE_LIMIT_WINDOW_SECONDS: quotaLimit(60, 86400, 3600),
    SCAN_RATE_LIMIT_CLIENT_PER_WINDOW: quotaLimit(1, 1000, 5),
    SCAN_RATE_LIMIT_ORIGIN_PER_WINDOW: quotaLimit(1, 10000, 20),
    SCAN_RATE_LIMIT_GLOBAL_ACTIVE: quotaLimit(1, 10000, 100),
    SCAN_RATE_LIMIT_RETRY_AFTER_SECONDS: quotaLimit(1, 3600, 60),
    /**
     * Payment provider of this deployment. `none` is the default and it declares that no checkout
     * can be started here, which the interface turns into a disabled payment button rather than a
     * simulated payment. `paddle` selects the server-side Paddle Billing checkout, and it requires
     * the four variables below; with `none` none of them is read at all, so a deployment that
     * takes no payment can neither fail on a leftover value nor send one anywhere.
     */
    SCAN_CHECKOUT_PROVIDER: checkoutProviderSchema.default("none"),
    /**
     * Sandbox and live are Paddle's two separate environments. The default is `sandbox`, which is
     * the safe half: a live credential paired with this default is refused by the refinement
     * below, so a forgotten variable can never move real money.
     */
    PADDLE_ENVIRONMENT: paddleEnvironmentSchema.default("sandbox"),
    /** Server-side credential. Never returned, never logged, never sent to a browser. */
    PADDLE_API_KEY: z.string().optional(),
    /** The one-time price of the full report inside Paddle's catalogue. */
    PADDLE_PRICE_ID_FULL_REPORT: z.string().optional(),
    /** Signing secret of the notification destination that delivers this endpoint's webhooks. */
    PADDLE_WEBHOOK_SECRET: z.string().optional(),
    /**
     * The publishable token Paddle.js is initialized with, and the only Paddle value this
     * deployment may ever hand to a browser. It is not a secret — the provider asks for it to be
     * embedded in the page — but it is not a plugin either: it is read by the checkout route alone,
     * travels only inside the answer to an authenticated request that already owns the scan, and
     * never appears in a log, in a page prop or in a bundle.
     *
     * It is optional on purpose. A deployment that declares `paddle` with a complete server half
     * but no client token is not broken: it is a deployment whose browser half is not configured,
     * which the capability reports (`server_only`) and which the interface answers with an inert
     * control instead of a checkout nobody could complete. A token that *is* present, however, is
     * validated: a value belonging to the other environment is refused at start-up, before any
     * socket, exactly like the API key.
     */
    PADDLE_CLIENT_TOKEN: z.string().optional(),
  })
  .superRefine((value, context) => {
    if (value.NODE_ENV === "production" && value.SCAN_API_ENABLED && !value.SCAN_RATE_LIMIT_ENABLED)
      context.addIssue({
        code: "custom",
        path: ["SCAN_RATE_LIMIT_ENABLED"],
        message: "Required in production with SCAN_API_ENABLED",
      });
    if (value.NODE_ENV === "production" && value.SCAN_RATE_LIMIT_BYPASS)
      context.addIssue({
        code: "custom",
        path: ["SCAN_RATE_LIMIT_BYPASS"],
        message: "Not allowed in production",
      });
    // Checkout. A deployment that takes no payment needs none of this: the four variables are
    // read only when the provider that needs them is selected, so leaving one behind in the
    // environment of a deployment with SCAN_CHECKOUT_PROVIDER=paddle is not a way to make it fail.
    if (value.SCAN_CHECKOUT_PROVIDER !== "paddle") return;
    if (value.PADDLE_API_KEY === undefined || value.PADDLE_API_KEY.length === 0)
      context.addIssue({
        code: "custom",
        path: ["PADDLE_API_KEY"],
        message: "Required by SCAN_CHECKOUT_PROVIDER=paddle",
      });
    else if (!isPaddleApiKeyForEnvironment(value.PADDLE_API_KEY, value.PADDLE_ENVIRONMENT))
      // A credential of the other environment is refused here, before any pool or socket: the two
      // Paddle environments are separate, and a sandbox key can never address a live host.
      context.addIssue({
        code: "custom",
        path: ["PADDLE_API_KEY"],
        message: `Not a valid ${value.PADDLE_ENVIRONMENT} API key`,
      });
    if (
      value.PADDLE_PRICE_ID_FULL_REPORT === undefined ||
      !paddlePriceIdSchema.safeParse(value.PADDLE_PRICE_ID_FULL_REPORT).success
    )
      context.addIssue({
        code: "custom",
        path: ["PADDLE_PRICE_ID_FULL_REPORT"],
        message: "Required by SCAN_CHECKOUT_PROVIDER=paddle",
      });
    if (
      value.PADDLE_WEBHOOK_SECRET === undefined ||
      !isProviderCredential(value.PADDLE_WEBHOOK_SECRET)
    )
      context.addIssue({
        code: "custom",
        path: ["PADDLE_WEBHOOK_SECRET"],
        message: "Required by SCAN_CHECKOUT_PROVIDER=paddle",
      });
    // The browser half. An absent token is a deployment that declares a provider but cannot take a
    // payment from a page, which the capability reports as such; a *present* token of the other
    // environment is a mistake that would open a checkout nobody can pay, and it is refused here.
    if (
      value.PADDLE_CLIENT_TOKEN !== undefined &&
      value.PADDLE_CLIENT_TOKEN.length > 0 &&
      !isPaddleClientTokenForEnvironment(value.PADDLE_CLIENT_TOKEN, value.PADDLE_ENVIRONMENT)
    )
      context.addIssue({
        code: "custom",
        path: ["PADDLE_CLIENT_TOKEN"],
        message: `Not a valid ${value.PADDLE_ENVIRONMENT} client-side token`,
      });
  });
const databaseUrl = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.url({ protocol: /^postgres(?:ql)?$/ }).optional(),
);
export const scanLeaseDurationSchema = z.coerce
  .number()
  .int()
  .min(1000)
  .max(3600000)
  .default(120000);
const databaseSsl = z.enum(["disable", "verify-full"]).default("disable");
const database = z.object({
  DATABASE_URL: databaseUrl,
  DATABASE_SSL: databaseSsl,
  SCAN_LEASE_MS: scanLeaseDurationSchema,
});
const worker = base
  .extend({
    DATABASE_URL: databaseUrl,
    DATABASE_SSL: databaseSsl,
    SCAN_REPOSITORY: z.enum(["memory", "postgresql"]).default("memory"),
    SCAN_LEASE_MS: scanLeaseDurationSchema,
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(2),
    SCAN_REQUESTS_PER_MINUTE: z.coerce.number().int().min(1).max(60).default(10),
    /** Explicit opt-in: the persistent daemon loop refuses to start without it. */
    WORKER_RUN_DAEMON: scanApiEnabled,
    /** Explicit opt-in for real network collection; egress isolation is still required. */
    SCAN_NETWORK_ENABLED: scanApiEnabled,
    /** Local/test-only deterministic offline executor; refused in production. */
    WORKER_FIXTURE_EXECUTOR: scanApiEnabled,
    /** Optional health server, disabled by default; loopback bind only. */
    WORKER_HEALTH_ENABLED: scanApiEnabled,
    WORKER_HEALTH_HOST: z.enum(["127.0.0.1", "::1", "localhost"]).default("127.0.0.1"),
    /** 0 binds an ephemeral port (tests); explicit ports must be validated by the operator. */
    WORKER_HEALTH_PORT: z.coerce.number().int().min(0).max(65535).default(0),
    /** Crawler etiquette: identifiable User-Agent on every request. */
    SCAN_USER_AGENT: z
      .string()
      .min(1)
      .max(128)
      .regex(
        /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9._-]+( \(\+https:\/\/[A-Za-z0-9.-]+(\/[A-Za-z0-9._/-]*)?\))?$/,
      )
      .default(DEFAULT_SCAN_USER_AGENT),
    /** robots.txt evaluation before the homepage (opt-in; required before public deploy). */
    SCAN_ROBOTS_ENABLED: scanApiEnabled,
    /** Local/test-only opt-in to skip robots evaluation; refused in production. */
    SCAN_ROBOTS_BYPASS: scanApiEnabled,
    /** Minimum interval between requests to the same origin, in ms; 0 disables pacing. */
    SCAN_PACING_MIN_INTERVAL_MS: z.coerce.number().int().min(0).max(60000).default(1000),
    /** Per-origin lease held by one worker across processes; recovered only at expiry. */
    SCAN_ORIGIN_LEASE_MS: scanLeaseDurationSchema,
    /** Global cooldown after an origin lease release, on the PostgreSQL clock; 0 disables it. */
    SCAN_ORIGIN_COOLDOWN_MS: quotaLimit(0, 86400000, 60000),
    /** Heartbeat interval renewing job and origin leases together, atomically. */
    SCAN_HEARTBEAT_MS: quotaLimit(1000, 600000, 15000),
  })
  .superRefine((value, context) => {
    if (value.SCAN_REPOSITORY === "postgresql" && !value.DATABASE_URL)
      context.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "Required" });
    if (value.NODE_ENV === "production" && !value.SCAN_USER_AGENT.includes("(+https://"))
      context.addIssue({
        code: "custom",
        path: ["SCAN_USER_AGENT"],
        message: "Production requires an HTTPS contact URL in the User-Agent",
      });
    if (
      /^(Mozilla\/|Chrome\/|Safari\/|curl\/|python-requests\/|Go-http-client\/|Java\/)/i.test(
        value.SCAN_USER_AGENT,
      )
    )
      context.addIssue({
        code: "custom",
        path: ["SCAN_USER_AGENT"],
        message: "Browser-like User-Agent values are not allowed",
      });
    // Production gate: with network scanning enabled the crawler etiquette is mandatory.
    // The configuration is rejected here, before any pool, DNS, socket or health readiness.
    const networkScanning = value.WORKER_RUN_DAEMON || value.SCAN_NETWORK_ENABLED;
    if (value.NODE_ENV === "production" && networkScanning) {
      if (!value.SCAN_ROBOTS_ENABLED && !value.SCAN_ROBOTS_BYPASS)
        context.addIssue({
          code: "custom",
          path: ["SCAN_ROBOTS_ENABLED"],
          message: "Required in production with network scanning",
        });
      if (value.SCAN_PACING_MIN_INTERVAL_MS <= 0)
        context.addIssue({
          code: "custom",
          path: ["SCAN_PACING_MIN_INTERVAL_MS"],
          message: "Production network scanning requires pacing",
        });
      // Distributed per-origin coordination is mandatory: no in-memory fallback, and the
      // heartbeat must be able to renew both leases strictly before their expiry.
      if (value.SCAN_REPOSITORY !== "postgresql")
        context.addIssue({
          code: "custom",
          path: ["SCAN_REPOSITORY"],
          message: "Required in production with network scanning",
        });
      if (
        value.SCAN_HEARTBEAT_MS >= value.SCAN_LEASE_MS ||
        value.SCAN_HEARTBEAT_MS >= value.SCAN_ORIGIN_LEASE_MS
      )
        context.addIssue({
          code: "custom",
          path: ["SCAN_HEARTBEAT_MS"],
          message: "Production network scanning requires the heartbeat to renew before expiry",
        });
    }
    if (value.NODE_ENV === "production" && value.SCAN_ROBOTS_BYPASS)
      context.addIssue({
        code: "custom",
        path: ["SCAN_ROBOTS_BYPASS"],
        message: "Not allowed in production",
      });
  });

/**
 * A public origin: scheme and authority only, always absolute, never a wildcard. A trailing
 * slash, a path, a query or a fragment is refused instead of being normalized silently.
 */
export function isPublicHttpOrigin(value: string): boolean {
  if (value.includes("*")) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.origin === value;
  } catch {
    return false;
  }
}

const authOriginList = z
  .string()
  .max(2048)
  .transform((value) =>
    value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  )
  .pipe(z.array(z.string().min(1).max(2048)).min(1).max(8));

/**
 * The address a message is sent from, as a closed shape: exactly one `local@domain`, no display
 * name, no whitespace and no control character, and a domain with at least one dot. The character
 * classes refuse CR and LF by construction, so this value can never end the header it travels in;
 * the display name is refused on purpose, because it is free text that would travel in that same
 * header and nothing here needs one.
 */
export function isPlainEmailAddress(value: string): boolean {
  if (value.length === 0 || value.length > 254) return false;
  const at = value.indexOf("@");
  if (at <= 0 || at !== value.lastIndexOf("@")) return false;
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (local.length > 64 || local.startsWith(".") || local.endsWith(".") || local.includes(".."))
    return false;
  if (!/^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)) return false;
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/.test(
    domain,
  );
}

/**
 * A provider credential that travels in an `Authorization` header: printable ASCII without spaces
 * or control characters, so it cannot terminate the header early or smuggle a second one. The
 * length is bounded on both sides and no prefix is assumed, so a provider that changes its key
 * format does not need a code change here.
 *
 * It is a plain predicate rather than a field rule, so it is reached only when authentication is
 * on: a value left behind in the environment of a deployment that does not authenticate is never
 * read, and never able to fail its start-up.
 */
function isProviderCredential(value: string): boolean {
  return value.length >= 16 && value.length <= 512 && /^[\x21-\x7e]+$/.test(value);
}

/**
 * A secret strong enough for session signing: at least 32 characters and at least 8 distinct
 * ones. Strength is a property of the value, so only the field is ever reported, never the value.
 */
function isStrongSecret(value: string): boolean {
  return value.length >= 32 && new Set(value).size >= 8;
}

/**
 * Passwordless authentication over email codes. Disabled unless AUTH_ENABLED is exactly "true",
 * and never silently usable: an enabled configuration must name its secret, its public origin
 * and its email provider, a provider that sends must carry its credential and its sender, and
 * production refuses the provider that delivers nothing. Every limit has an explicit bounded
 * default.
 */
const auth = base
  .extend({
    AUTH_ENABLED: scanApiEnabled,
    AUTH_SECRET: z.string().min(32).max(512).optional(),
    AUTH_PUBLIC_URL: z.string().min(1).max(2048).optional(),
    AUTH_TRUSTED_ORIGINS: authOriginList.optional(),
    AUTH_SESSION_TTL_SECONDS: quotaLimit(300, 31536000, 2592000),
    AUTH_CODE_TTL_SECONDS: quotaLimit(60, 3600, 600),
    AUTH_CODE_RESEND_COOLDOWN_SECONDS: quotaLimit(30, 3600, 60),
    AUTH_CODE_MAX_ATTEMPTS: quotaLimit(3, 10, 5),
    AUTH_RATE_LIMIT_WINDOW_SECONDS: quotaLimit(10, 3600, 60),
    AUTH_RATE_LIMIT_MAX_REQUESTS: quotaLimit(1, 1000, 10),
    AUTH_CODE_RECIPIENT_WINDOW_SECONDS: quotaLimit(60, 86400, 3600),
    AUTH_CODE_RECIPIENT_MAX_PER_WINDOW: quotaLimit(1, 100, 5),
    /**
     * Which delivery adapter the composition builds. `none` delivers nothing: no sender is
     * composed at all, which is the state of a development environment without a mailbox. It is
     * not a way to run a login in production — the refinement below refuses it there.
     */
    AUTH_EMAIL_PROVIDER: z.enum(["none", "resend"]).optional(),
    /** Credential of the transactional provider; read only when that provider is selected. */
    RESEND_API_KEY: z.string().optional(),
    /** The sender of every message. It must belong to a domain verified with the provider. */
    AUTH_EMAIL_FROM: z.string().optional(),
  })
  .superRefine((value, context) => {
    if (!value.AUTH_ENABLED) return;
    // Fail closed before any pool, port or sender exists: a missing or weak secret, a missing or
    // insecure public origin and an unset email provider are all refused here.
    if (value.AUTH_SECRET === undefined || !isStrongSecret(value.AUTH_SECRET))
      context.addIssue({ code: "custom", path: ["AUTH_SECRET"], message: "Required" });
    if (value.AUTH_PUBLIC_URL === undefined || !isPublicHttpOrigin(value.AUTH_PUBLIC_URL))
      context.addIssue({ code: "custom", path: ["AUTH_PUBLIC_URL"], message: "Required" });
    else if (value.NODE_ENV === "production" && !value.AUTH_PUBLIC_URL.startsWith("https://"))
      context.addIssue({
        code: "custom",
        path: ["AUTH_PUBLIC_URL"],
        message: "Production requires HTTPS",
      });
    for (const [index, origin] of (value.AUTH_TRUSTED_ORIGINS ?? []).entries()) {
      if (!isPublicHttpOrigin(origin))
        context.addIssue({
          code: "custom",
          path: ["AUTH_TRUSTED_ORIGINS", String(index)],
          message: "Not a public HTTP origin",
        });
      else if (value.NODE_ENV === "production" && !origin.startsWith("https://"))
        context.addIssue({
          code: "custom",
          path: ["AUTH_TRUSTED_ORIGINS", String(index)],
          message: "Production requires HTTPS",
        });
    }
    if (value.AUTH_EMAIL_PROVIDER === undefined)
      context.addIssue({
        code: "custom",
        path: ["AUTH_EMAIL_PROVIDER"],
        message: "Required",
      });
    else if (value.NODE_ENV === "production" && value.AUTH_EMAIL_PROVIDER !== "resend")
      // A production login that cannot deliver a single code is a locked door, not a degraded
      // service: it is refused here, before any pool or socket exists.
      context.addIssue({
        code: "custom",
        path: ["AUTH_EMAIL_PROVIDER"],
        message: "Production requires a real provider",
      });
    // A delivery value that is present is validated, and the provider that sends requires both of
    // its own: a malformed sender is never read, and never silently ignored either.
    if (value.AUTH_EMAIL_FROM !== undefined && !isPlainEmailAddress(value.AUTH_EMAIL_FROM))
      context.addIssue({
        code: "custom",
        path: ["AUTH_EMAIL_FROM"],
        message: "Not a valid sender address",
      });
    if (value.RESEND_API_KEY !== undefined && !isProviderCredential(value.RESEND_API_KEY))
      context.addIssue({
        code: "custom",
        path: ["RESEND_API_KEY"],
        message: "Not a printable token",
      });
    if (value.AUTH_EMAIL_PROVIDER === "resend") {
      if (value.RESEND_API_KEY === undefined)
        context.addIssue({
          code: "custom",
          path: ["RESEND_API_KEY"],
          message: "Required by AUTH_EMAIL_PROVIDER=resend",
        });
      if (value.AUTH_EMAIL_FROM === undefined)
        context.addIssue({
          code: "custom",
          path: ["AUTH_EMAIL_FROM"],
          message: "Required by AUTH_EMAIL_PROVIDER=resend",
        });
    }
  });

function parseEnv<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    // Never interpolate values: DATABASE_URL may eventually contain credentials.
    const fields = [...new Set(result.error.issues.map((issue) => issue.path.join(".")))];
    throw new Error(`Invalid environment fields: ${fields.join(", ")}`);
  }
  return result.data;
}

/**
 * One-shot controlled scan: a single local command, never the daemon. Both opt-ins default to
 * false; DATABASE_URL is optional here because the dry-run never opens a connection, while the
 * real run fails closed through parsePostgresEnv.
 *
 * URL, legal seat and target markets are declared by the operator and are all required: none of
 * them has a default, and an absent or malformed one is refused here, before any DNS, database or
 * network use. The shared country code is the same one the API request schema validates.
 */
const oneShot = base.extend({
  DATABASE_URL: databaseUrl,
  DATABASE_SSL: databaseSsl,
  SCAN_LEASE_MS: scanLeaseDurationSchema,
  SCAN_ONE_SHOT: scanApiEnabled,
  SCAN_ONE_SHOT_DRY_RUN: scanApiEnabled,
  SCAN_NETWORK_ENABLED: scanApiEnabled,
  SCAN_ONE_SHOT_URL: z.string().min(1).max(2048),
  SCAN_ONE_SHOT_ALLOWLIST: z.string().min(1).max(512),
  SCAN_ONE_SHOT_OPERATOR_COUNTRY: countryCodeSchema,
  SCAN_ONE_SHOT_TARGET_MARKETS: z.string().min(1).max(256),
});

/**
 * PostgreSQL retention maintenance: a separate operator command, disabled by default.
 * The quota counter window must match the rate-limit configuration; the margin documents
 * that counters are deletable only after their window ended plus this safety margin.
 */
const retention = base
  .extend({
    DATABASE_URL: databaseUrl,
    DATABASE_SSL: databaseSsl,
    SCAN_RETENTION_ENABLED: scanApiEnabled,
    SCAN_RETENTION_DRY_RUN: scanApiEnabled,
    /**
     * Free window: completed|partial scans no entitlement protects. Renamed from
     * `SCAN_RETENTION_COMPLETED_DAYS`, whose 30-day value contradicted the commercial policy;
     * the old name is no longer read anywhere, so there is no second setting to contradict this.
     */
    SCAN_RETENTION_UNPAID_REPORT_DAYS: quotaLimit(1, 3650, REPORT_FREE_PREVIEW_DAYS),
    SCAN_RETENTION_FAILED_DAYS: quotaLimit(1, 3650, 7),
    SCAN_RETENTION_QUOTA_WINDOW_SECONDS: quotaLimit(60, 86400, 3600),
    SCAN_RETENTION_QUOTA_MARGIN_SECONDS: quotaLimit(0, 86400, 3600),
    SCAN_RETENTION_BATCH_SIZE: quotaLimit(1, 1000, 100),
    SCAN_RETENTION_MAX_BATCHES: quotaLimit(1, 100, 10),
    SCAN_RETENTION_ORIGIN_LEASE_DAYS: quotaLimit(1, 3650, 30),
    /**
     * The bought period of a granted entitlement, counted from the grant. It never shortens the
     * free window: a revoked entitlement keeps the expiry it was originally granted (this window
     * when the grant carried none) and an expired one its own `expires_at`, never below the free
     * window.
     */
    SCAN_RETENTION_ENTITLEMENT_DAYS: quotaLimit(1, 3650, REPORT_UNLOCKED_AVAILABILITY_DAYS),
  })
  .superRefine((value, context) => {
    if (!value.DATABASE_URL)
      context.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "Required" });
  });

export function parseWebEnv(input: unknown) {
  return parseEnv(web, input);
}

/**
 * The validated checkout configuration of this deployment, or null when it takes no payment.
 *
 * Every value here is derived from the parsed web schema, so this function can only ever return a
 * configuration that already passed the rules above: the credential belongs to the declared
 * environment, the price is a Paddle price identifier and the secret is a printable token. The
 * host is not read from anywhere — it is the one this code associates with the environment.
 *
 * The returned object holds a live credential, so it is only ever passed to the server-side
 * adapter inside this process: it is never serialized into a response, a capability, a log line or
 * a client component's props.
 *
 * `clientToken` is the one publishable member of the object and the one exception to the sentence
 * above, and even it is not published by being here: it is `null` when the browser half is not
 * configured, and the checkout route decides — on a request that already authenticated and that
 * already owns the scan — to include it in the answer that lets a page open the checkout. Nothing
 * else in this object may ever cross that boundary.
 */
export interface PaddleCheckoutConfig {
  readonly provider: "paddle";
  readonly environment: PaddleEnvironment;
  readonly apiKey: string;
  readonly priceId: string;
  readonly webhookSecret: string;
  readonly clientToken: string | null;
  readonly baseUrl: string;
}

/** Raw string read of one variable, without validating anything else in the environment. */
function plainValue(input: unknown, key: string): string | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  const value = (input as Record<string, unknown>)[key];
  return typeof value === "string" ? value : undefined;
}

/**
 * Whether these raw values are a complete, coherent *server* half of a Paddle configuration: the
 * credential must belong to the declared environment, the price must be a Paddle price identifier
 * and the secret must be printable. It is the same rule the web schema applies, expressed as a
 * total predicate over exactly the five variables it reads.
 *
 * It exists because the interface has to answer "can this deployment take a payment today?" while
 * rendering a page, and a page must not fail, or lose its capability, because a variable belonging
 * to another subsystem is missing: this reads no other variable and never throws. Anything
 * incomplete, malformed, unknown or unreadable is simply `false`, so a deployment that declares a
 * provider it cannot actually reach shows a disabled control instead of a broken one.
 *
 * It deliberately does not read the client token: the server half and the browser half are two
 * separate facts, reported separately, so an operator can see which of the two is missing.
 */
export function isPaddleServerConfigured(input: unknown): boolean {
  if (plainValue(input, "SCAN_CHECKOUT_PROVIDER") !== "paddle") return false;
  const environment = paddleEnvironmentSchema.safeParse(plainValue(input, "PADDLE_ENVIRONMENT"));
  if (!environment.success) return false;
  const apiKey = plainValue(input, "PADDLE_API_KEY");
  if (apiKey === undefined || !isPaddleApiKeyForEnvironment(apiKey, environment.data)) return false;
  if (!paddlePriceIdSchema.safeParse(plainValue(input, "PADDLE_PRICE_ID_FULL_REPORT")).success)
    return false;
  const webhookSecret = plainValue(input, "PADDLE_WEBHOOK_SECRET");
  return webhookSecret !== undefined && isProviderCredential(webhookSecret);
}

/**
 * Whether these raw values configure the *browser* half: a publishable client token that belongs to
 * the declared environment. Same shape as the predicate above — total, reads nothing else, never
 * throws — and the same reason to exist: the page has to know whether Paddle.js could be
 * initialized at all, without a missing token failing a render.
 *
 * A deployment that takes no payment has no browser half either: with no provider declared, a
 * leftover token is not read and does not configure anything.
 */
export function isPaddleBrowserConfigured(input: unknown): boolean {
  if (plainValue(input, "SCAN_CHECKOUT_PROVIDER") !== "paddle") return false;
  const environment = paddleEnvironmentSchema.safeParse(plainValue(input, "PADDLE_ENVIRONMENT"));
  if (!environment.success) return false;
  const token = plainValue(input, "PADDLE_CLIENT_TOKEN");
  if (token === undefined || token.length === 0) return false;
  return isPaddleClientTokenForEnvironment(token, environment.data);
}

export function parseCheckoutEnv(input: unknown): PaddleCheckoutConfig | null {
  const web = parseWebEnv(input);
  if (web.SCAN_CHECKOUT_PROVIDER !== "paddle") return null;
  // The refinement above guarantees these four are present and coherent with the environment;
  // the guards keep this function honest if the schema is ever relaxed without this being read.
  const { PADDLE_API_KEY, PADDLE_PRICE_ID_FULL_REPORT, PADDLE_WEBHOOK_SECRET } = web;
  if (
    PADDLE_API_KEY === undefined ||
    PADDLE_PRICE_ID_FULL_REPORT === undefined ||
    PADDLE_WEBHOOK_SECRET === undefined ||
    !isPaddleApiKeyForEnvironment(PADDLE_API_KEY, web.PADDLE_ENVIRONMENT)
  )
    throw new Error("Invalid environment fields: SCAN_CHECKOUT_PROVIDER");
  const token = web.PADDLE_CLIENT_TOKEN;
  return Object.freeze({
    provider: "paddle",
    environment: web.PADDLE_ENVIRONMENT,
    apiKey: PADDLE_API_KEY,
    priceId: PADDLE_PRICE_ID_FULL_REPORT,
    webhookSecret: PADDLE_WEBHOOK_SECRET,
    // Absent or empty is the browser half not configured, not an invalid configuration: the
    // refinement above refuses a token that is present and wrong, and only that.
    clientToken:
      token === undefined || token.length === 0
        ? null
        : isPaddleClientTokenForEnvironment(token, web.PADDLE_ENVIRONMENT)
          ? token
          : null,
    baseUrl: PADDLE_API_BASE_URLS[web.PADDLE_ENVIRONMENT],
  });
}
export function parseAuthEnv(input: unknown) {
  return parseEnv(auth, input);
}
export function parseRetentionEnv(input: unknown) {
  return parseEnv(retention, input);
}
export function parseOneShotEnv(input: unknown) {
  return parseEnv(oneShot, input);
}
export function parseWorkerEnv(input: unknown) {
  return parseEnv(worker, input);
}
export function parseDatabaseEnv(input: unknown) {
  return parseEnv(database, input);
}
export function parsePostgresEnv(input: unknown) {
  const value = parseDatabaseEnv(input);
  if (!value.DATABASE_URL) throw new Error("Invalid environment fields: DATABASE_URL");
  const url = new URL(value.DATABASE_URL);
  if (!url.hostname || url.pathname.length < 2 || url.hash || url.search)
    throw new Error("Invalid environment fields: DATABASE_URL");
  return { ...value, DATABASE_URL: value.DATABASE_URL };
}
/** Destructive integration setup requires this exact dedicated database and explicit opt-in. */
export function parseTestDatabaseEnv(input: unknown) {
  const value = parseEnv(
    z.object({
      TEST_DATABASE_URL: databaseUrl,
      DATABASE_SSL: databaseSsl,
      ALLOW_TEST_DATABASE_RESET: z.literal("1"),
    }),
    input,
  );
  const config = parsePostgresEnv({
    DATABASE_URL: value.TEST_DATABASE_URL,
    DATABASE_SSL: value.DATABASE_SSL,
  });
  if (new URL(config.DATABASE_URL).pathname !== "/site_compliance_scanner_test")
    throw new Error("Invalid environment fields: TEST_DATABASE_URL");
  return config;
}
