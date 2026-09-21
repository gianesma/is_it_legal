import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { createStructuredLogger, parseWorkerEnv, PRODUCT_NAME } from "@site-compliance/shared";
import type { StructuredLogger } from "@site-compliance/shared";
import { DEFAULT_SCAN_LIMITS } from "@site-compliance/scanner-core";
import { evaluateLocalFixture } from "./fixture.js";
import { runLocalQueueFixture } from "./run-once.js";
import { runWorkerDaemon } from "./daemon.js";
import { createWorkerHealthController, startWorkerHealthServer } from "./health.js";

/** Closed-schema structured logging; nothing outside the shared schema reaches the sink. */
const logger: StructuredLogger = createStructuredLogger((entry) =>
  console.info(JSON.stringify(entry)),
);

if (existsSync(".env")) loadEnvFile(".env");
const env = parseWorkerEnv(process.env);

if (env.WORKER_RUN_DAEMON || env.SCAN_REPOSITORY === "postgresql") {
  // Persistent daemon: PostgreSQL only, both explicit opt-ins, no memory fallback.
  // The optional health server binds loopback only and is disabled by default: the fixture,
  // import, build and worker:check paths never open a port.
  const controller = createWorkerHealthController(logger);
  const health = env.WORKER_HEALTH_ENABLED
    ? await startWorkerHealthServer({
        host: env.WORKER_HEALTH_HOST,
        port: env.WORKER_HEALTH_PORT,
        controller,
        logger,
      })
    : null;
  if (health !== null && !health.ok) controller.setState("unavailable");
  logger.info("startup", { process: "worker" });
  try {
    await runWorkerDaemon({
      env: process.env,
      logger,
      health: controller,
      onShutdown: (handler) => {
        process.on("SIGINT", handler);
        process.on("SIGTERM", handler);
      },
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Worker daemon configuration invalid");
    process.exitCode = 1;
  } finally {
    if (health !== null && health.ok) {
      await health.close();
      logger.info("health_server", { action: "stopped" });
    }
  }
} else {
  const fixture = evaluateLocalFixture();
  const queueFixture = await runLocalQueueFixture();
  const htmlFixture = queueFixture.job.report;
  if (!htmlFixture) throw new Error("Offline report unavailable");

  // Deliberately no queue polling, network client, authentication, database connection
  // or listening socket: the health server exists only on the daemon branch above.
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
