import { scanResourceV1Schema } from "@site-compliance/shared/scan-api-v1";
import { mapScanDependencyUnavailableV1 } from "@site-compliance/scanner-core/application/http-v1";
import { reportDownloadFilename } from "../scan-ui/report-view";
import type { ScanApiGate, ScanApiRequest } from "./scan-api";
import { createScanApiHandlers } from "./scan-api";
import { renderReportPdf } from "./report-pdf";

/** Reuses the same scoped application read AND redacting public presenter as JSON. */
export function createReportPdfHandler(gate: ScanApiGate, render = renderReportPdf) {
  const handlers = createScanApiHandlers(gate);
  return async (request: ScanApiRequest, scanId: unknown): Promise<Response> => {
    const response = await handlers.read(request, scanId);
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
