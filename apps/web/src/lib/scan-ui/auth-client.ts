import { authProblemV1Schema, authSessionStateV1Schema } from "@site-compliance/shared/auth-api-v1";
import type { AuthProblemCodeV1 } from "@site-compliance/shared/auth-api-v1";
import { RESEND_COOLDOWN_FALLBACK_SECONDS } from "./funnel";

/**
 * Browser calls to the existing authentication routes, and nothing else.
 *
 * This module has no endpoint of its own, no bypass and no fallback: it speaks to
 * `POST /api/v1/auth/code`, `GET`/`POST /api/v1/auth/session` and
 * `POST /api/v1/scans/{id}/claim` exactly as they are documented, and it turns each answer into a
 * value the funnel can branch on. A network failure, an unreadable body and an unexpected status
 * are all the same kind of answer here — `unavailable` — and never an exception that could escape
 * into a render.
 *
 * No secret passes through: the session token exists only inside the HttpOnly cookie the server
 * sets, `fetch` sends it because the request is same-origin, and neither the address nor the code
 * is ever written to storage, a log or a URL.
 */

export type AuthSessionResult =
  | { readonly kind: "authenticated" }
  | { readonly kind: "anonymous" }
  /** This deployment does not offer authentication: the route answers a bare 404. */
  | { readonly kind: "disabled" }
  | { readonly kind: "unavailable" };

export type RequestCodeResult =
  | { readonly kind: "accepted"; readonly resendSeconds: number }
  | { readonly kind: "rate_limited"; readonly retryAfterSeconds: number }
  | { readonly kind: "invalid_email" }
  | { readonly kind: "problem"; readonly code: AuthProblemCodeV1 }
  /** A deployment without authentication: a bare 404, exactly as the session read answers. */
  | { readonly kind: "disabled" }
  | { readonly kind: "unavailable" };

export type VerifyCodeResult =
  | { readonly kind: "authenticated"; readonly resendSeconds: number }
  | { readonly kind: "invalid_code" }
  | { readonly kind: "rate_limited"; readonly retryAfterSeconds: number }
  | { readonly kind: "problem"; readonly code: AuthProblemCodeV1 }
  | { readonly kind: "disabled" }
  | { readonly kind: "unavailable" };

export type ClaimScanResult =
  | { readonly kind: "claimed" }
  /** The session was gone or was never usable: nothing about the scan changed. */
  | { readonly kind: "unauthenticated" }
  /** No proof, another account's scan and a scan that does not exist are this one answer. */
  | { readonly kind: "not_found" }
  | { readonly kind: "rate_limited"; readonly retryAfterSeconds: number }
  | { readonly kind: "problem"; readonly code: AuthProblemCodeV1 }
  | { readonly kind: "unavailable" };

interface CallOptions {
  readonly signal?: AbortSignal | undefined;
  readonly fetchFn?: typeof fetch | undefined;
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/**
 * A bounded integer from a header, or null. The value is read only to hold a control for as long
 * as the server asked; it is never rendered as information about anything.
 */
function positiveSeconds(value: string | null): number | null {
  if (value === null || !/^\d{1,5}$/.test(value.trim())) return null;
  const seconds = Number(value.trim());
  return seconds > 0 && seconds <= 3600 ? seconds : null;
}

/** The problem code of a refusal, or null when the body is not the published problem shape. */
async function problemCodeOf(response: Response): Promise<AuthProblemCodeV1 | null> {
  const parsed = authProblemV1Schema.safeParse(await response.json().catch(() => null));
  return parsed.success ? parsed.data.code : null;
}

async function postJson(
  href: string,
  body: unknown,
  options: CallOptions,
): Promise<Response | null> {
  const fetchFn = options.fetchFn ?? fetch;
  try {
    return await fetchFn(href, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: options.signal ?? null,
    });
  } catch (error) {
    if (isAbortError(error)) return null;
    return null;
  }
}

