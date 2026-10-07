import { scanResourceV1Schema } from "@site-compliance/shared/scan-api-v1";
import { mapScanDependencyUnavailableV1 } from "@site-compliance/scanner-core/application/http-v1";
import { reportDownloadFilename } from "../scan-ui/report-view";
import type { ScanApiGate, ScanApiRequest } from "./scan-api";
import { createScanApiHandlers } from "./scan-api";
import { renderReportPdf } from "./report-pdf";

/**
 * The PDF is a fourth rendering of the same complete content, so it goes through the same policy:
 * it is produced from the gated report read, never from the status projection, and a refusal —
 * 404, 401 or 402 — is returned exactly as the JSON surface would return it. Nothing is rendered
 * before the read succeeded.
 */
export function createReportPdfHandler(gate: ScanApiGate, render = renderReportPdf) {
  const handlers = createScanApiHandlers(gate);
  return async (request: ScanApiRequest, scanId: unknown): Promise<Response> => {
    const response = await handlers.readReport(request, scanId);
    if (response.status !== 200) return response;
    try {
      const resource = scanResourceV1Schema.parse(await response.json());
      if (resource.status !== "completed" && resource.status !== "partial")
        return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
      return new Response(await render(resource), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${reportDownloadFilename(resource.id).replace(/\.json$/, ".pdf")}"`,
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch {
      const unavailable = mapScanDependencyUnavailableV1();
      return Response.json(unavailable.body, {
        status: unavailable.status,
        headers: { "Cache-Control": "no-store", "Content-Type": unavailable.contentType },
      });
    }
  };
}
