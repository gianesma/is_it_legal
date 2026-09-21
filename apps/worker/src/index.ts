import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { parseWorkerEnv, PRODUCT_NAME } from "@site-compliance/shared";
import { DEFAULT_SCAN_LIMITS } from "@site-compliance/scanner-core";
import { evaluateLocalFixture } from "./fixture.js";
import { runLocalQueueFixture } from "./run-once.js";
import { runWorkerDaemon } from "./daemon.js";

if (existsSync(".env")) loadEnvFile(".env");
const env = parseWorkerEnv(process.env);

if (env.WORKER_RUN_DAEMON || env.SCAN_REPOSITORY === "postgresql") {
  // Persistent daemon: PostgreSQL only, both explicit opt-ins, no memory fallback.
  try {
    await runWorkerDaemon({
      env: process.env,
      logger: {
        info: (event, fields) =>
          console.info(JSON.stringify({ process: "worker", event, ...fields })),
        error: (event, fields) =>
          console.error(JSON.stringify({ process: "worker", event, ...fields })),
      },
      onShutdown: (handler) => {
        process.on("SIGINT", handler);
        process.on("SIGTERM", handler);
      },
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Worker daemon configuration invalid");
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
          .filter((item) => /^(document|consent|business|contact-form)\./.test(item.ruleId))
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
