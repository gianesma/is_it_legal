import { z } from "zod";
import {
  PRODUCT_CURRENCY,
  PRODUCT_PRICE_DISPLAY,
  PRODUCT_PRICE_MINOR_UNITS,
  fullReportProductCodeSchema,
} from "./commercial.js";
import { scanRequestSchema, scanReportSchema } from "./domain.js";
import { reportPreviewSchema } from "./report-preview.js";
import {
  idempotencyKeySchema,
  managedScanJobSchema,
  opaqueJobIdSchema,
  publicScanErrorSchema,
  runningScanPhaseSchema,
  scanSubmissionSchema,
  supportedCatalogSchema,
} from "./scan-lifecycle.js";

export const SCAN_API_VERSION = "v1" as const;
/** Same URL/geography/defaults as the application; unknown body keys are rejected. */
export const createScanBodyV1Schema = z
  .strictObject({
    ...scanRequestSchema.shape,
    catalogVersion: supportedCatalogSchema.optional(),
  })
  .pipe(scanSubmissionSchema);
/** Extract this header only; do not pass the complete HTTP header collection. */
export const createScanHeadersV1Schema = z.strictObject({
  "Idempotency-Key": idempotencyKeySchema.optional(),
});
export const scanIdV1Schema = opaqueJobIdSchema;

const common = {
  apiVersion: z.literal(SCAN_API_VERSION),
  id: opaqueJobIdSchema,
  url: scanRequestSchema.shape.url,
  operatorCountry: scanRequestSchema.shape.operatorCountry,
  targetMarkets: scanRequestSchema.shape.targetMarkets,
  catalogVersion: supportedCatalogSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  attempt: managedScanJobSchema.shape.attempt,
};
/**
 * The complete-report resource. It is produced by exactly one surface — `GET
 * /api/v1/scans/{id}/report` — and only after the ownership *and* entitlement policy allowed it.
 * It is never the answer of a status read, so an anonymous caller can never receive it.
 */
export const scanResourceV1Schema = z
  .discriminatedUnion("status", [
    z.strictObject({
      ...common,
      status: z.literal("queued"),
      phase: z.literal("waiting"),
      attempt: z.literal(0),
    }),
    z.strictObject({
      ...common,
      status: z.literal("running"),
      phase: runningScanPhaseSchema,
      attempt: common.attempt.min(1),
    }),
    z.strictObject({
      ...common,
      status: z.literal("completed"),
      phase: z.literal("completed"),
      attempt: common.attempt.min(1),
      report: scanReportSchema,
    }),
    z.strictObject({
      ...common,
      status: z.literal("partial"),
      phase: z.literal("completed"),
      attempt: common.attempt.min(1),
      report: scanReportSchema,
    }),
    z.strictObject({
      ...common,
      status: z.literal("failed"),
      phase: runningScanPhaseSchema,
      attempt: common.attempt.min(1),
      error: publicScanErrorSchema,
    }),
  ])
  .superRefine((scan, context) => {
    if (Date.parse(scan.updatedAt) < Date.parse(scan.createdAt))
      context.addIssue({ code: "custom", message: "Invalid scan timestamps" });
    if (scan.status === "failed" && scan.error.phase !== scan.phase)
      context.addIssue({ code: "custom", message: "Invalid error phase" });
    if (
      (scan.status === "completed" || scan.status === "partial") &&
      (scan.report.job.id !== scan.id ||
        scan.report.job.status !== scan.status ||
        (scan.report.evaluationRun &&
          scan.report.evaluationRun.catalogVersion !== scan.catalogVersion))
    )
      context.addIssue({ code: "custom", message: "Invalid report reference" });
  });

/**
 * The status resource: the contract of `GET /api/v1/scans/{id}` and the only terminal payload an
 * unauthenticated or unentitled caller ever sees. A terminal scan carries a free `preview` and
 * never a `report`; the two shapes have no field in common, so no presenter can accidentally read
 * one where the other is expected.
 */
