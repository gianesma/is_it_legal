import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { parseWorkerEnv, PRODUCT_NAME } from "@site-compliance/shared";
import { DEFAULT_SCAN_LIMITS } from "@site-compliance/scanner-core";
import { evaluateLocalFixture } from "./fixture.js";
import { runLocalQueueFixture } from "./run-once.js";
import { runPostgresOnce } from "./postgres-once.js";

if (existsSync(".env")) loadEnvFile(".env");
const env = parseWorkerEnv(process.env);
if (env.SCAN_REPOSITORY === "postgresql") {
  try {
    const job = await runPostgresOnce(env);
    console.info(
      JSON.stringify({
        process: "worker",
        repository: "postgresql",
        status: job?.status ?? "empty_queue",
        attempt: job?.attempt,
      }),
    );
  } catch {
    console.error("Worker operation failed");
    process.exitCode = 1;
  }
} else {
  const fixture = evaluateLocalFixture();
  const queueFixture = await runLocalQueueFixture();
  const htmlFixture = queueFixture.job.report;
  if (!htmlFixture) throw new Error("Offline report unavailable");

  // Deliberately no queue polling, network client, authentication or database connection.
  console.info(
    JSON.stringify({
      application: PRODUCT_NAME,
      process: "worker",
      status: "local_fixture_evaluated_no_scan",
      catalogVersion: fixture.evaluationRun?.catalogVersion,
      fixtureSummary: fixture.evaluationRun?.summary,
      queueFixture: {
        status: queueFixture.job.status,
        phase: queueFixture.job.phase,
        attempt: queueFixture.job.attempt,
        emptyQueue: queueFixture.emptyQueue,
      },
      htmlFixture: {
        catalogVersion: htmlFixture.evaluationRun?.catalogVersion,
        evaluations: htmlFixture.evaluations
          .filter((item) => item.ruleId.startsWith("document."))
          .map((item) => ({ ruleId: item.ruleId, outcome: item.outcome })),
        evaluationSummary: htmlFixture.evaluationRun?.summary,
        evidenceCount: htmlFixture.evidence.length,
        summary: htmlFixture.evidence.find((item) => item.data.recordType === "scan")?.data,
      },
      concurrency: env.WORKER_CONCURRENCY,
      requestsPerMinute: env.SCAN_REQUESTS_PER_MINUTE,
      limits: DEFAULT_SCAN_LIMITS,
    }),
  );
}
