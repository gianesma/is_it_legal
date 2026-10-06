import { EMAIL_CODE_AUTH_PROVIDER } from "@site-compliance/shared";
import {
  AUTH_API_VERSION,
  authCodeRequestV1Schema,
  authCodeVerifyRequestV1Schema,
  authProblemDefinitionsV1,
  authScanClaimParamsV1Schema,
} from "@site-compliance/shared/auth-api-v1";
import type { AuthProblemCodeV1 } from "@site-compliance/shared/auth-api-v1";
import { correlationIdFor, clientScopeHashFromHeaders } from "../scan-api/scan-api";
import type { ScanApiRequest } from "../scan-api/scan-api";
import { allowedOrigins } from "./config";
import type { AuthGate, AuthRuntime } from "./composition";
import { opaqueKey } from "./keys";

/**
 * The thin public HTTP surface of the authentication layer, versioned independently from the scan
 * API. It is deliberately tiny: five operations over the pinned library's own endpoints, with the
 * checks the library cannot make for this deployment (origin on every mutating operation,
 * per-recipient budget) and with the responses the public contract promises (never a code, never a
 * token in a body, never a detail that distinguishes one address or one failure from another).
 *
 * The library's own HTTP handler is never mounted: that would publish the endpoints of the plugin
 * that this increment does not expose.
 */

/** Hard limit for a raw authentication body: one address and one six-digit code fit many times. */
export const MAX_AUTH_API_BODY_BYTES = 4 * 1024;

type AuthJson = {
  status: number;
  contentType: string;
  body: unknown;
  setCookie?: readonly string[] | undefined;
  retryAfterSeconds?: number | undefined;
  correlation: string;
};

const CORRELATION_HEADER = "X-Correlation-Id";

function authResponse(description: AuthJson): Response {
  const headers = new Headers({
    "Content-Type": description.contentType,
    // Nothing on this surface is cacheable by a browser, a proxy or a CDN.
    "Cache-Control": "no-store",
    [CORRELATION_HEADER]: description.correlation,
  });
  // A bearer credential only ever travels here, and always in its HttpOnly cookie form. Each
  // cookie keeps its own header line, exactly as the library produced it.
  for (const cookie of description.setCookie ?? []) headers.append("Set-Cookie", cookie);
  if (description.retryAfterSeconds !== undefined)
    headers.set("Retry-After", String(description.retryAfterSeconds));
  return new Response(description.body === undefined ? null : JSON.stringify(description.body), {
    status: description.status,
    headers,
  });
}

/** Sanitized RFC 7807 problem built from the closed contract; the fields list is never echoed. */
function problemResponse(
  code: AuthProblemCodeV1,
  correlation: string,
  fields: readonly ("body" | "email" | "code" | "scanId")[] = [],
  retryAfterSeconds?: number,
): Response {
  const definition = authProblemDefinitionsV1[code];
  return authResponse({
    status: definition.status,
    contentType: "application/problem+json",
    body: {
      apiVersion: AUTH_API_VERSION,
      type: "about:blank",
      code,
      title: definition.title,
      status: definition.status,
      detail: definition.detail,
      ...(fields.length === 0
        ? {}
        : { errors: fields.map((field) => ({ field, code: "invalid" })) }),
    },
    // The contract bounds this value at one hour; a longer window is reported as one hour, so the
    // body, the header and the published schema can never disagree.
    ...(code === "rate_limited"
      ? { retryAfterSeconds: Math.min(3600, Math.max(1, retryAfterSeconds ?? 60)) }
      : {}),
    correlation,
  });
}

/** Generic 404 with no contract details: a disabled surface is indistinguishable from an absent one. */
function disabledResponse(correlation: string): Response {
  return new Response(null, {
    status: 404,
    headers: new Headers({ "Cache-Control": "no-store", [CORRELATION_HEADER]: correlation }),
  });
}

function jsonResponse(
  status: number,
  body: unknown,
  correlation: string,
  setCookie?: readonly string[],
): Response {
  return authResponse({
    status,
    contentType: "application/json",
    body,
    setCookie,
    correlation,
  });
}

