import { createScanApiGate } from "../../../../lib/scan-api/compose";
import { createScanApiHandlers } from "../../../../lib/scan-api/scan-api";

const handlers = createScanApiHandlers(createScanApiGate());

export async function POST(request: Request) {
  return handlers.create(request);
}
