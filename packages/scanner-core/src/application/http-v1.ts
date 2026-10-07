import {
  publicScanErrorSchema,
  scanReportSchema,
  FULL_REPORT_PRODUCT,
} from "@site-compliance/shared";
import type { ManagedScanJob, PublicScanErrorCode, ReportPreview } from "@site-compliance/shared";
import {
  SCAN_API_VERSION,
  createScanBodyV1Schema,
  createScanHeadersV1Schema,
  createScanResponseV1Schema,
  readScanResponseV1Schema,
  readScanStatusResponseV1Schema,
  reportLockedV1Schema,
  scanProblemDefinitionsV1,
  scanProblemV1Schema,
  scanResourceV1Schema,
  scanStatusV1Schema,
  validationFieldV1Schema,
} from "@site-compliance/shared/scan-api-v1";
import type {
  CreateScanResponseV1,
  ReadScanResponseV1,
  ReadScanStatusResponseV1,
  ReportLockedV1,
  ScanProblemCodeV1,
  ScanResourceV1,
  ScanStatusV1,
  ValidationFieldV1,
} from "@site-compliance/shared/scan-api-v1";
import type { ApplicationResult, ReportRead, ScanStatusRead } from "./index.js";

const publicCodes = {
  invalid_input: "invalid_request",
  unsupported_catalog: "unsupported_catalog",
  idempotency_conflict: "idempotency_conflict",
  not_found: "scan_not_found",
  internal_error: "internal_error",
  repository_unavailable: "service_unavailable",
  destination_blocked: "internal_error",
  connection_failed: "internal_error",
  timeout: "internal_error",
  scan_limit: "internal_error",
  rate_limited: "rate_limited",
} satisfies Record<PublicScanErrorCode, ScanProblemCodeV1>;
type Operation = "create" | "read";

function problem(code: ScanProblemCodeV1, fields: readonly ValidationFieldV1[] = []) {
  const errors = [...new Set(fields)].map((field) => ({ field, code: "invalid" as const }));
  const body = scanProblemV1Schema.parse({
    apiVersion: SCAN_API_VERSION,
    type: "about:blank",
    code,
    ...scanProblemDefinitionsV1[code],
    ...(errors.length > 0 && scanProblemDefinitionsV1[code].status === 400 ? { errors } : {}),
  });
  return { status: body.status, contentType: "application/problem+json" as const, body };
}

/** Exception objects are never reflected, including messages, causes and unknown codes. */
export function mapScanApplicationErrorV1(
  error: unknown,
  operation: Operation,
  fields: readonly unknown[] = [],
) {
  const parsed = publicScanErrorSchema.safeParse(error);
  let code: ScanProblemCodeV1 = parsed.success ? publicCodes[parsed.data.code] : "internal_error";
  if (
    (operation === "create" && code === "scan_not_found") ||
    (operation === "read" && code === "idempotency_conflict")
  )
    code = "internal_error";
  const safeFields: ValidationFieldV1[] = [];
  for (const field of fields) {
    const safe = validationFieldV1Schema.safeParse(
      field === "id" ? "scanId" : field === "idempotencyKey" ? "Idempotency-Key" : field,
    );
    if (safe.success) safeFields.push(safe.data);
  }
  const response = problem(code, safeFields);
  // Only the integer Retry-After crosses the boundary: never which quota was exceeded.
  if (
    parsed.success &&
    parsed.data.code === "rate_limited" &&
    parsed.data.retryAfterSeconds !== undefined
  )
    return { ...response, retryAfterSeconds: parsed.data.retryAfterSeconds };
  return response;
}

/** Explicit trusted composition signal, not detection from driver codes or exception text.
 * Repository-unavailable application results also map here; unknown failures remain HTTP 500.
 */
export function mapScanDependencyUnavailableV1() {
  return problem("service_unavailable");
}

/** Body-size limit enforced by the HTTP adapter before parsing; never from exception text. */
export function mapScanPayloadTooLargeV1() {
  return problem("payload_too_large");
}

/** Returns the flat input accepted by application.submit, not the parsed nested submission. */
export function mapCreateScanRequestV1(body: unknown, headers: unknown) {
  const parsedBody = createScanBodyV1Schema.safeParse(body);
  const parsedHeaders = createScanHeadersV1Schema.safeParse(headers);
  if (!parsedBody.success || !parsedHeaders.success) {
    const fields: ValidationFieldV1[] = [];
    if (!parsedBody.success) {
      for (const issue of parsedBody.error.issues) {
        const field = validationFieldV1Schema.safeParse(issue.path[0]);
        fields.push(field.success ? field.data : "body");
      }
    }
    if (!parsedHeaders.success) fields.push("Idempotency-Key");
    return {
      ok: false as const,
      response: problem(
        fields.includes("catalogVersion") ? "unsupported_catalog" : "invalid_request",
        fields,
      ),
    };
  }
  const key = parsedHeaders.data["Idempotency-Key"];
  return {
    ok: true as const,
    command: {
      ...parsedBody.data.request,
      catalogVersion: parsedBody.data.catalogVersion,
      ...(key !== undefined ? { idempotencyKey: key } : {}),
    },
  };
}

