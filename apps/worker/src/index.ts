import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { parseWorkerEnv, PRODUCT_NAME } from "@site-compliance/shared";
import { DEFAULT_SCAN_LIMITS } from "@site-compliance/scanner-core";
import { evaluateLocalFixture } from "./fixture.js";

if (existsSync(".env")) loadEnvFile(".env");
const env = parseWorkerEnv(process.env);
const fixture = evaluateLocalFixture();

// Deliberately no queue polling, network client, authentication or database connection.
console.info(
  JSON.stringify({
    application: PRODUCT_NAME,
    process: "worker",
    status: "local_fixture_evaluated_no_scan",
    catalogVersion: fixture.evaluationRun?.catalogVersion,
    fixtureSummary: fixture.evaluationRun?.summary,
    concurrency: env.WORKER_CONCURRENCY,
    requestsPerMinute: env.SCAN_REQUESTS_PER_MINUTE,
    limits: DEFAULT_SCAN_LIMITS,
  }),
);
