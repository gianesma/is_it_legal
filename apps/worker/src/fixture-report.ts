import { PRODUCT_NAME } from "@site-compliance/shared";
import { DEFAULT_SCAN_LIMITS } from "@site-compliance/scanner-core";
import { evaluateLocalFixture } from "./fixture.js";
import { runLocalQueueFixture } from "./run-once.js";

/**
 * Configuration the report displays. It is passed in rather than read here, so the
 * hermetic check can supply the documented defaults while the normal worker runtime
 * keeps reporting its own validated configuration.
 */
export interface OfflineFixtureReportConfig {
  concurrency: number;
  requestsPerMinute: number;
}

/**
 * The single offline fixture path: synthetic rules fixture plus the in-memory queue
 * fixture. It composes only the memory repository and the local HTML fixture, so it
 * cannot open a pool, a socket, a health server or a network connection. Nothing here
 * reads the environment, the current directory or `.env`.
 */
export async function buildOfflineFixtureReport(config: OfflineFixtureReportConfig) {
  const fixture = evaluateLocalFixture();
  const queueFixture = await runLocalQueueFixture();
  const htmlFixture = queueFixture.job.report;
  if (!htmlFixture) throw new Error("Offline report unavailable");

  // Deliberately no queue polling, network client, authentication, database connection
  // or listening socket: the health server exists only on the daemon branch.
  return {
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
    concurrency: config.concurrency,
    requestsPerMinute: config.requestsPerMinute,
    limits: DEFAULT_SCAN_LIMITS,
  };
}