function isJsonContentType(value: string | null): boolean {
  return value !== null && value.split(";")[0]!.trim().toLowerCase() === "application/json";
}

/** Bounded raw body read: the limit holds with or without a Content-Length. */
async function readBodyText(request: ScanApiRequest): Promise<string | null> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && /^\d+$/.test(contentLength)) {
    if (
      !Number.isSafeInteger(Number(contentLength)) ||
      Number(contentLength) > MAX_AUTH_API_BODY_BYTES
    )
      return null;
  }
  const decoder = new TextDecoder();
  let text = "";
  if (request.body) {
    const reader = request.body.getReader();
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_AUTH_API_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  }
  return text;
}

async function readJsonBody(request: ScanApiRequest): Promise<unknown | null> {
  const text = await readBodyText(request);
  if (text === null) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

/**
 * Trims and lower-cases the address before validation, so the same mailbox always yields the same
 * stored address and the same budget bucket. Structure is untouched: every other key still has to
 * satisfy the strict contract.
 */
function normalizeEmailInput(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  if (typeof record.email !== "string") return value;
  return { ...record, email: record.email.trim().toLowerCase() };
}

function normalizeCodeInput(value: unknown): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
  const record = value as Record<string, unknown>;
  if (typeof record.code !== "string") return value;
  return { ...record, code: record.code.trim() };
}

/**
 * A mutating operation is accepted only from an origin this deployment serves. A request without
 * an Origin header is refused: a browser always sends one on a state-changing request, so its
 * absence is exactly the signature of a caller that this surface does not serve.
 */
function originAllowed(runtime: AuthRuntime, headers: Headers): boolean {
  const origin = headers.get("origin");
  return origin !== null && allowedOrigins(runtime.config).includes(origin);
}

/** The library reports a rejected code as 400 (wrong, expired, used) or 403 (budget exhausted). */
function isRejectedCode(status: number): boolean {
  return status === 400 || status === 401 || status === 403;
}

/**
 * The origin budget every mutating operation passes through, before anything else happens. The
 * origin itself is never stored: the bucket key is a secret-keyed digest of it, exactly like the
 * per-recipient one, so no limit here keeps a readable value.
 */
function originBudget(runtime: AuthRuntime, headers: Headers) {
  const origin = headers.get("origin") ?? "";
  return runtime.originThrottle.consume(
    opaqueKey(runtime.config.secret, "origin-budget", origin),
    runtime.now(),
  );
}

function setCookieValues(headers: Headers): readonly string[] {
  // Node exposes every Set-Cookie separately; the joined header is the fallback only.
  return typeof headers.getSetCookie === "function"
    ? headers.getSetCookie()
    : [headers.get("set-cookie")].filter((value): value is string => value !== null);
}

/** The verified identity the internal account is linked to: the library's own user identifier. */
async function resolveAccountForUser(runtime: AuthRuntime, userId: string): Promise<string | null> {
  const resolution = await runtime.accounts.resolveAccount({
    provider: EMAIL_CODE_AUTH_PROVIDER,
    subject: userId,
  });
  return resolution.ok ? resolution.value.accountId : null;
}

