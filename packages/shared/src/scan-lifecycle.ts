import { z } from "zod";
import { accountIdSchema } from "./account.js";
import { scanJobSchema, scanReportSchema, scanRequestSchema } from "./domain.js";
import { htmlCollectionEvidenceSchema, htmlEvidenceSchema } from "./html.js";

/**
 * The terminal states that carry a report, and therefore the only scans whose report can be sold.
 * A `failed` scan produced nothing to unlock, so no purchase attempt is ever opened for one, and
 * the two successful states are exactly the ones `deriveScanTerminalStatus` can return together
 * with a stored report.
 */
export const SELLABLE_SCAN_STATUSES: readonly string[] = Object.freeze(["completed", "partial"]);

/** Finalization only: invalid/absent reports fail; assessment outcomes never imply incompleteness.
 * A report's existing partial status preserves the executor's explicit coverage declaration.
 * Historical report schemas remain unchanged; no free-text reason or limitation is interpreted.
 */
export function deriveScanTerminalStatus(input: unknown): "completed" | "partial" | "failed" {
  const parsed = scanReportSchema.safeParse(input);
  if (!parsed.success) return "failed";
  const report = parsed.data;
  if (!htmlCollectionEvidenceSchema.safeParse(report.evidence).success) return "failed";
  const incomplete = report.evidence.some((evidence) => {
    if (evidence.collector.id === "http-transport" && evidence.collector.version === "1.0.0")
      return (
        evidence.data.partial === true ||
        (typeof evidence.data.errorCode === "string" && evidence.data.errorCode.length > 0)
      );
    if (evidence.collector.id !== "html-static") return false;
    const data = htmlEvidenceSchema.parse(evidence).data;
    switch (data.recordType) {
      case "scan":
        return (
          data.status === "partial" ||
          data.pendingUrls > 0 ||
          data.queueTruncated ||
          data.pagesObserved < data.pagesAttempted
        );
      case "page":
        return (
          data.analysisStatus !== "complete" ||
          data.truncated ||
          data.titleTruncated ||
          data.parseErrors > 0 ||
          data.linksRetained < data.linksObserved ||
          data.formsRetained < data.formsObserved ||
          data.resourcesRetained < data.resourcesObserved ||
          data.indicatorsRetained < data.indicatorsObserved
        );
      case "form":
        return data.truncated || data.snippetTruncated || data.fieldsRetained < data.fieldsObserved;
      case "field":
        return data.labelTruncated;
      case "link":
        return data.textTruncated;
      case "company_indicator":
      case "resource":
        return false;
      default: {
        const exhaustive: never = data;
        return exhaustive;
      }
    }
  });
  return report.job.status === "partial" || incomplete ? "partial" : "completed";
}

/** 1.4.0 is the additive contact-form catalog; earlier versions remain for explicit replay. */
export const supportedCatalogSchema = z.enum(["1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0"]);
export const opaqueJobIdSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_-]+$/);
export const idempotencyKeySchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9_.:-]+$/);
/** SHA-256 of the anonymous client cookie token; the raw token is never persisted. */
export const clientScopeHashSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const scanPhaseSchema = z.enum([
  "waiting",
  "validating_target",
  "collecting_evidence",
  "evaluating",
  "finalizing",
  "completed",
]);
export const runningScanPhaseSchema = z.enum([
  "validating_target",
  "collecting_evidence",
  "evaluating",
  "finalizing",
]);
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Additive boundary: historical requests/reports retain their original schemas. */
export const canonicalScanRequestSchema = scanRequestSchema
  .superRefine((request, context) => {
    if (
      request.targetMarkets.some((market) => market.kind === "worldwide") &&
      request.targetMarkets.some((market) => market.kind !== "worldwide")
    )
      context.addIssue({
        code: "custom",
        path: ["targetMarkets"],
        message: "Ambiguous worldwide scope",
      });
  })
  .transform((request) => ({
    ...request,
    targetMarkets: [
      ...new Map(request.targetMarkets.map((market) => [JSON.stringify(market), market])).values(),
    ].sort((a, b) => compare(JSON.stringify(a), JSON.stringify(b))),
    ...(request.siteContext
      ? {
          siteContext: {
            ...request.siteContext,
            declaredProcessing: [...new Set(request.siteContext.declaredProcessing)].sort(compare),
          },
        }
      : {}),
  }));
export const scanSubmissionSchema = z
  .object({
    ...scanRequestSchema.shape,
    // Resolved here, before job creation: the persisted version stays stable across
    // queueing, replay and future catalog updates, and participates in the canonical key.
    catalogVersion: supportedCatalogSchema.default("1.4.0"),
    idempotencyKey: idempotencyKeySchema.optional(),
    clientScopeHash: clientScopeHashSchema.optional(),
  })
  .transform((input, context) => {
    const request = canonicalScanRequestSchema.safeParse(input);
    if (!request.success) {
      for (const issue of request.error.issues)
        context.addIssue({ code: "custom", path: issue.path, message: "Invalid scan request" });
      return z.NEVER;
    }
    return {
      request: request.data,
      catalogVersion: input.catalogVersion,
      ...(input.idempotencyKey !== undefined ? { idempotencyKey: input.idempotencyKey } : {}),
      ...(input.clientScopeHash !== undefined ? { clientScopeHash: input.clientScopeHash } : {}),
    };
  });