export const scanStatusV1Schema = z
  .discriminatedUnion("status", [
    z.strictObject({
      ...common,
      status: z.literal("queued"),
      phase: z.literal("waiting"),
      attempt: z.literal(0),
    }),
    z.strictObject({
      ...common,
      status: z.literal("running"),
      phase: runningScanPhaseSchema,
      attempt: common.attempt.min(1),
    }),
    z.strictObject({
      ...common,
      status: z.literal("completed"),
      phase: z.literal("completed"),
      attempt: common.attempt.min(1),
      preview: reportPreviewSchema,
    }),
    z.strictObject({
      ...common,
      status: z.literal("partial"),
      phase: z.literal("completed"),
      attempt: common.attempt.min(1),
      preview: reportPreviewSchema,
    }),
    z.strictObject({
      ...common,
      status: z.literal("failed"),
      phase: runningScanPhaseSchema,
      attempt: common.attempt.min(1),
      error: publicScanErrorSchema,
    }),
  ])
  .superRefine((scan, context) => {
    if (Date.parse(scan.updatedAt) < Date.parse(scan.createdAt))
      context.addIssue({ code: "custom", message: "Invalid scan timestamps" });
    if (scan.status === "failed" && scan.error.phase !== scan.phase)
      context.addIssue({ code: "custom", message: "Invalid error phase" });
    if (
      (scan.status === "completed" || scan.status === "partial") &&
      (scan.preview.status !== scan.status || scan.preview.catalogVersion !== scan.catalogVersion)
    )
      context.addIssue({ code: "custom", message: "Invalid preview reference" });
  });

/**
 * The deliberate refusal of a complete report. The body is minimal and stable on purpose: it names
 * the product and its canonical price and nothing else — no provider, no checkout URL, no reason
 * that would distinguish a missing entitlement from an expired or a revoked one.
 */
export const reportLockedV1Schema = z.strictObject({
  apiVersion: z.literal(SCAN_API_VERSION),
  code: z.literal("report_locked"),
  status: z.literal(402),
  productCode: fullReportProductCodeSchema,
  price: z.strictObject({
    currency: z.literal(PRODUCT_CURRENCY),
    minorUnits: z.literal(PRODUCT_PRICE_MINOR_UNITS),
    display: z.literal(PRODUCT_PRICE_DISPLAY),
  }),
});

export const validationFieldV1Schema = z.enum([
  "body",
  "url",
  "operatorCountry",
  "targetMarkets",
  "siteContext",
  "catalogVersion",
  "Idempotency-Key",
  "scanId",
]);
export const scanProblemDefinitionsV1 = Object.freeze({
  invalid_request: {
    status: 400,
    title: "Richiesta non valida",
    detail: "Controlla i dati della richiesta.",
  },
  unsupported_catalog: {
    status: 400,
    title: "Catalogo non supportato",
    detail: "La versione richiesta dei controlli non è disponibile.",
  },
  idempotency_conflict: {
    status: 409,
    title: "Conflitto di idempotenza",
    detail: "La chiave è già associata a una richiesta diversa.",
  },
  scan_not_found: {
    status: 404,
    title: "Scansione non disponibile",
    detail: "La scansione richiesta non è disponibile.",
  },
  authentication_required: {
    status: 401,
    title: "Autenticazione richiesta",
    detail: "Il report completo richiede una sessione autenticata.",
  },
  internal_error: {
    status: 500,
    title: "Errore interno",
    detail: "Non è stato possibile completare l'operazione.",
  },
  service_unavailable: {
    status: 503,
    title: "Servizio non disponibile",
    detail: "Il servizio è temporaneamente non disponibile.",
  },
  payload_too_large: {
    status: 413,
    title: "Contenuto troppo grande",
    detail: "Il corpo della richiesta supera il limite di 16 KiB.",
  },
  rate_limited: {
    status: 429,
    title: "Troppe richieste",
    detail: "Troppe richieste. Riprova più tardi.",
  },
} as const);
export const scanProblemCodeV1Schema = z.enum([
  "invalid_request",
  "unsupported_catalog",
  "idempotency_conflict",
  "scan_not_found",
  "authentication_required",
  "internal_error",
  "service_unavailable",
  "payload_too_large",
  "rate_limited",
]);
export const scanProblemV1Schema = z
  .strictObject({
    apiVersion: z.literal(SCAN_API_VERSION),
    type: z.literal("about:blank"),
    code: scanProblemCodeV1Schema,
    title: z.string(),
    status: z.union([
      z.literal(400),
      z.literal(401),
      z.literal(404),
      z.literal(409),
      z.literal(413),
      z.literal(429),
      z.literal(500),
      z.literal(503),
    ]),
    detail: z.string(),
    errors: z
      .array(z.strictObject({ field: validationFieldV1Schema, code: z.literal("invalid") }))
      .min(1)
      .max(8)
      .optional(),
  })
  .superRefine((problem, context) => {
    const definition = scanProblemDefinitionsV1[problem.code];
    if (
      problem.status !== definition.status ||
      problem.title !== definition.title ||
      problem.detail !== definition.detail ||
      (problem.errors && problem.status !== 400)
    )
      context.addIssue({ code: "custom", message: "Invalid public problem" });
  });

