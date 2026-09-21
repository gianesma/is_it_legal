import {
  managedScanJobSchema,
  scanSubmissionSchema,
  clientScopeHashSchema,
  opaqueJobIdSchema,
  publicScanError,
  deriveScanTerminalStatus,
  scanReportSchema,
  runningScanPhaseSchema,
} from "@site-compliance/shared";
import type {
  ManagedScanJob,
  ScanRequest,
  ScanReport,
  RunningScanPhase,
  PublicScanError,
  PublicScanErrorCode,
  ScanPhase,
} from "@site-compliance/shared";
import type { ScanRepository, ScanClaim } from "@site-compliance/database";
import { RepositoryUnavailableError } from "@site-compliance/database";
import { SecureTransportError } from "../transport/contracts.js";
import type { SecureTransportErrorCode } from "../transport/contracts.js";

export interface ScanExecutor {
  /** Trusted adapter; must await phase notifications. No executor is supplied by default. */
  execute(
    request: ScanRequest,
    context: {
      jobId: string;
      createdAt: string;
      startedAt: string;
      catalogVersion: ManagedScanJob["catalogVersion"];
      onPhase(phase: "collecting_evidence" | "evaluating"): Promise<void>;
      /** Aborts collection and evaluation; the caller must not persist anything afterwards. */
      signal?: AbortSignal;
    },
  ): Promise<ScanReport>;
}
/** Internal only: a cause can retain diagnostics, but never crosses the application boundary. */
export class ScanExecutionError extends Error {
  constructor(
    readonly code: PublicScanErrorCode,
    cause?: unknown,
  ) {
    super("Scan execution failed", { cause });
  }
}
const transportCodes: Record<SecureTransportErrorCode, PublicScanErrorCode> = {
  unsafe_url: "destination_blocked",
  unsafe_dns: "destination_blocked",
  unexpected_remote_address: "destination_blocked",
  unsafe_redirect: "destination_blocked",
  redirect_policy_blocked: "destination_blocked",
  dns_failed: "connection_failed",
  network_error: "connection_failed",
  tls_error: "connection_failed",
  timeout: "timeout",
  response_too_large: "scan_limit",
  scan_limit_exceeded: "scan_limit",
  redirect_limit: "scan_limit",
  concurrency_limit: "scan_limit",
  cancelled: "internal_error",
  method_not_allowed: "internal_error",
  unsupported_content_encoding: "connection_failed",
};
export function sanitizeScanFailure(error: unknown, phase: ScanPhase): PublicScanError {
  const code =
    error instanceof SecureTransportError
      ? transportCodes[error.code]
      : error instanceof ScanExecutionError
        ? error.code
        : "internal_error";
  try {
    return publicScanError(code, phase);
  } catch {
    return publicScanError("internal_error", phase);
  }
}
export type ValidationField =
  | "url"
  | "operatorCountry"
  | "targetMarkets"
  | "siteContext"
  | "catalogVersion"
  | "idempotencyKey"
  | "id";
export type ApplicationResult<T> =
  { ok: true; value: T } | { ok: false; error: PublicScanError; fields: ValidationField[] };
const failure = (error: PublicScanError, fields: ValidationField[] = []) => ({
  ok: false as const,
  error,
  fields,
});

