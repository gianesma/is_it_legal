import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { parseWorkerEnv, PRODUCT_NAME } from "@site-compliance/shared";
import { DEFAULT_SCAN_LIMITS } from "@site-compliance/scanner-core";

if (existsSync(".env")) loadEnvFile(".env");
const env = parseWorkerEnv(process.env);

// Deliberately no queue polling, network client, authentication or database connection.
console.info(
  JSON.stringify({
    application: PRODUCT_NAME,
    process: "worker",
    status: "scanning_not_implemented",
    concurrency: env.WORKER_CONCURRENCY,
    requestsPerMinute: env.SCAN_REQUESTS_PER_MINUTE,
    limits: DEFAULT_SCAN_LIMITS,
  }),
);
