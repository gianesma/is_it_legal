import { z } from "zod";

const base = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});
/** Explicit opt-in only: HTTP scan routes answer a generic 404 unless "true". */
const scanApiEnabled = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");
const web = base.extend({
  SCAN_API_ENABLED: scanApiEnabled,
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

export function parseWebEnv(input: unknown) {
  return parseEnv(web, input);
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
