import { EMAIL_CODE_AUTH_PROVIDER } from "@site-compliance/shared";
import type { AuthGate, AuthRuntime } from "./composition";

/**
 * The two primitives that turn a verified session into the internal account identifier of this
 * application, kept in their own module so both the authentication surface and the scan read
 * surface use exactly one implementation.
 *
 * Nothing here authenticates anybody: the session is read from the library's own verified state,
 * and the value that leaves is always the internal `accountId`. An email address, a provider
 * subject or a token never crosses this boundary, and no caller of these functions can name one.
 */

/** The library's own user identifier inside the verified session payload. */
export function readUserId(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const user = (payload as { user?: unknown }).user;
  if (typeof user !== "object" || user === null) return null;
  const id = (user as { id?: unknown }).id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

/**
 * The internal account of a verified identity. Resolution is idempotent: the session exists only
 * after this same call succeeded once, so a read can never create an account that was not
 * already linked to a verified identity.
 */
export async function resolveAccountForUser(
  runtime: AuthRuntime,
  userId: string,
): Promise<string | null> {
  const resolution = await runtime.accounts.resolveAccount({
    provider: EMAIL_CODE_AUTH_PROVIDER,
    subject: userId,
  });
  return resolution.ok ? resolution.value.accountId : null;
}

/** The verified account behind a request, or null. A header, a body or a query is never read. */
export type AccountIdResolver = (headers: Headers) => Promise<string | null>;

/**
 * The resolver the scan surfaces receive as their account seam. It answers `null` — never an
 * error — when authentication is disabled, when the composition is unavailable or when the
 * session is absent or unusable, so its callers degrade to the anonymous proof instead of
 * inventing an identity. It can only ever *narrow* access: a request without a verified session
 * stays anonymous, and nothing here can grant an entitlement or unlock a report.
 */
export function createAccountResolver(gate: AuthGate): AccountIdResolver {
  return async (headers: Headers): Promise<string | null> => {
    try {
      if (!gate.isEnabled()) return null;
      const runtime = await gate.loadRuntime();
      if (!runtime) return null;
      const session = await runtime.authentication.api.getSession({ headers });
      if (!session) return null;
      const userId = readUserId(session);
      return userId === null ? null : await resolveAccountForUser(runtime, userId);
    } catch {
      // An unusable session is no session: the caller is treated as anonymous, never as an account.
      return null;
    }
  };
}
