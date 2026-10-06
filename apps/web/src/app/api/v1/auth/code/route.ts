import { createAuthGate } from "../../../../../lib/auth/composition";
import { createAuthApiHandlers } from "../../../../../lib/auth/auth-api";

export const runtime = "nodejs";
const handlers = createAuthApiHandlers(createAuthGate());

/** Request a one-time code. The answer never depends on the address being known. */
export async function POST(request: Request) {
  return handlers.requestCode(request);
}
