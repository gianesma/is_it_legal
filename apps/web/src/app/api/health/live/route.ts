import { healthResponse } from "../../../../lib/health/health";

/** Liveness: the process answered. No database, configuration or sensitive access. */
export async function GET() {
  return healthResponse(true);
}