/** Explicit projection of the fields both public resources share; never spread a repository job. */
function scanCommonV1(job: ManagedScanJob) {
  return {
    apiVersion: SCAN_API_VERSION,
    id: job.id,
    url: job.request.url,
    operatorCountry: job.request.operatorCountry,
    targetMarkets: job.request.targetMarkets,
    catalogVersion: job.catalogVersion,
    status: job.status,
    phase: job.phase,
    attempt: job.attempt,
    createdAt: new Date(job.createdAt).toISOString(),
    updatedAt: new Date(job.updatedAt).toISOString(),
  };
}

/** Explicit projection; never spread a repository job. Reports come from trusted producers.
 * Free-form evidence data and artifact references are intentionally not public in v1.
 */
export function presentScanV1(job: ManagedScanJob): ScanResourceV1 {
  const common = scanCommonV1(job);
  if (job.status === "completed" || job.status === "partial") {
    const report = scanReportSchema.parse(job.report);
    report.evidence = report.evidence.map((evidence) => ({
      id: evidence.id,
      scanJobId: evidence.scanJobId,
      kind: evidence.kind,
      sourceUrl: evidence.sourceUrl,
      observedAt: evidence.observedAt,
      observation: evidence.observation,
      data: {},
      collectionMethod: evidence.collectionMethod,
      collector: evidence.collector,
    }));
    // JSON roundtrip removes optional undefined properties inside historical reports as well.
    const publicReport: unknown = JSON.parse(JSON.stringify(report));
    return scanResourceV1Schema.parse({ ...common, report: publicReport });
  }
  if (job.status === "failed")
    return scanResourceV1Schema.parse({ ...common, error: publicScanErrorSchema.parse(job.error) });
  return scanResourceV1Schema.parse(common);
}

/**
 * The status projection. It carries exactly the same public fields and, for a terminal scan, the
 * free preview the application projected — never the report, which this shape has no member for.
 * A terminal job without a preview fails the parse and becomes an internal error rather than a
 * response that silently omits the only terminal payload the caller is entitled to see.
 */
export function presentScanStatusV1(
  job: ManagedScanJob,
  preview: ReportPreview | null,
): ScanStatusV1 {
  const common = scanCommonV1(job);
  if ((job.status === "completed" || job.status === "partial") && preview !== null)
    return scanStatusV1Schema.parse({ ...common, preview });
  if (job.status === "failed")
    return scanStatusV1Schema.parse({ ...common, error: publicScanErrorSchema.parse(job.error) });
  return scanStatusV1Schema.parse(common);
}

/**
 * The refusal of the complete report. It declares the product and its canonical price and nothing
 * else: no provider, no checkout address, and no reason that would tell a missing entitlement
 * apart from an expired or a revoked one.
 */
export function presentReportLockedV1(): ReportLockedV1 {
  return reportLockedV1Schema.parse({
    apiVersion: SCAN_API_VERSION,
    code: "report_locked",
    status: 402,
    productCode: FULL_REPORT_PRODUCT.code,
    price: {
      currency: FULL_REPORT_PRODUCT.currency,
      minorUnits: FULL_REPORT_PRODUCT.priceMinorUnits,
      display: FULL_REPORT_PRODUCT.priceDisplay,
    },
  });
}

export function presentCreateScanResultV1(
  result: ApplicationResult<{ job: ManagedScanJob; reused: boolean }>,
): CreateScanResponseV1 {
  try {
    if (!result.ok)
      return createScanResponseV1Schema.parse(
        mapScanApplicationErrorV1(result.error, "create", result.fields),
      );
    return createScanResponseV1Schema.parse({
      status: 202,
      contentType: "application/json",
      body: { apiVersion: SCAN_API_VERSION, scanId: result.value.job.id, disposition: "accepted" },
    });
  } catch {
    return problem("internal_error");
  }
}

/** Status reads always answer 200 with the free projection: no entitlement is required for them. */
export function presentReadScanStatusResultV1(
  result: ApplicationResult<ScanStatusRead>,
): ReadScanStatusResponseV1 {
  try {
    if (!result.ok)
      return readScanStatusResponseV1Schema.parse(
        mapScanApplicationErrorV1(result.error, "read", result.fields),
      );
    return readScanStatusResponseV1Schema.parse({
      status: 200,
      contentType: "application/json",
      body: presentScanStatusV1(result.value.job, result.value.preview),
    });
  } catch {
    return problem("internal_error");
  }
}

/**
 * Complete-report reads. Ownership decides first, so a caller who is not the owner already saw a
 * not-found; authentication comes next, then the entitlement. The 402 is the only refusal that
 * names the product, and it is identical for a missing, an expired and a revoked entitlement.
 */
export function presentReadReportResultV1(
  result: ApplicationResult<ReportRead>,
): ReadScanResponseV1 {
  try {
    if (!result.ok)
      return readScanResponseV1Schema.parse(
        mapScanApplicationErrorV1(result.error, "read", result.fields),
      );
    if (result.value.outcome === "authentication_required")
      return readScanResponseV1Schema.parse(problem("authentication_required"));
    if (result.value.outcome === "locked")
      return readScanResponseV1Schema.parse({
        status: 402,
        contentType: "application/json",
        body: presentReportLockedV1(),
      });
    return readScanResponseV1Schema.parse({
      status: 200,
      contentType: "application/json",
      body: presentScanV1(result.value.job),
    });
  } catch {
    return problem("internal_error");
  }
}