function readUserId(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const user = (payload as { user?: unknown }).user;
  if (typeof user !== "object" || user === null) return null;
  const id = (user as { id?: unknown }).id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

export interface AuthApiHandlers {
  requestCode(request: ScanApiRequest): Promise<Response>;
  verifyCode(request: ScanApiRequest): Promise<Response>;
  readSession(request: ScanApiRequest): Promise<Response>;
  signOut(request: ScanApiRequest): Promise<Response>;
  claimScan(request: ScanApiRequest, scanId: unknown): Promise<Response>;
}

/**
 * Handlers over the gate. Every path starts the same way — disabled, unavailable, wrong origin —
 * and every response carries the correlation identifier, `no-store` and, where a session is
 * created or destroyed, only the cookie the library itself produced.
 */
export function createAuthApiHandlers(gate: AuthGate): AuthApiHandlers {
  /** Shared preamble: a disabled surface answers 404, an unavailable one a generic 503. */
  async function runtimeFor(
    request: ScanApiRequest,
    correlation: string,
    requireOrigin: boolean,
  ): Promise<{ ok: true; runtime: AuthRuntime } | { ok: false; response: Response }> {
    if (!gate.isEnabled()) return { ok: false, response: disabledResponse(correlation) };
    const runtime = await gate.loadRuntime();
    if (!runtime)
      return { ok: false, response: problemResponse("service_unavailable", correlation) };
    if (!requireOrigin) return { ok: true, runtime };
    if (!originAllowed(runtime, request.headers))
      return { ok: false, response: problemResponse("forbidden", correlation) };
    // Every mutating operation spends one unit of its origin's budget. The refusal is the same
    // problem for every route and reveals nothing but the limit itself.
    const budget = originBudget(runtime, request.headers);
    if (!budget.allowed)
      return {
        ok: false,
        response: problemResponse("rate_limited", correlation, [], budget.retryAfterSeconds),
      };
    return { ok: true, runtime };
  }

  return {
    async requestCode(request: ScanApiRequest): Promise<Response> {
      const correlation = correlationIdFor(request.headers);
      try {
        const ready = await runtimeFor(request, correlation, true);
        if (!ready.ok) return ready.response;
        const { runtime } = ready;
        if (!isJsonContentType(request.headers.get("content-type")))
          return problemResponse("invalid_request", correlation, ["body"]);
        const raw = await readJsonBody(request);
        if (raw === null) return problemResponse("invalid_request", correlation, ["body"]);
        const parsed = authCodeRequestV1Schema.safeParse(normalizeEmailInput(raw));
        if (!parsed.success) return problemResponse("invalid_request", correlation, ["email"]);
        const email = parsed.data.email;
        const decision = runtime.throttle.consume(
          opaqueKey(runtime.config.secret, "code-recipient", email),
          runtime.now(),
        );
        if (!decision.allowed)
          return problemResponse("rate_limited", correlation, [], decision.retryAfterSeconds);
        await runtime.authentication.api.sendVerificationOTP({
          body: { email, type: "sign-in" },
          headers: request.headers,
        });
        // Accepted, always: a new address, an existing one and a sender that failed are the same
        // response, so nothing here can be used to learn whether an address is known.
        return jsonResponse(
          202,
          { apiVersion: AUTH_API_VERSION, disposition: "accepted" },
          correlation,
        );
      } catch {
        // No cause, no field, no value: an infrastructure failure is never an enumeration signal.
        return problemResponse("service_unavailable", correlation);
      }
    },

    async verifyCode(request: ScanApiRequest): Promise<Response> {
      const correlation = correlationIdFor(request.headers);
      try {
        const ready = await runtimeFor(request, correlation, true);
        if (!ready.ok) return ready.response;
        const { runtime } = ready;
        if (!isJsonContentType(request.headers.get("content-type")))
          return problemResponse("invalid_request", correlation, ["body"]);
        const raw = await readJsonBody(request);
        if (raw === null) return problemResponse("invalid_request", correlation, ["body"]);
        const parsed = authCodeVerifyRequestV1Schema.safeParse(
          normalizeCodeInput(normalizeEmailInput(raw)),
        );
        if (!parsed.success)
          return problemResponse(
            "invalid_request",
            correlation,
            parsed.error.issues.some((issue) => issue.path[0] === "code") ? ["code"] : ["email"],
          );
        const outcome = await runtime.authentication.api.signInEmailOTP({
          body: { email: parsed.data.email, otp: parsed.data.code },
          headers: request.headers,
          asResponse: true,
        });
        // The library reports a wrong, an expired, an already used and an over-budget code as the
        // same rejection; every other failure is reported as an unavailable service, never as a
        // cause, and never as something that could distinguish one address from another.
        if (!outcome.ok)
          return isRejectedCode(outcome.status)
            ? problemResponse("invalid_code", correlation)
            : problemResponse("service_unavailable", correlation);
        // The session exists from here on: nothing is returned before the internal account it
        // belongs to has been resolved, so a verified identity is never left unlinked.
        const userId = readUserId(await outcome.json().catch(() => null));
        if (userId === null) return problemResponse("internal_error", correlation);
        const accountId = await resolveAccountForUser(runtime, userId);
        if (accountId === null) return problemResponse("service_unavailable", correlation);
        // The body of the library's answer carries the session token; it is dropped here and only
        // the HttpOnly cookie it produced is forwarded.
        return jsonResponse(
          200,
          { apiVersion: AUTH_API_VERSION, status: "authenticated" },
          correlation,
          setCookieValues(outcome.headers),
        );
      } catch {
        return problemResponse("service_unavailable", correlation);
      }
    },

    async readSession(request: ScanApiRequest): Promise<Response> {
      const correlation = correlationIdFor(request.headers);
      try {
        if (!gate.isEnabled()) return disabledResponse(correlation);
        const runtime = await gate.loadRuntime();
        if (!runtime) return problemResponse("service_unavailable", correlation);
        // A read never mutates and never requires an origin: it answers with the state only.
        const session = await runtime.authentication.api.getSession({ headers: request.headers });
        return jsonResponse(
          200,
          {
            apiVersion: AUTH_API_VERSION,
            status: session ? "authenticated" : "anonymous",
          },
          correlation,
        );
      } catch {
        return problemResponse("service_unavailable", correlation);
      }
    },

    async signOut(request: ScanApiRequest): Promise<Response> {
      const correlation = correlationIdFor(request.headers);
      try {
        const ready = await runtimeFor(request, correlation, true);
        if (!ready.ok) return ready.response;
        const { runtime } = ready;
        // The library deletes the session row itself: revocation is server side, and clearing the
        // cookie is only what the browser needs to stop presenting a token that is already gone.
        const outcome = await runtime.authentication.api.signOut({
          headers: request.headers,
          asResponse: true,
        });
        return jsonResponse(
          200,
          { apiVersion: AUTH_API_VERSION, status: "signed_out" },
          correlation,
          setCookieValues(outcome.headers),
        );
      } catch {
        return problemResponse("service_unavailable", correlation);
      }
    },

    async claimScan(request: ScanApiRequest, scanId: unknown): Promise<Response> {
      const correlation = correlationIdFor(request.headers);
      try {
        const ready = await runtimeFor(request, correlation, true);
        if (!ready.ok) return ready.response;
        const { runtime } = ready;
        const parsed = authScanClaimParamsV1Schema.safeParse({ scanId });
        if (!parsed.success) return problemResponse("invalid_request", correlation, ["scanId"]);
        const session = await runtime.authentication.api.getSession({ headers: request.headers });
        if (!session) return problemResponse("unauthenticated", correlation);
        const userId = readUserId(session);
        if (userId === null) return problemResponse("internal_error", correlation);
        // The account is derived from the verified session and the anonymous proof from the scoped
        // cookie: neither is accepted from the request body, and no route ever reads one from there.
        const accountId = await resolveAccountForUser(runtime, userId);
        if (accountId === null) return problemResponse("service_unavailable", correlation);
        const clientScopeHash = clientScopeHashFromHeaders(request.headers);
        // No proof and someone else's scan are the same answer as a scan that does not exist.
        if (clientScopeHash === undefined) return problemResponse("scan_not_found", correlation);
        const outcome = await runtime.accounts.claimAnonymousScan({
          scanId: parsed.data.scanId,
          clientScopeHash,
          accountId,
        });
        if (!outcome.ok) return problemResponse("internal_error", correlation);
        if (outcome.value.status !== "claimed")
          return problemResponse("scan_not_found", correlation);
        return jsonResponse(200, { apiVersion: AUTH_API_VERSION, status: "claimed" }, correlation);
      } catch {
        return problemResponse("service_unavailable", correlation);
      }
    },
  };
}
