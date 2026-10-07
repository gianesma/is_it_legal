import { z } from "zod";
import {
  evaluationSummarySchema,
  riskLevelSchema,
  summarizeEvaluations,
  versionSchema,
} from "./domain.js";
import type { ScanReport } from "./domain.js";
import { AUDIT_DISCLAIMER } from "./identity.js";
import { managedScanJobSchema } from "./scan-lifecycle.js";
import type { ManagedScanJob } from "./scan-lifecycle.js";

/**
 * Declared here rather than in `domain.ts`: that file is covered by the published rules
 * publications, whose digests lock its exact contents, so an additive type alias there would
 * need a new reviewed catalog version for no semantic change at all.
 */
type EvaluationSummary = z.infer<typeof evaluationSummarySchema>;

/**
 * The free projection of a terminal scan: the ONLY terminal payload an anonymous caller, or an
 * owner without an entitlement, ever receives.
 *
 * It is built here, on the server, from the stored report, and its field set is closed. The full
 * report never travels alongside it: the future on-screen "blur" is a presentation of *this*
 * object, never a hidden copy of the complete one. Nothing below is a verdict, a legal assessment
 * or a certification, and every value that could identify an individual control, its rationale,
 * its evidence, its source or its suggested correction is deliberately absent.
 *
 * The redaction rule for the destination is the existing one — scheme, port, path, query and
 * credentials are dropped, only the host name survives — and it lives here so the preview and the
 * on-screen presenter share exactly one implementation.
 */

export const REPORT_PREVIEW_SCHEMA_VERSION = "1.0.0" as const;

/**
 * The complete, closed set of general messages a preview can carry. A message is never assembled
 * from report text: the whole point of the projection is that no report string can reach it.
 */
export const REPORT_PREVIEW_MESSAGES = Object.freeze({
  attention:
    "Sono stati osservati aspetti che richiedono attenzione: il quadro non è una conclusione e richiede una revisione qualificata.",
  technical_error:
    "Alcuni controlli non sono stati completati per un errore tecnico: il quadro osservato è incompleto.",
  human_review: "Alcuni aspetti richiedono una verifica umana prima di qualunque conclusione.",
  partial_coverage:
    "La raccolta è parziale: il quadro osservato non copre l'intero sito e la copertura parziale prevale su ogni lettura positiva.",
  no_concern_observed:
    "Nei controlli applicati non è stato osservato alcun problema tecnico: il quadro resta un'osservazione statica limitata e non esclude rischi fuori dall'ambito osservato.",
} as const);

export type ReportPreviewMessageLevel = keyof typeof REPORT_PREVIEW_MESSAGES;

/**
 * General limitations, identical for every preview: they exist so that a preview is never read as
 * a verdict. Like the messages, they are contract constants and never report text.
 */
export const REPORT_PREVIEW_LIMITATIONS = Object.freeze([
  "Questa è una proiezione parziale del report completo: non è un verdetto, una certificazione né una consulenza legale.",
  "I conteggi descrivono soltanto i controlli applicati da questa scansione, non l'intero sito né obblighi di legge.",
  "L'assenza di segnali osservati non dimostra conformità e non esclude aspetti non osservati.",
] as const);

/** Commercial state of the complete report for the caller that received this preview. */
export const reportPreviewCommercialSchema = z.enum(["locked", "unlocked"]);

/**
 * Closed contract. `strictObject` plus the refinements below make the shape itself the
 * non-derivation guarantee: an unknown key is a validation failure, the message must be one of the
 * canonical ones, the limitations must be exactly the canonical list, and the exclusive category
 * counts must account for every control in `totalChecks`.
 */
