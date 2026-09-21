import { healthResponse } from "../../../../lib/health/health";
import { createScanReadinessCheck } from "../../../../lib/health/readiness";

const check = createScanReadinessCheck();

/** Readiness: ready without any pool when the API is disabled, otherwise a read-only probe. */
export async function GET() {
  return healthResponse(await check());
}
