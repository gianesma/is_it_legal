import {
  deriveScanTerminalStatus,
  runningScanPhaseSchema,
  scanReportSchema,
} from "@site-compliance/shared";
import type { RunningScanPhase } from "@site-compliance/shared";
import type { ScanClaim, ScanRepository } from "@site-compliance/database";
import type { ScanExecutor } from "@site-compliance/scanner-core/application";
import { sanitizeScanFailure, ScanExecutionError } from "@site-compliance/scanner-core/application";

export interface WorkerLogger {
  info(event: string, fields?: Record<string, string | number | boolean>): void;
  error(event: string, fields?: Record<string, string | number | boolean>): void;
}

export function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export const WORKER_LOOP_DEFAULTS = Object.freeze({
  heartbeatMs: 15_000,
  emptyQueueDelayMs: 1_000,
  repositoryErrorDelayMs: 2_000,
  maxBackoffMs: 10_000,
});

export interface WorkerLoopDependencies {
  repository: ScanRepository;
  executor: ScanExecutor;
  clock: () => string;
  claimToken: () => string;
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  logger: WorkerLogger;
  signal: AbortSignal;
  heartbeatMs?: number;
  emptyQueueDelayMs?: number;
  repositoryErrorDelayMs?: number;
  maxBackoffMs?: number;
}

/** Ownership loss interrupts execution: the job recovers at lease expiry. */
class OwnershipLostError extends Error {
  constructor() {
    super("Ownership lost");
  }
}

/** Concurrency 1: one claim at a time, bounded backoff, no overlapping heartbeats. */
export async function runWorkerLoop(deps: WorkerLoopDependencies): Promise<void> {
  const heartbeatMs = deps.heartbeatMs ?? WORKER_LOOP_DEFAULTS.heartbeatMs;
  const emptyQueueDelayMs = deps.emptyQueueDelayMs ?? WORKER_LOOP_DEFAULTS.emptyQueueDelayMs;
  const repositoryErrorDelayMs =
    deps.repositoryErrorDelayMs ?? WORKER_LOOP_DEFAULTS.repositoryErrorDelayMs;
  const maxBackoffMs = deps.maxBackoffMs ?? WORKER_LOOP_DEFAULTS.maxBackoffMs;
  let emptyStreak = 0;
  for (;;) {
    if (deps.signal.aborted) return;
    let claim: ScanClaim | null;
    try {
      claim = await deps.repository.claimNext(deps.clock(), deps.claimToken());
    } catch {
      if (deps.signal.aborted) return;
      deps.logger.error("claim_failed");
      await backoff(deps.sleep, repositoryErrorDelayMs, deps.signal);
      continue;
    }
    if (deps.signal.aborted) return;
    if (!claim) {
      emptyStreak++;
      const delay = Math.min(emptyQueueDelayMs * 2 ** (emptyStreak - 1), maxBackoffMs);
      deps.logger.info("queue_empty", { backoffMs: delay, streak: emptyStreak });
      await backoff(deps.sleep, delay, deps.signal);
      continue;
    }
    emptyStreak = 0;
    await processClaim(deps, claim, heartbeatMs);
  }
}

async function backoff(
  sleep: WorkerLoopDependencies["sleep"],
  delay: number,
  signal: AbortSignal,
): Promise<void> {
  try {
    await sleep(delay, signal);
  } catch {
    /* aborted: the outer loop exits */
  }
}

async function processClaim(
  deps: WorkerLoopDependencies,
  claim: ScanClaim,
  heartbeatMs: number,
): Promise<void> {
  const job = claim.job;
  const startedAt = job.startedAt;
  if (!startedAt) {
    // Schema-valid running jobs always carry a start; a defensive failure stays sanitized.
    await deps.repository.failJob(
      job.id,
      claim.token,
      sanitizeScanFailure(undefined, "validating_target"),
      deps.clock(),
    );
    return;
  }
  const controller = new AbortController();
  const onShutdown = () => controller.abort();
  deps.signal.addEventListener("abort", onShutdown, { once: true });
  let owned = true;
  let renewing = false;
  const heartbeat = (async () => {
    for (;;) {
      try {
        await deps.sleep(heartbeatMs, controller.signal);
      } catch {
        return;
      }
      if (!owned || controller.signal.aborted) return;
      if (renewing) continue;
      renewing = true;
      try {
        const result = await deps.repository.renewLease(job.id, claim.token);
        if (result.status !== "updated") {
          owned = false;
          controller.abort();
          return;
        }
      } catch {
        /* transient renewal failure: the next heartbeat retries */
      } finally {
        renewing = false;
      }
    }
  })();
  let phase: RunningScanPhase = "validating_target";
  const advance = async (next: "collecting_evidence" | "evaluating" | "finalizing") => {
    const currentIndex = runningScanPhaseSchema.options.indexOf(phase);
    const nextIndex = runningScanPhaseSchema.options.indexOf(next);
    if (nextIndex < currentIndex || nextIndex > currentIndex + 1)
      throw new ScanExecutionError("internal_error");
    phase = next;
    const persistedIndex = runningScanPhaseSchema.options.findIndex((item) => item === job.phase);
    if (nextIndex <= persistedIndex) return;
    const result = await deps.repository.updatePhase(job.id, claim.token, next, deps.clock());
    if (result.status !== "updated") throw new OwnershipLostError();
  };
  const stopHeartbeat = async () => {
    owned = false;
    controller.abort();
    deps.signal.removeEventListener("abort", onShutdown);
    await heartbeat;
  };
  try {
    const report = await deps.executor.execute(structuredClone(job.request), {
      jobId: job.id,
      createdAt: job.createdAt,
      startedAt,
      catalogVersion: job.catalogVersion,
      signal: controller.signal,
      onPhase: (next) => advance(next),
    });
    if (controller.signal.aborted) return;
    await advance("finalizing");
    const status = deriveScanTerminalStatus(report);
    const finalized = scanReportSchema.parse({ ...report, job: { ...report.job, status } });
    const result = await deps.repository.completeJob(job.id, claim.token, finalized, deps.clock());
    if (result.status !== "updated") return;
    deps.logger.info("scan_completed", { jobId: job.id, status, attempt: job.attempt });
  } catch (error) {
    if (controller.signal.aborted || error instanceof OwnershipLostError) {
      deps.logger.info("scan_interrupted", { jobId: job.id, attempt: job.attempt });
      return;
    }
    const result = await deps.repository.failJob(
      job.id,
      claim.token,
      sanitizeScanFailure(error, phase),
      deps.clock(),
    );
    if (result.status !== "updated") return;
    deps.logger.info("scan_failed", { jobId: job.id, phase, attempt: job.attempt });
  } finally {
    await stopHeartbeat();
  }
}