export const reportPreviewSchema = z
  .strictObject({
    schemaVersion: z.literal(REPORT_PREVIEW_SCHEMA_VERSION),
    /** Redacted destination: host name only, never a full URL, a path or a query. */
    destination: z.string().min(1).max(253).nullable(),
    status: z.enum(["completed", "partial"]),
    finishedAt: z.iso.datetime(),
    catalogVersion: versionSchema,
    /** Complete coverage only when the scan completed and no coverage warning was recorded. */
    coverage: z.enum(["complete", "partial"]),
    message: z.string().min(1).max(400),
    /** Highest technical risk actually observed; null when nothing was rated. */
    maxTechnicalRisk: riskLevelSchema.nullable(),
    requiresHumanReview: z.boolean(),
    /** Exclusive categories: every evaluated control contributes to exactly one counter. */
    counts: evaluationSummarySchema.shape.counts,
    /** Number of controls evaluated by this scan, and the sum of `counts`. */
    totalChecks: z.number().int().nonnegative().max(10000),
    limitations: z.array(z.string().min(1).max(400)).min(1).max(8),
    disclaimer: z.literal(AUDIT_DISCLAIMER),
    commercial: reportPreviewCommercialSchema,
  })
  .superRefine((preview, context) => {
    const issue = (message: string) => context.addIssue({ code: "custom", message });
    if (!Object.values(REPORT_PREVIEW_MESSAGES).some((text) => text === preview.message))
      issue("Uncanonical preview message");
    if (preview.limitations.join("\u0000") !== REPORT_PREVIEW_LIMITATIONS.join("\u0000"))
      issue("Uncanonical preview limitations");
    if (
      Object.values(preview.counts).reduce((total, count) => total + count, 0) !==
      preview.totalChecks
    )
      issue("Preview counts do not sum to the total");
    if (preview.coverage === "complete" && preview.status !== "completed")
      issue("Partial scan cannot have complete coverage");
  });

/** Host name only: no scheme, no port, no path, no query, no credentials, no brackets. */
export function redactedHostname(url: string): string | null {
  try {
    const hostname = new URL(url).hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return hostname || null;
  } catch {
    return null;
  }
}

/**
 * Deterministic selection of the general message. It follows the same severity order the on-screen
 * presenter uses, so a caller can never read a warning as an all-clear.
 */
export function previewMessageLevel(
  counts: EvaluationSummary["counts"],
  coverage: "complete" | "partial",
): ReportPreviewMessageLevel {
  if (counts.potential_concern > 0) return "attention";
  if (counts.technical_error > 0) return "technical_error";
  if (counts.manual_review_required > 0 || counts.inconclusive > 0) return "human_review";
  if (coverage === "partial") return "partial_coverage";
  return "no_concern_observed";
}

/**
 * The one projection from a stored terminal job to the free preview. It reads only aggregate
 * values: counters, the highest observed technical risk, the human-review flag, the coverage
 * declaration and the catalog version. Rule identifiers, titles, rationale, evidence, sources,
 * suggestions and observed URLs have no path into the result.
 *
 * Historical reports without evaluation metadata are summarized with the same shared function the
 * runtime uses, so the projection is total over every schema version the domain accepts.
 */
export function projectReportPreview(
  job: ManagedScanJob,
  commercial: z.infer<typeof reportPreviewCommercialSchema>,
): ReportPreview {
  if (job.status !== "completed" && job.status !== "partial")
    throw new Error("Preview requires a terminal scan");
  const report: ScanReport | undefined = job.report;
  if (!report) throw new Error("Preview requires a stored report");
  const run = report.evaluationRun;
  // Historical 1.0.0 reports carry no run: the shared aggregator is the same one the runtime uses.
  const summary = run?.summary ?? summarizeEvaluations(report.evaluations, []);
  const coverage: "complete" | "partial" =
    job.status === "partial" || (run?.coverageWarnings.length ?? 0) > 0 ? "partial" : "complete";
  return reportPreviewSchema.parse({
    schemaVersion: REPORT_PREVIEW_SCHEMA_VERSION,
    destination: redactedHostname(report.job.request.url),
    status: job.status,
    finishedAt: managedScanJobSchema.shape.updatedAt.parse(report.job.finishedAt ?? job.updatedAt),
    catalogVersion: job.catalogVersion,
    coverage,
    message: REPORT_PREVIEW_MESSAGES[previewMessageLevel(summary.counts, coverage)],
    maxTechnicalRisk: summary.maxTechnicalRisk,
    requiresHumanReview: summary.requiresHumanReview,
    counts: summary.counts,
    totalChecks: report.evaluations.length,
    limitations: [...REPORT_PREVIEW_LIMITATIONS],
    disclaimer: AUDIT_DISCLAIMER,
    commercial,
  });
}

export type ReportPreview = z.infer<typeof reportPreviewSchema>;
export type ReportPreviewCommercial = z.infer<typeof reportPreviewCommercialSchema>;
