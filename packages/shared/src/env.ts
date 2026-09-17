import { z } from "zod";

const base = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});
const databaseUrl = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z.url({ protocol: /^postgres(?:ql)?$/ }).optional(),
);
const worker = base.extend({
  DATABASE_URL: databaseUrl,
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(4).default(2),
  SCAN_REQUESTS_PER_MINUTE: z.coerce.number().int().min(1).max(60).default(10),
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
  return parseEnv(base, input);
}
export function parseWorkerEnv(input: unknown) {
  return parseEnv(worker, input);
}
export function parseDatabaseEnv(input: unknown) {
  return parseEnv(z.object({ DATABASE_URL: databaseUrl }), input);
}
