import { createMemoryScanRepository } from "@site-compliance/database";
import {
  createScanApplication,
  ScanExecutionError,
} from "@site-compliance/scanner-core/application";
import type { ScanExecutor } from "@site-compliance/scanner-core/application";
import { evaluateScanEvidence } from "@site-compliance/scanner-core";
import { collectLocalHtmlFixture } from "./html-fixture.js";

/** Fixed offline pages only. Unknown input never falls back to a real scanner. */
export function createOfflineFixtureExecutor(clock: () => string): ScanExecutor {
  return {
    async execute(request, context) {
      if (request.url !== "https://example.com/")
        throw new ScanExecutionError("destination_blocked");
      await context.onPhase("collecting_evidence");
      const job = {
        id: context.jobId,
        request,
        status: "running" as const,
        createdAt: context.createdAt,
        startedAt: context.startedAt,
      };
      const collected = await collectLocalHtmlFixture(job, clock);
      await context.onPhase("evaluating");
      return evaluateScanEvidence({
        job: {
          ...job,
          status: collected.coverage === "complete" ? "completed" : "partial",
          finishedAt: clock(),
        },
        evidence: collected.evidence,
        evaluatedAt: clock(),
        limitations: collected.limitations,
        catalogVersion: context.catalogVersion,
      });
    },
  };
}

/** Demonstration queue in one process; no polling, CLI input, persistence or real network. */
export async function runLocalQueueFixture() {
  const clock = () => "2026-09-19T09:00:00Z";
  const repository = createMemoryScanRepository();
  const application = createScanApplication({
    repository,
    executor: createOfflineFixtureExecutor(clock),
    clock,
    id: () => "offline-job",
    claimToken: () => "offline-claim",
  });
  const submitted = await application.submit({
    url: "https://example.com/",
    operatorCountry: "IT",
    targetMarkets: [{ kind: "country", countryCode: "GB" }],
    catalogVersion: "1.1.0",
    idempotencyKey: "offline-demo",
  });
  if (!submitted.ok) throw new Error("Offline queue submission failed");
  const executed = await application.runNext();
  if (!executed.ok || !executed.value?.report) throw new Error("Offline queue execution failed");
  const empty = await application.runNext();
  if (!empty.ok || empty.value !== null) throw new Error("Offline queue did not drain");
  return { job: executed.value, emptyQueue: true };
}
