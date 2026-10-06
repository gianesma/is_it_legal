import { createAuthGate } from "../../../../../../lib/auth/composition";
import { createAuthApiHandlers } from "../../../../../../lib/auth/auth-api";

export const runtime = "nodejs";
const handlers = createAuthApiHandlers(createAuthGate());

/**
 * Claim an anonymously created scan for the account of the verified session. The account comes
 * from the session and the anonymous proof from the scoped cookie: the body carries neither.
 */
export async function POST(request: Request, context: { params: Promise<{ scanId: string }> }) {
  return handlers.claimScan(request, (await context.params).scanId);
}
