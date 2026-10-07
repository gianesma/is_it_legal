import { createScanApiGate } from "../../../../../lib/scan-api/compose";
import { createScanApiHandlers } from "../../../../../lib/scan-api/scan-api";

export const runtime = "nodejs";
const handlers = createScanApiHandlers(createScanApiGate());

/**
 * The status projection. A terminal scan carries the free preview and never the complete report,
 * which has its own route: this one is what a browser polls, with no entitlement of any kind.
 */
export async function GET(request: Request, context: { params: Promise<{ scanId: string }> }) {
  const { scanId } = await context.params;
  return handlers.readStatus(request, scanId);
}
