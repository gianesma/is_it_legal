import { publicScanErrorSchema, scanReportSchema } from "@site-compliance/shared";
import type { ManagedScanJob, PublicScanErrorCode } from "@site-compliance/shared";
import {
  SCAN_API_VERSION,
  createScanBodyV1Schema,
  createScanHeadersV1Schema,
  createScanResponseV1Schema,
  readScanResponseV1Schema,
  scanProblemDefinitionsV1,
  scanProblemV1Schema,
  scanResourceV1Schema,
  validationFieldV1Schema,
} from "@site-compliance/shared/scan-api-v1";
import type {
  CreateScanResponseV1,
  ReadScanResponseV1,
  ScanProblemCodeV1,
  ScanResourceV1,
  ValidationFieldV1,
} from "@site-compliance/shared/scan-api-v1";
import type { ApplicationResult } from "./index.js";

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

/** Explicit projection; never spread a repository job. Reports come from trusted producers.
 * Free-form evidence data and artifact references are intentionally not public in v1.
 */
export function presentScanV1(job: ManagedScanJob): ScanResourceV1 {
  const common = {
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

export function presentReadScanResultV1(
  result: ApplicationResult<ManagedScanJob>,
): ReadScanResponseV1 {
  try {
    if (!result.ok)
      return readScanResponseV1Schema.parse(
        mapScanApplicationErrorV1(result.error, "read", result.fields),
      );
    return readScanResponseV1Schema.parse({
      status: 200,
      contentType: "application/json",
      body: presentScanV1(result.value),
    });
  } catch {
    return problem("internal_error");
  }
}
