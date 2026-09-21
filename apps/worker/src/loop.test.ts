import { describe, expect, it, vi } from "vitest";
import { createStructuredLogger, managedScanJobSchema } from "@site-compliance/shared";
import type { ManagedScanJob, ObservabilityEntry, ScanRequest } from "@site-compliance/shared";
import { createMemoryScanRepository, originKeySha256 } from "@site-compliance/database";
import type { ScanReport } from "@site-compliance/shared";
import { evaluateCollectedEvidence } from "./evaluate.js";
import { ScanExecutionError } from "@site-compliance/scanner-core/application";
import type { ScanExecutor } from "@site-compliance/scanner-core/application";
import { runWorkerLoop } from "./loop.js";
import type { WorkerLogger } from "./loop.js";

const time = "2026-09-20T09:00:00.000Z";

function queuedJob(id: string): ManagedScanJob {
  return managedScanJobSchema.parse({
    id,
    request: {
      url: "https://example.com/",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "FR" }],
    },
    status: "queued",
    phase: "waiting",
    catalogVersion: "1.1.0",
    createdAt: time,
    updatedAt: time,
    attempt: 0,
  });
}

function reportFor(context: {
  jobId: string;
  request: ScanRequest;
  createdAt: string;
  startedAt: string;
  catalogVersion: ManagedScanJob["catalogVersion"];
}): ScanReport {
  return evaluateCollectedEvidence({
    job: {
      id: context.jobId,
      request: context.request,
      status: "partial",
      createdAt: context.createdAt,
      startedAt: context.startedAt,
      finishedAt: time,
    },
    evidence: [],
    evaluatedAt: time,
    limitations: ["Offline loop fixture"],
    catalogVersion: context.catalogVersion,
  });
}

function makeSleep() {
  const delays: number[] = [];
  const waiters = new Set<() => void>();
  const sleep = vi.fn((ms: number, signal: AbortSignal) => {
    delays.push(ms);
    if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
    return new Promise<void>((resolve, reject) => {
      const onAbort = () => {
        waiters.delete(done);
        reject(new DOMException("Aborted", "AbortError"));
      };
      const done = () => {
        signal.removeEventListener("abort", onAbort);
        resolve();
      };
      signal.addEventListener("abort", onAbort, { once: true });
      waiters.add(done);
    });
  });
  return {
    delays,
    sleep,
    release() {
      const pending = [...waiters];
      waiters.clear();
      pending.forEach((done) => done());
    },
    pending: () => waiters.size,
  };
}

const flush = async (rounds = 12) => {
  for (let index = 0; index < rounds; index++) await Promise.resolve();
};

function makeLogger() {
  const events: ObservabilityEntry[] = [];
  // The real closed-schema logger: unknown events or fields would throw in the test.
  const logger: WorkerLogger = createStructuredLogger((entry) => {
    // The schema parse happens before the sink, so this cast is safe by construction.
    events.push(entry as ObservabilityEntry);
  });
  return { logger, events };
}

interface Harness {
  repository: ReturnType<typeof createMemoryScanRepository>;
  controller: AbortController;
  sleep: ReturnType<typeof makeSleep>;
  events: ReturnType<typeof makeLogger>["events"];
  loop: Promise<void>;
}

async function startLoop(
  executor: ScanExecutor,
  seed?: (repository: ReturnType<typeof createMemoryScanRepository>) => void | Promise<void>,
): Promise<Harness> {
  const repository = createMemoryScanRepository();
  const controller = new AbortController();
  const sleep = makeSleep();
  const { logger, events } = makeLogger();
  await seed?.(repository);
  const loop = runWorkerLoop({
    repository,
    executor,
    clock: () => time,
    claimToken: () => "claim-token",
    sleep: sleep.sleep,
    logger,
    signal: controller.signal,
    heartbeatMs: 100,
    emptyQueueDelayMs: 1000,
    repositoryErrorDelayMs: 2000,
    maxBackoffMs: 10000,
  });
  return { repository, controller, sleep, events, loop };
}

async function stop(harness: Harness) {
  harness.controller.abort();
  harness.sleep.release();
  await harness.loop;
}

