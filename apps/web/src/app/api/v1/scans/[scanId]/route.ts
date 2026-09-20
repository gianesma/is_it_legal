import { createScanApiGate } from "../../../../../lib/scan-api/compose";
import { createScanApiHandlers } from "../../../../../lib/scan-api/scan-api";

const handlers = createScanApiHandlers(createScanApiGate());

export async function GET(request: Request, context: { params: Promise<{ scanId: string }> }) {
  const { scanId } = await context.params;
  return handlers.read(request, scanId);
}
