import { createScanApiGate } from "../../../../../../lib/scan-api/compose";
import { createScanApiHandlers } from "../../../../../../lib/scan-api/scan-api";

export const runtime = "nodejs";
const handlers = createScanApiHandlers(createScanApiGate());

/**
 * The complete report. It is a separate route from the status projection on purpose: the status
 * route can serve a viewer that is merely following a scan, while this one answers only the
 * authenticated owner holding an active entitlement — and never carries the report in any other
 * answer. The account comes from the verified session and the anonymous proof from the scoped
 * cookie; neither is accepted from the request.
 */
export async function GET(request: Request, context: { params: Promise<{ scanId: string }> }) {
  const { scanId } = await context.params;
  return handlers.readReport(request, scanId);
}
