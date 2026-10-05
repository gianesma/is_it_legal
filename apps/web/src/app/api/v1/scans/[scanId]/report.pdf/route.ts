import { createScanApiGate } from "../../../../../../lib/scan-api/compose";
import { createReportPdfHandler } from "../../../../../../lib/scan-api/report-pdf-handler";

export const runtime = "nodejs";
const download = createReportPdfHandler(createScanApiGate());
export async function GET(request: Request, context: { params: Promise<{ scanId: string }> }) {
  return download(request, (await context.params).scanId);
}
