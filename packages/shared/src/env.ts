import { z } from "zod";
import { countryCodeSchema } from "./domain.js";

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
  })
  .superRefine((value, context) => {
    if (value.SCAN_REPOSITORY === "postgresql" && !value.DATABASE_URL)
      context.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "Required" });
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
  })
  .superRefine((value, context) => {
    if (!value.DATABASE_URL)
      context.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "Required" });
  });

export function parseWebEnv(input: unknown) {
  return parseEnv(web, input);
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