describe("runWorkerLoop", () => {
  it("claims a queued job, advances phases monotonically and persists a partial report", async () => {
    const executor: ScanExecutor = {
      async execute(request, context) {
        await context.onPhase("collecting_evidence");
        await context.onPhase("evaluating");
        return reportFor({ ...context, request });
      },
    };
    const phases: string[] = [];
    const harness = await startLoop(executor, async (repository) => {
      const original = repository.updatePhase.bind(repository);
      repository.updatePhase = async (id, token, phase, updatedAt) => {
        phases.push(phase);
        return original(id, token, phase, updatedAt);
      };
      await repository.createJob(queuedJob("job-a"));
    });
    await flush();
    const job = await harness.repository.findJob("job-a");
    expect(job?.status).toBe("partial");
    expect(job?.report).toBeTruthy();
    expect(phases).toEqual(["collecting_evidence", "evaluating", "finalizing"]);
    await stop(harness);
    expect(
      harness.events.some((item) => item.event === "job_terminal" && item.status === "partial"),
    ).toBe(true);
    expect(JSON.stringify(harness.events)).not.toMatch(/https?:\/\/|claim-token|token|job-a/i);
    // The canonical-origin digest never reaches logs: events carry codes and counts only.
    expect(JSON.stringify(harness.events)).not.toContain(originKeySha256("https://example.com/"));
  });

  it("fails a job with a sanitized public error and no report", async () => {
    const executor: ScanExecutor = {
      async execute() {
        throw new ScanExecutionError("timeout");
      },
    };
    const harness = await startLoop(executor, async (repository) => {
      await repository.createJob(queuedJob("job-a"));
    });
    await flush();
    const job = await harness.repository.findJob("job-a");
    expect(job?.status).toBe("failed");
    expect(job?.error?.code).toBe("timeout");
    expect(job?.report).toBeUndefined();
    await stop(harness);
    expect(
      harness.events.some((item) => item.event === "job_terminal" && item.status === "failed"),
    ).toBe(true);
    expect(JSON.stringify(harness.events)).not.toContain("https://");
  });

  it("renews the lease periodically without overlapping renewals", async () => {
    let activeRenewals = 0;
    let maxActiveRenewals = 0;
    let releaseExecutor: (() => void) | undefined;
    const executorGate = new Promise<void>((resolve) => {
      releaseExecutor = resolve;
    });
    const executor: ScanExecutor = {
      async execute(request, context) {
        await context.onPhase("collecting_evidence");
        await context.onPhase("evaluating");
        await executorGate;
        return reportFor({ ...context, request });
      },
    };
    let renew: ReturnType<typeof vi.spyOn> | undefined;
    const harness = await startLoop(executor, async (repository) => {
      const originalRenew = repository.renewLease.bind(repository);
      renew = vi
        .spyOn(repository, "renewLease")
        .mockImplementation(async (id, token, originHash) => {
          activeRenewals++;
          maxActiveRenewals = Math.max(maxActiveRenewals, activeRenewals);
          const result = await originalRenew(id, token, originHash);
          activeRenewals--;
          return result;
        });
      await repository.createJob(queuedJob("job-a"));
    });
    await flush();
    harness.sleep.release();
    await flush();
    harness.sleep.release();
    await flush();
    releaseExecutor?.();
    await flush();
    expect(renew).toHaveBeenCalledTimes(2);
    expect(maxActiveRenewals).toBe(1);
    expect((await harness.repository.findJob("job-a"))?.status).toBe("partial");
    await stop(harness);
  });

  it("aborts the executor on ownership loss and persists nothing", async () => {
    let aborted = false;
    const executor: ScanExecutor = {
      async execute(_request, context) {
        await new Promise<void>((_, reject) =>
          context.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new DOMException("Aborted", "AbortError"));
          }),
        );
        throw new Error("unreachable");
      },
    };
    let completeSpy: ReturnType<typeof vi.spyOn> | undefined;
    const harness = await startLoop(executor, async (repository) => {
      completeSpy = vi.spyOn(repository, "completeJob");
      repository.renewLease = vi.fn(async () => ({ status: "ownership_lost" as const }));
      await repository.createJob(queuedJob("job-a"));
    });
    await flush();
    harness.sleep.release();
    await flush();
    expect(aborted).toBe(true);
    expect(completeSpy).not.toHaveBeenCalled();
    expect((await harness.repository.findJob("job-a"))?.status).toBe("running");
    expect(harness.events.some((item) => item.event === "job_interrupted")).toBe(true);
    await stop(harness);
  });

  it("stops acquiring on shutdown, aborts the active scan and leaves the job recoverable", async () => {
    let aborted = false;
    const executor: ScanExecutor = {
      async execute(_request, context) {
        await new Promise<void>((_, reject) =>
          context.signal?.addEventListener("abort", () => {
            aborted = true;
            reject(new DOMException("Aborted", "AbortError"));
          }),
        );
        throw new Error("unreachable");
      },
    };
    const harness = await startLoop(executor, async (repository) => {
      await repository.createJob(queuedJob("job-a"));
    });
    await flush();
    harness.controller.abort();
    await flush();
    expect(aborted).toBe(true);
    expect((await harness.repository.findJob("job-a"))?.status).toBe("running");
    await stop(harness);
  });

  it("backs off with a bounded growing delay on an empty queue", async () => {
    const harness = await startLoop({
      execute: async () =>
        reportFor({
          jobId: "x",
          request: {
            url: "https://example.com/",
            operatorCountry: "IT",
            targetMarkets: [{ kind: "country", countryCode: "FR" }],
          },
          createdAt: time,
          startedAt: time,
          catalogVersion: "1.1.0",
        }),
    });
    await flush();
    for (let round = 0; round < 4; round++) {
      harness.sleep.release();
      await flush();
    }
    expect(harness.sleep.delays.slice(0, 4)).toEqual([1000, 2000, 4000, 8000]);
    expect(harness.sleep.delays[4]).toBe(10000);
    expect(harness.sleep.pending()).toBe(1);
    await stop(harness);
    // Successful empty polling is never logged at all.
    expect(harness.events).toHaveLength(0);
  });

  it("retries after transient claim failures with a bounded delay", async () => {
    const executor: ScanExecutor = {
      async execute(request, context) {
        await context.onPhase("collecting_evidence");
        await context.onPhase("evaluating");
        return reportFor({ ...context, request });
      },
    };
    let attempts = 0;
    const harness = await startLoop(executor, async (repository) => {
      const originalClaim = repository.claimNext.bind(repository);
      repository.claimNext = vi.fn(async (claimedAt, token) => {
        attempts++;
        if (attempts <= 2) throw new Error("repository unavailable");
        return originalClaim(claimedAt, token);
      });
      await repository.createJob(queuedJob("job-a"));
    });
    await flush();
    harness.sleep.release();
    await flush();
    harness.sleep.release();
    await flush();
    expect(attempts).toBeGreaterThanOrEqual(3);
    expect(harness.sleep.delays.slice(0, 2)).toEqual([2000, 2000]);
    expect((await harness.repository.findJob("job-a"))?.status).toBe("partial");
    expect(
      harness.events.some((item) => item.event === "error" && item.code === "claim_failed"),
    ).toBe(true);
    await stop(harness);
  });
});
