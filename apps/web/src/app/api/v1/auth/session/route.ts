import { createAuthGate } from "../../../../../lib/auth/composition";
import { createAuthApiHandlers } from "../../../../../lib/auth/auth-api";

export const runtime = "nodejs";
const handlers = createAuthApiHandlers(createAuthGate());

/** Verify a code and open a session; the token travels only inside the HttpOnly cookie. */
export async function POST(request: Request) {
  return handlers.verifyCode(request);
}

/** Current session state: authenticated or anonymous, and nothing about who. */
export async function GET(request: Request) {
  return handlers.readSession(request);
}

/** Logout: the session is revoked server side and the cookie is cleared. */
export async function DELETE(request: Request) {
  return handlers.signOut(request);
}