export const publicScanErrorCodeSchema = z.enum([
  "invalid_input",
  "destination_blocked",
  "connection_failed",
  "timeout",
  "scan_limit",
  "internal_error",
  "repository_unavailable",
  "unsupported_catalog",
  "idempotency_conflict",
  "not_found",
  "rate_limited",
]);
const messages = Object.freeze({
  invalid_input: "Controlla i dati della richiesta.",
  destination_blocked: "La destinazione non può essere analizzata.",
  connection_failed: "Non è stato possibile raggiungere il sito.",
  timeout: "Il tempo disponibile per la scansione è terminato.",
  scan_limit: "È stato raggiunto un limite della scansione.",
  internal_error: "Non è stato possibile completare l'operazione.",
  repository_unavailable: "Il servizio è temporaneamente non disponibile. Riprova più tardi.",
  unsupported_catalog: "La versione richiesta dei controlli non è disponibile.",
  idempotency_conflict: "La chiave è già associata a una richiesta diversa.",
  not_found: "La scansione richiesta non è disponibile.",
  rate_limited: "Troppe richieste. Riprova più tardi.",
});
export const publicScanErrorSchema = z
  .object({
    code: publicScanErrorCodeSchema,
    message: z.string(),
    retryable: z.boolean(),
    phase: scanPhaseSchema,
    retryAfterSeconds: z.number().int().min(1).max(3600).optional(),
  })
  .strict()
  .refine(
    (error) =>
      error.message === messages[error.code] &&
      error.retryable ===
        ["connection_failed", "timeout", "repository_unavailable"].includes(error.code),
    "Invalid public error",
  )
  .refine(
    (error) => (error.code === "rate_limited") === (error.retryAfterSeconds !== undefined),
    "Invalid rate limit response",
  );
export function publicScanError(
  code: z.infer<typeof publicScanErrorCodeSchema>,
  phase: z.infer<typeof scanPhaseSchema>,
  options?: { retryAfterSeconds?: number },
) {
  return publicScanErrorSchema.parse({
    code,
    phase,
    message: messages[code],
    retryable: ["connection_failed", "timeout", "repository_unavailable"].includes(code),
    ...(options?.retryAfterSeconds !== undefined
      ? { retryAfterSeconds: options.retryAfterSeconds }
      : {}),
  });
}

/** Same ScanJob enriched for scheduling; completed/partial both mean execution with a report. */
export const managedScanJobSchema = scanJobSchema
  .safeExtend({
    id: opaqueJobIdSchema,
    request: canonicalScanRequestSchema,
    status: z.enum(["queued", "running", "completed", "partial", "failed"]),
    phase: scanPhaseSchema,
    catalogVersion: supportedCatalogSchema,
    updatedAt: z.iso.datetime(),
    attempt: z.number().int().nonnegative(),
    idempotencyKey: idempotencyKeySchema.optional(),
    clientScopeHash: clientScopeHashSchema.optional(),
    /** Set once by a successful claim and never changed: reports keep the job schema as it was. */
    accountId: accountIdSchema.optional(),
    report: scanReportSchema.optional(),
    error: publicScanErrorSchema.optional(),
  })
  .superRefine((job, context) => {
    const issue = () =>
      context.addIssue({ code: "custom", message: "Inconsistent managed scan state" });
    const succeeded = job.status === "completed" || job.status === "partial";
    if (
      Date.parse(job.updatedAt) < Date.parse(job.createdAt) ||
      (job.startedAt && Date.parse(job.updatedAt) < Date.parse(job.startedAt)) ||
      (job.finishedAt && job.finishedAt !== job.updatedAt)
    )
      issue();
    if (
      job.status === "queued" &&
      (job.phase !== "waiting" || job.attempt !== 0 || job.updatedAt !== job.createdAt)
    )
      issue();
    if (job.status !== "queued" && (!job.startedAt || job.attempt < 1)) issue();
    if (succeeded !== Boolean(job.report) || (job.status === "failed") !== Boolean(job.error))
      issue();
    if (succeeded !== (job.phase === "completed")) issue();
    if (
      (job.status === "running" || job.status === "failed") &&
      !runningScanPhaseSchema.safeParse(job.phase).success
    )
      issue();
    if (job.error && job.error.phase !== job.phase) issue();
    if (job.report && deriveScanTerminalStatus(job.report) !== job.status) issue();
    if (job.failureCode !== undefined) issue(); // Legacy code stays in legacy reports; application uses one public taxonomy.
    if (
      job.report &&
      (job.report.job.id !== job.id ||
        job.report.job.status !== job.status ||
        job.report.job.createdAt !== job.createdAt ||
        job.report.job.startedAt !== job.startedAt ||
        JSON.stringify(canonicalScanRequestSchema.parse(job.report.job.request)) !==
          JSON.stringify(job.request) ||
        job.report.evaluationRun?.catalogVersion !== job.catalogVersion ||
        Date.parse(job.report.generatedAt) > Date.parse(job.updatedAt))
    )
      issue();
  });
export type ScanSubmission = z.infer<typeof scanSubmissionSchema>;
export type ManagedScanJob = z.infer<typeof managedScanJobSchema>;
export type ScanPhase = z.infer<typeof scanPhaseSchema>;
export type RunningScanPhase = z.infer<typeof runningScanPhaseSchema>;
export type PublicScanError = z.infer<typeof publicScanErrorSchema>;
export type PublicScanErrorCode = z.infer<typeof publicScanErrorCodeSchema>;

/** Catalog version participates in idempotency; ID, timestamps and key do not. */
export function canonicalSubmissionKey(input: Pick<ManagedScanJob, "request" | "catalogVersion">) {
  return JSON.stringify({
    request: canonicalScanRequestSchema.parse(input.request),
    catalogVersion: supportedCatalogSchema.parse(input.catalogVersion),
  });
}
