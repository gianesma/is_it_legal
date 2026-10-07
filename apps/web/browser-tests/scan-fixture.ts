import { managedScanJobSchema, projectReportPreview } from "@site-compliance/shared";
import { scanStatusV1Schema } from "@site-compliance/shared/scan-api-v1";
import { buildPreviewResource } from "../src/lib/scan-ui/preview-fixture";

/**
 * The scan the browser tests read, built the way the server builds it rather than written out.
 *
 * `GET /api/v1/scans/{id}` answers with a *projection* — the terminal projection of the report,
 * with the commercial flag computed for the caller who asked — and its schema is closed. A body
 * written by hand here would drift from that schema in silence: the client would refuse an answer
 * the test believed it had sent, and the failure would look like a bug in the page. So the fixture
 * goes through the same two steps the server does: a stored job, and the projection of it.
 */

export const terminal = buildPreviewResource();
if (terminal.status !== "partial" && terminal.status !== "completed") throw new Error("fixture");
export const report = terminal.report!;

/** The terminal projection, exactly as the server projects it: the preview, never the report. */
export function status(commercial: "locked" | "unlocked") {
  const job = managedScanJobSchema.parse({
    ...report.job,
    phase: "completed",
    catalogVersion: terminal.catalogVersion,
    updatedAt: terminal.updatedAt,
    attempt: 1,
    report,
  });
  return scanStatusV1Schema.parse({
    apiVersion: terminal.apiVersion,
    id: terminal.id,
    url: terminal.url,
    operatorCountry: terminal.operatorCountry,
    targetMarkets: terminal.targetMarkets,
    catalogVersion: terminal.catalogVersion,
    createdAt: terminal.createdAt,
    updatedAt: terminal.updatedAt,
    status: terminal.status,
    phase: "completed",
    attempt: 1,
    preview: projectReportPreview(job, commercial),
  });
}

/** The same scan before it is terminal: a phase list and no provisional report of any kind. */
export const running = {
  apiVersion: terminal.apiVersion,
  id: terminal.id,
  url: terminal.url,
  operatorCountry: terminal.operatorCountry,
  targetMarkets: terminal.targetMarkets,
  catalogVersion: terminal.catalogVersion,
  createdAt: terminal.createdAt,
  updatedAt: terminal.updatedAt,
  status: "running",
  phase: "collecting_evidence",
  attempt: 1,
};

/** Everything that exists only inside the stored report. */
export const REPORT_ONLY = [
  ...report.evaluations.map((entry) => entry.ruleId),
  ...report.evaluations.map((entry) => entry.rationale),
];

export const scanPath = `/api/v1/scans/${terminal.id}`;
export const reportPath = `${scanPath}/report`;
export const claimPath = `${scanPath}/claim`;
export const checkoutPath = `${scanPath}/checkout`;

/** The refusal the report route answers with while the entitlement is not active. */
export const LOCKED_REPORT = {
  apiVersion: "v1",
  code: "report_locked",
  status: 402,
  productCode: "full_report_single_v1",
  price: { currency: "EUR", minorUnits: 890, display: "€8,90" },
} as const;
