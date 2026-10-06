import { parseWorkerEnv } from "@site-compliance/shared";
import { buildOfflineFixtureReport } from "./fixture-report.js";

/**
 * Hermetic entrypoint for `worker:check`. It exists so the check never depends on where it
 * is started, on a local `.env`, or on daemon/network/health variables present in the
 * environment:
 *
 * - it never loads `.env` (no `loadEnvFile`, no `.env` path, no cwd dependence);
 * - it imports no daemon, health, executor or PostgreSQL module, so a pool, a listening
 *   socket and a network connection are not reachable from here;
 * - it runs the offline fixture path directly and returns, so the daemon loop is never
 *   entered even with WORKER_RUN_DAEMON, SCAN_NETWORK_ENABLED and SCAN_REPOSITORY set;
 * - it prints no environment value, no cause and no secret.
 *
 * `parseWorkerEnv({})` is called with an explicit empty object: the documented defaults
 * are used, so the printed configuration is identical in every environment. The daemon
 * branch in index.ts keeps reading the real environment and keeps honouring its opt-ins.
 */
try {
  const config = parseWorkerEnv({});
  const report = await buildOfflineFixtureReport({
    concurrency: config.WORKER_CONCURRENCY,
    requestsPerMinute: config.SCAN_REQUESTS_PER_MINUTE,
  });
  console.info(JSON.stringify(report));
} catch {
  // A failure must stay diagnosable without echoing configuration or a native cause.
  console.error("Offline worker fixture check failed");
  process.exitCode = 1;
}
