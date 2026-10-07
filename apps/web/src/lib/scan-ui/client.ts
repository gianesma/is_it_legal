import { opaqueJobIdSchema } from "@site-compliance/shared";
import {
  reportLockedV1Schema,
  scanProblemV1Schema,
  scanResourceV1Schema,
  scanStatusV1Schema,
} from "@site-compliance/shared/scan-api-v1";
import type { ScanResourceV1, ScanStatusV1 } from "@site-compliance/shared/scan-api-v1";
import type { TargetMarketSelection } from "./countries";
import { toTargetMarkets } from "./countries";

export interface SubmitScanInput {
  url: string;
  operatorCountry: string;
  targetMarkets: TargetMarketSelection;
}

export type SubmitScanResult =
  | { kind: "accepted"; scanId: string }
  | { kind: "problem"; status: number; code: string; title: string; detail: string }
  | { kind: "disabled" }
  | { kind: "cancelled" }
  | { kind: "unavailable"; status: number };

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/** POST /api/v1/scans with the idempotency key only in the header, never in the body. */
export async function submitScan(
  input: SubmitScanInput,
  idempotencyKey: string,
  options: { signal?: AbortSignal; fetchFn?: typeof fetch } = {},
): Promise<SubmitScanResult> {
  const fetchFn = options.fetchFn ?? fetch;
  let response: Response;
  try {
    response = await fetchFn("/api/v1/scans", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({
        url: input.url,
        operatorCountry: input.operatorCountry,
        targetMarkets: toTargetMarkets(input.targetMarkets),
      }),
      signal: options.signal ?? null,
    });
  } catch (error) {
    if (isAbortError(error)) return { kind: "cancelled" };
    return { kind: "unavailable", status: 0 };
  }
  if (response.status === 202) {
    const body: unknown = await response.json().catch(() => null);
    const scanId = opaqueJobIdSchema.safeParse(
      typeof body === "object" && body !== null && "scanId" in body ? body.scanId : undefined,
    );
    if (scanId.success) return { kind: "accepted", scanId: scanId.data };
    return { kind: "unavailable", status: 202 };
  }
  if (response.status === 404) return { kind: "disabled" };
  const body: unknown = await response.json().catch(() => null);
  const problem = scanProblemV1Schema.safeParse(body);
  if (problem.success)
    return {
      kind: "problem",
      status: problem.data.status,
      code: problem.data.code,
      title: problem.data.title,
      detail: problem.data.detail,
    };
  return { kind: "unavailable", status: response.status };
}

/**
 * GET /api/v1/scans/{id}: the status projection for 200, null for 404, an error otherwise.
 * A terminal scan carries the free preview and never the complete report, which is a different
 * route and a different call: this is what every visitor is allowed to poll.
 */
export async function readScanStatus(
  scanId: string,
  options: { signal?: AbortSignal; fetchFn?: typeof fetch } = {},
): Promise<ScanStatusV1 | null> {
  const fetchFn = options.fetchFn ?? fetch;
  const response = await fetchFn(`/api/v1/scans/${encodeURIComponent(scanId)}`, {
    headers: { Accept: "application/json" },
    signal: options.signal ?? null,
  });
  if (response.status === 200) {
    const parsed = scanStatusV1Schema.safeParse(await response.json());
    if (parsed.success) return parsed.data;
    throw new Error("scan_resource_invalid");
  }
  if (response.status === 404) return null;
  throw new Error("scan_unavailable");
}

/**
 * The complete report, which the browser may only obtain unlocked. Every refusal is a distinct
 * value so the page can present the free preview, ask for a session or report an outage without
 * ever holding a partially unlocked report. Only the 200 branch carries report content.
 */
export type ReadReportResult =
  | { kind: "unlocked"; resource: ScanResourceV1 }
  | {
      kind: "locked";
      productCode: string;
      price: { currency: string; minorUnits: number; display: string };
    }
  | { kind: "authentication_required" }
  | { kind: "not_found" }
  | { kind: "unavailable"; status: number };

export async function readReport(
  scanId: string,
  options: { signal?: AbortSignal; fetchFn?: typeof fetch } = {},
): Promise<ReadReportResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const response = await fetchFn(`/api/v1/scans/${encodeURIComponent(scanId)}/report`, {
    headers: { Accept: "application/json" },
    signal: options.signal ?? null,
  });
  if (response.status === 200) {
    const parsed = scanResourceV1Schema.safeParse(await response.json());
    if (parsed.success) return { kind: "unlocked", resource: parsed.data };
    throw new Error("scan_resource_invalid");
  }
  if (response.status === 404) return { kind: "not_found" };
  if (response.status === 401) return { kind: "authentication_required" };
  if (response.status === 402) {
    const locked = reportLockedV1Schema.safeParse(await response.json().catch(() => null));
    // An unreadable refusal is still a refusal: it never becomes access.
    if (locked.success)
      return {
        kind: "locked",
        productCode: locked.data.productCode,
        price: locked.data.price,
      };
    return { kind: "unavailable", status: 402 };
  }
  return { kind: "unavailable", status: response.status };
}
