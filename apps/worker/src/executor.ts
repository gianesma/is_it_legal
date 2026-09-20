import { evaluateScanEvidence } from "@site-compliance/scanner-core";
import { createStaticHtmlCollector } from "@site-compliance/scanner-core/html";
import { createSecureHttpTransport } from "@site-compliance/scanner-core/transport";
import type { ScanExecutor } from "@site-compliance/scanner-core/application";
import type { ScanJob } from "@site-compliance/shared";

/** One secure transport session per scan: every SSRF budget applies per session. */
export function createScanExecutor(clock: () => string): ScanExecutor {
  return {
    async execute(request, context) {
      await context.onPhase("collecting_evidence");
      const job: ScanJob = {
        id: context.jobId,
        request,
        status: "running",
        createdAt: context.createdAt,
        startedAt: context.startedAt,
      };
      const collector = createStaticHtmlCollector({
        clock,
        transport: createSecureHttpTransport(),
      });
      const collected = await collector.collect(
        job,
        context.signal ?? new AbortController().signal,
      );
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