export function createScanApplication(dependencies: {
  repository: ScanRepository;
  executor: ScanExecutor;
  id: () => string;
  claimToken: () => string;
  clock: () => string;
}) {
  const { repository, executor } = dependencies;
  const now = () => managedScanJobSchema.shape.updatedAt.parse(dependencies.clock());
  return {
    async submit(
      input: unknown,
    ): Promise<ApplicationResult<{ job: ManagedScanJob; reused: boolean }>> {
      const parsed = scanSubmissionSchema.safeParse(input);
      if (!parsed.success) {
        const allowed: readonly string[] = [
          "url",
          "operatorCountry",
          "targetMarkets",
          "siteContext",
          "catalogVersion",
          "idempotencyKey",
        ];
        const fields = new Set<ValidationField>();
        for (const field of allowed)
          if (parsed.error.issues.some((issue) => issue.path[0] === field)) {
            // Explicit allowlist prevents input names or Zod messages from entering the public error.
            if (
              field === "url" ||
              field === "operatorCountry" ||
              field === "targetMarkets" ||
              field === "siteContext" ||
              field === "catalogVersion" ||
              field === "idempotencyKey"
            )
              fields.add(field);
          }
        return failure(
          publicScanError(
            fields.has("catalogVersion") ? "unsupported_catalog" : "invalid_input",
            "waiting",
          ),
          [...fields],
        );
      }
      try {
        const timestamp = now();
        const job = managedScanJobSchema.parse({
          ...parsed.data,
          id: dependencies.id(),
          status: "queued",
          phase: "waiting",
          createdAt: timestamp,
          updatedAt: timestamp,
          attempt: 0,
        });
        const result = await repository.createJob(job);
        if (result.status === "conflict")
          return failure(publicScanError("idempotency_conflict", "waiting"));
        if (result.status === "rate_limited")
          return failure(
            publicScanError("rate_limited", "waiting", {
              retryAfterSeconds: result.retryAfterSeconds,
            }),
          );
        return { ok: true, value: { job: result.job, reused: result.status === "existing" } };
      } catch (error) {
        return failure(
          publicScanError(
            error instanceof RepositoryUnavailableError
              ? "repository_unavailable"
              : "internal_error",
            "waiting",
          ),
        );
      }
    },
    async read(id: unknown, clientScopeHash?: string): Promise<ApplicationResult<ManagedScanJob>> {
      const parsed = opaqueJobIdSchema.safeParse(id);
      if (!parsed.success) return failure(publicScanError("invalid_input", "waiting"), ["id"]);
      const scope =
        clientScopeHash === undefined
          ? undefined
          : clientScopeHashSchema.safeParse(clientScopeHash);
      if (scope && !scope.success)
        // An unusable scope reveals nothing about job existence.
        return failure(publicScanError("not_found", "waiting"));
      try {
        const job = await repository.findJob(parsed.data);
        if (
          !job ||
          (job.clientScopeHash ?? undefined) !== (scope?.success ? scope.data : undefined)
        )
          return failure(publicScanError("not_found", "waiting"));
        return { ok: true, value: job };
      } catch (error) {
        return failure(
          publicScanError(
            error instanceof RepositoryUnavailableError
              ? "repository_unavailable"
              : "internal_error",
            "waiting",
          ),
        );
      }
    },
    async runNext(): Promise<ApplicationResult<ManagedScanJob | null>> {
      let claim: ScanClaim | null;
      try {
        claim = await repository.claimNext(now(), dependencies.claimToken());
      } catch {
        return failure(publicScanError("internal_error", "waiting"));
      }
      if (!claim) return { ok: true, value: null };
      const { token, origin } = claim;
      let current = claim.job;
      let acceptingProgress = true;
      let progressFailed = false;
      let progress = Promise.resolve();
      let executorPhase: RunningScanPhase = "validating_target";
      const advance = async (phase: RunningScanPhase) => {
        const previous = runningScanPhaseSchema.options.indexOf(executorPhase);
        const next = runningScanPhaseSchema.options.indexOf(phase);
        if (next < previous || next > previous + 1) throw new ScanExecutionError("internal_error");
        executorPhase = phase;
        // Recovery replays the executor while preserving monotone persisted progress.
        const before = runningScanPhaseSchema.options.findIndex((item) => item === current.phase);
        const renewed = await repository.renewLease(current.id, token, origin.originHash);
        if (renewed.status !== "updated") throw new ScanExecutionError("internal_error");
        if (next < before) return;
        const result = await repository.updatePhase(current.id, token, phase, now());
        if (result.status !== "updated") throw new ScanExecutionError("internal_error");
        current = result.job;
      };
      try {
        const startedAt = current.startedAt;
        if (!startedAt) throw new ScanExecutionError("internal_error");
        const report = await executor.execute(structuredClone(current.request), {
          jobId: current.id,
          createdAt: current.createdAt,
          startedAt,
          catalogVersion: current.catalogVersion,
          onPhase(phase) {
            if (!acceptingProgress) return Promise.resolve();
            progress = progress.then(async () => {
              if (progressFailed) return;
              try {
                await advance(phase);
              } catch {
                progressFailed = true;
              }
            });
            return progress;
          },
        });
        acceptingProgress = false;
        await progress;
        if (progressFailed) throw new ScanExecutionError("internal_error");
        await advance("finalizing");
        const status = deriveScanTerminalStatus(report);
        if (status === "failed") throw new ScanExecutionError("internal_error");
        const finalizedReport = scanReportSchema.parse({
          ...report,
          job: { ...report.job, status },
        });
        const completed = await repository.completeJob(
          current.id,
          token,
          origin.originHash,
          finalizedReport,
          now(),
        );
        if (completed.status !== "updated")
          return failure(publicScanError("internal_error", current.phase));
        current = completed.job;
        return { ok: true, value: current };
      } catch (error) {
        acceptingProgress = false;
        await progress;
        try {
          // Clock failures cannot strand an otherwise writable in-memory job.
          let timestamp = current.updatedAt;
          try {
            const value = now();
            if (Date.parse(value) >= Date.parse(timestamp)) timestamp = value;
          } catch {
            /* retain last validated timestamp */
          }
          const saved = await repository.failJob(
            current.id,
            token,
            origin.originHash,
            sanitizeScanFailure(progressFailed ? undefined : error, current.phase),
            timestamp,
          );
          return saved.status === "updated"
            ? { ok: true, value: saved.job }
            : failure(publicScanError("internal_error", current.phase));
        } catch {
          // A failed persistence operation is not reported as a successful finalization.
          return failure(publicScanError("internal_error", current.phase));
        }
      }
    },
  };
}
