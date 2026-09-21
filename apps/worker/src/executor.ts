import { createStaticHtmlCollector } from "@site-compliance/scanner-core/html";
import {
  createOriginPacer,
  createSecureHttpTransport,
} from "@site-compliance/scanner-core/transport";
import type { ScanExecutor } from "@site-compliance/scanner-core/application";
import { DEFAULT_SCAN_USER_AGENT } from "@site-compliance/shared";
import type { ScanJob } from "@site-compliance/shared";
import { evaluateCollectedEvidence } from "./evaluate.js";

export interface ScanExecutorOptions {
  /** Validated identifiable User-Agent; the shared default never impersonates a browser. */
  userAgent?: string;
  /** robots.txt evaluated once before the homepage (crawler etiquette opt-in). */
  robotsEnabled?: boolean;
  /** Minimum interval between requests to the same origin; 0 disables pacing. */
  pacingMinIntervalMs?: number;
}

/** One secure transport session per scan: every SSRF budget applies per session. */
export function createScanExecutor(
  clock: () => string,
  options: ScanExecutorOptions = {},
): ScanExecutor {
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
        transport: createSecureHttpTransport(
          undefined,
          options.userAgent === undefined ? undefined : { userAgent: options.userAgent },
        ),
        ...(options.robotsEnabled === true
          ? {
              robots: {
                enabled: true as const,
                userAgent: options.userAgent ?? DEFAULT_SCAN_USER_AGENT,
              },
            }
          : {}),
        ...(options.pacingMinIntervalMs !== undefined
          ? { pacer: createOriginPacer({ minIntervalMs: options.pacingMinIntervalMs }) }
          : {}),
      });
      const collected = await collector.collect(
        job,
        context.signal ?? new AbortController().signal,
      );
      await context.onPhase("evaluating");
      return evaluateCollectedEvidence({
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
