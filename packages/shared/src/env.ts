import { z } from "zod";
import { countryCodeSchema } from "./domain.js";
import { DEFAULT_SCAN_USER_AGENT } from "./identity.js";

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
 * A secret strong enough for session signing: at least 32 characters and at least 8 distinct
 * ones. Strength is a property of the value, so only the field is ever reported, never the value.
 */
function isStrongSecret(value: string): boolean {
  return value.length >= 32 && new Set(value).size >= 8;
}

/**
 * Passwordless authentication over email codes. Disabled unless AUTH_ENABLED is exactly "true",
 * and never silently usable: an enabled configuration must name its secret, its public origin
 * and its email provider, and production refuses the capturing provider that exists only so
 * development and tests can run without a mailbox. Every limit has an explicit bounded default.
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
    /** Only the capturing adapter exists in this increment; it never sends a real message. */
    AUTH_EMAIL_PROVIDER: z.enum(["capture"]).optional(),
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
    if (value.NODE_ENV === "production" && value.AUTH_EMAIL_PROVIDER === "capture")
      context.addIssue({
        code: "custom",
        path: ["AUTH_EMAIL_PROVIDER"],
        message: "Not allowed in production",
      });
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
    SCAN_RETENTION_COMPLETED_DAYS: quotaLimit(1, 3650, 30),
    SCAN_RETENTION_FAILED_DAYS: quotaLimit(1, 3650, 7),
    SCAN_RETENTION_QUOTA_WINDOW_SECONDS: quotaLimit(60, 86400, 3600),
    SCAN_RETENTION_QUOTA_MARGIN_SECONDS: quotaLimit(0, 86400, 3600),
    SCAN_RETENTION_BATCH_SIZE: quotaLimit(1, 1000, 100),
    SCAN_RETENTION_MAX_BATCHES: quotaLimit(1, 100, 10),
    SCAN_RETENTION_ORIGIN_LEASE_DAYS: quotaLimit(1, 3650, 30),
  })
  .superRefine((value, context) => {
    if (!value.DATABASE_URL)
      context.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "Required" });
  });

export function parseWebEnv(input: unknown) {
  return parseEnv(web, input);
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