/** GET /api/v1/auth/session — the only read of the session this interface makes. */
export async function readAuthSession(options: CallOptions = {}): Promise<AuthSessionResult> {
  const fetchFn = options.fetchFn ?? fetch;
  let response: Response;
  try {
    response = await fetchFn("/api/v1/auth/session", {
      headers: { Accept: "application/json" },
      signal: options.signal ?? null,
    });
  } catch {
    return { kind: "unavailable" };
  }
  if (response.status === 404) return { kind: "disabled" };
  if (response.status !== 200) return { kind: "unavailable" };
  const parsed = authSessionStateV1Schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) return { kind: "unavailable" };
  return parsed.data.status === "authenticated" ? { kind: "authenticated" } : { kind: "anonymous" };
}

/**
 * POST /api/v1/auth/code — asks for a one-time code. The answer is the same for a new address and
 * an existing one, and the only extra information is the server's own resend cooldown, which the
 * accepted response states in `Retry-After`.
 */
export async function requestAuthCode(
  email: string,
  options: CallOptions = {},
): Promise<RequestCodeResult> {
  const response = await postJson("/api/v1/auth/code", { email }, options);
  if (response === null) return { kind: "unavailable" };
  if (response.status === 202)
    return {
      kind: "accepted",
      resendSeconds:
        positiveSeconds(response.headers.get("retry-after")) ?? RESEND_COOLDOWN_FALLBACK_SECONDS,
    };
  if (response.status === 404) return { kind: "disabled" };
  if (response.status === 429)
    return {
      kind: "rate_limited",
      retryAfterSeconds:
        positiveSeconds(response.headers.get("retry-after")) ?? RESEND_COOLDOWN_FALLBACK_SECONDS,
    };
  const code = await problemCodeOf(response);
  // A 400 here is a refused address format, identical for every address: it can never say
  // whether the mailbox is known, and it is the only 400 this route produces.
  if (response.status === 400) return { kind: "invalid_email" };
  return code === null ? { kind: "unavailable" } : { kind: "problem", code };
}

/**
 * POST /api/v1/auth/session — verifies the code and opens the session. The answer names no
 * account, no address and no token: the session exists only as the cookie the response set.
 */
export async function verifyAuthCode(
  email: string,
  code: string,
  options: CallOptions = {},
): Promise<VerifyCodeResult> {
  const response = await postJson("/api/v1/auth/session", { email, code }, options);
  if (response === null) return { kind: "unavailable" };
  if (response.status === 200)
    return {
      kind: "authenticated",
      resendSeconds: RESEND_COOLDOWN_FALLBACK_SECONDS,
    };
  // Wrong, expired, already used and over-limit codes are one answer by contract, so this branch
  // does not need to tell them apart — and the interface must not either.
  if (response.status === 400) return { kind: "invalid_code" };
  if (response.status === 429)
    return {
      kind: "rate_limited",
      retryAfterSeconds:
        positiveSeconds(response.headers.get("retry-after")) ?? RESEND_COOLDOWN_FALLBACK_SECONDS,
    };
  // The only 404 this route produces is a deployment where authentication is switched off: it is
  // the same bare answer the session read gives, and it is reported as the same state.
  if (response.status === 404) return { kind: "disabled" };
  const problem = await problemCodeOf(response);
  return problem === null ? { kind: "unavailable" } : { kind: "problem", code: problem };
}

/**
 * POST /api/v1/scans/{id}/claim — links the anonymously created scan to the account of the
 * verified session. The body is empty on purpose: the account comes from the session and the
 * anonymous proof from the scoped cookie, so neither is ever sent by this code.
 */
export async function claimScan(
  scanId: string,
  options: CallOptions = {},
): Promise<ClaimScanResult> {
  const response = await postJson(`/api/v1/scans/${encodeURIComponent(scanId)}/claim`, {}, options);
  if (response === null) return { kind: "unavailable" };
  if (response.status === 200) return { kind: "claimed" };
  if (response.status === 401) return { kind: "unauthenticated" };
  if (response.status === 404) return { kind: "not_found" };
  if (response.status === 429)
    return {
      kind: "rate_limited",
      retryAfterSeconds:
        positiveSeconds(response.headers.get("retry-after")) ?? RESEND_COOLDOWN_FALLBACK_SECONDS,
    };
  const code = await problemCodeOf(response);
  return code === null ? { kind: "unavailable" } : { kind: "problem", code };
}