const problemResponse = z
  .strictObject({
    status: scanProblemV1Schema.shape.status,
    contentType: z.literal("application/problem+json"),
    body: scanProblemV1Schema,
    retryAfterSeconds: z.number().int().min(1).max(3600).optional(),
  })
  .refine((response) => response.status === response.body.status, "Mismatched HTTP status")
  .refine(
    (response) =>
      (response.retryAfterSeconds !== undefined) === (response.body.code === "rate_limited"),
    "Invalid rate limit response",
  );
export const createScanResponseV1Schema = z.union([
  z.strictObject({
    status: z.literal(202),
    contentType: z.literal("application/json"),
    body: z.strictObject({
      apiVersion: z.literal(SCAN_API_VERSION),
      scanId: opaqueJobIdSchema,
      disposition: z.literal("accepted"),
    }),
  }),
  problemResponse.refine((response) => response.status !== 404, "Invalid creation status"),
]);
/**
 * The refusal of a complete report is not an RFC 7807 problem: its body is a deliberately minimal,
 * stable object naming only the product and its canonical price, so it is modelled separately
 * instead of being forced into a shape that would require a title, a detail and a status union.
 */
export const reportLockedResponseV1Schema = z.strictObject({
  status: z.literal(402),
  contentType: z.literal("application/json"),
  body: reportLockedV1Schema,
});

/** Status reads never answer 402: they always carry a preview, so no entitlement is required. */
export const readScanStatusResponseV1Schema = z.union([
  z.strictObject({
    status: z.literal(200),
    contentType: z.literal("application/json"),
    body: scanStatusV1Schema,
  }),
  // The status contract has no 402 member at all: it always carries a preview, so a refusal for
  // missing entitlement simply cannot be expressed here.
  problemResponse.refine((response) => response.status !== 409, "Invalid status read response"),
]);

/** Complete-report reads: 200 with the full resource, 401, 402 or a sanitized problem. */
export const readScanResponseV1Schema = z.union([
  z.strictObject({
    status: z.literal(200),
    contentType: z.literal("application/json"),
    body: scanResourceV1Schema,
  }),
  reportLockedResponseV1Schema,
  problemResponse.refine((response) => response.status !== 409, "Invalid report read response"),
]);
export type CreateScanBodyV1 = z.input<typeof createScanBodyV1Schema>;
export type CreateScanHeadersV1 = z.infer<typeof createScanHeadersV1Schema>;
export type ScanResourceV1 = z.infer<typeof scanResourceV1Schema>;
export type ScanProblemV1 = z.infer<typeof scanProblemV1Schema>;
export type ScanProblemCodeV1 = z.infer<typeof scanProblemCodeV1Schema>;
export type ValidationFieldV1 = z.infer<typeof validationFieldV1Schema>;
export type CreateScanResponseV1 = z.infer<typeof createScanResponseV1Schema>;
export type ReadScanResponseV1 = z.infer<typeof readScanResponseV1Schema>;
export type ScanStatusV1 = z.infer<typeof scanStatusV1Schema>;
export type ReadScanStatusResponseV1 = z.infer<typeof readScanStatusResponseV1Schema>;
export type ReportLockedV1 = z.infer<typeof reportLockedV1Schema>;
export type ReportLockedResponseV1 = z.infer<typeof reportLockedResponseV1Schema>;
