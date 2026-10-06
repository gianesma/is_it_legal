import { createHash, randomBytes } from "node:crypto";
import {
  mapCreateScanRequestV1,
  mapScanApplicationErrorV1,
  mapScanDependencyUnavailableV1,
  mapScanPayloadTooLargeV1,
  presentCreateScanResultV1,
  presentReadScanResultV1,
} from "@site-compliance/scanner-core/application/http-v1";
import type { ApplicationResult } from "@site-compliance/scanner-core/application";
import { publicScanError } from "@site-compliance/shared";
import type { ManagedScanJob } from "@site-compliance/shared";

/** Hard limit for the raw request body; enforced while reading, with or without Content-Length. */
export const MAX_SCAN_API_BODY_BYTES = 16 * 1024;

export const SCAN_CLIENT_COOKIE_NAME = "scan_client";
export const SCAN_CLIENT_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;
/** 32 random bytes in base64url: 256 bits, 43 characters. */
const COOKIE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Narrow view of the application service used by the HTTP layer. */
export interface ScanApiApplication {
  submit(input: unknown): Promise<ApplicationResult<{ job: ManagedScanJob; reused: boolean }>>;
  read(id: unknown, clientScopeHash: string): Promise<ApplicationResult<ManagedScanJob>>;
}

/** Enabled state and lazy composition; a null application means repository not available. */
export interface ScanApiGate {
  isEnabled(): boolean;
  loadApplication(): Promise<ScanApiApplication | null>;
}

/** Minimal structural request surface; a fetch Request satisfies it. */
export interface ScanApiRequest {
  headers: Headers;
  body: ReadableStream<Uint8Array> | null;
}

export interface ScanApiHandlerOptions {
  secureCookie(): boolean;
}

type HttpDescription = {
  status: number;
  contentType: string;
  body: unknown;
  retryAfterSeconds?: number | undefined;
};

function jsonResponse(
  description: HttpDescription,
  setCookie?: string,
  correlation?: string,
): Response {
  const headers: Record<string, string> = {
    "Content-Type": description.contentType,
    "Cache-Control": "no-store",
  };
  if (setCookie !== undefined) headers["Set-Cookie"] = setCookie;
  // Integer seconds only, attached to the 429 rate-limit response and nothing else.
  if (description.retryAfterSeconds !== undefined)
    headers["Retry-After"] = String(description.retryAfterSeconds);
  // Correlation only ever travels as a response header; it never authorizes anything.
  if (correlation !== undefined) headers["X-Correlation-Id"] = correlation;
  return new Response(JSON.stringify(description.body), { status: description.status, headers });
}

/** Generic 404 with no contract details: disabled routes are indistinguishable from absent ones. */
function disabledResponse(correlation?: string): Response {
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (correlation !== undefined) headers["X-Correlation-Id"] = correlation;
  return new Response(null, { status: 404, headers });
}

const CORRELATION_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

/**
 * Inbound correlation accepted only in the strict format; anything else is replaced by a
 * freshly generated value. The identifier is echo-only: it is never read as authorization.
 */
export function correlationIdFor(headers: Headers): string {
  const inbound = headers.get("x-correlation-id");
  if (inbound !== null && CORRELATION_PATTERN.test(inbound)) return inbound;
  return randomBytes(12).toString("base64url");
}

function isJsonContentType(value: string | null): boolean {
  return value !== null && value.split(";")[0]!.trim().toLowerCase() === "application/json";
}

/** Only the SHA-256 of the opaque token ever leaves this module toward storage. */
function clientScopeHash(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function newClientToken(): string {
  return randomBytes(32).toString("base64url");
}

function cookieHeader(token: string, secure: boolean): string {
  return (
    `${SCAN_CLIENT_COOKIE_NAME}=${token}; Path=/api/v1/scans; HttpOnly; SameSite=Lax; ` +
    `Max-Age=${SCAN_CLIENT_COOKIE_MAX_AGE_SECONDS}` +
    (secure ? "; Secure" : "")
  );
}

/** Exact-name extraction; malformed or absent values are indistinguishable from no cookie. */
function parseCookieToken(headers: Headers): string | undefined {
  const cookie = headers.get("cookie");
  if (!cookie) return undefined;
  for (const part of cookie.split(";")) {
    const equals = part.indexOf("=");
    if (equals === -1) continue;
    const name = part.slice(0, equals).trim();
    const value = part.slice(equals + 1).trim();
    if (name === SCAN_CLIENT_COOKIE_NAME)
      return COOKIE_TOKEN_PATTERN.test(value) ? value : undefined;
  }
  return undefined;
}

/**
 * The anonymous principal's proof, as the claim route consumes it: the scoped cookie, hashed, or
 * nothing when the request carries no usable cookie. A malformed or absent value is
 * indistinguishable from no cookie at all, and the token itself never leaves this module.
 */
export function clientScopeHashFromHeaders(headers: Headers): string | undefined {
  const token = parseCookieToken(headers);
  return token === undefined ? undefined : clientScopeHash(token);
}

/** Bounded raw body read. Never buffers more than the configured limit. */
async function readBodyLimited(
  request: ScanApiRequest,
): Promise<{ ok: true; text: string } | { ok: false; description: HttpDescription }> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && /^\d+$/.test(contentLength)) {
    if (
      !Number.isSafeInteger(Number(contentLength)) ||
      Number(contentLength) > MAX_SCAN_API_BODY_BYTES
    )
      return { ok: false, description: mapScanPayloadTooLargeV1() };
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
      if (total > MAX_SCAN_API_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, description: mapScanPayloadTooLargeV1() };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  }
  return { ok: true, text };
}

/** Extract exactly the header this contract reads; duplicate values are rejected, never merged. */
function extractIdempotencyKey(
  headers: Headers,
): { ok: true; value: { "Idempotency-Key": string } | Record<string, never> } | { ok: false } {
  let found: string | undefined;
  let duplicate = false;
  for (const [name, value] of headers.entries()) {
    if (name.toLowerCase() !== "idempotency-key") continue;
    if (found !== undefined) duplicate = true;
    found = value;
  }
  if (duplicate) return { ok: false };
  return { ok: true, value: found === undefined ? {} : { "Idempotency-Key": found } };
}

export function createScanApiHandlers(gate: ScanApiGate, options?: Partial<ScanApiHandlerOptions>) {
  const secureCookie = options?.secureCookie ?? (() => process.env.NODE_ENV === "production");
  return {
    async create(request: ScanApiRequest): Promise<Response> {
      let issuedToken: string | undefined;
      const correlation = correlationIdFor(request.headers);
      try {
        if (!gate.isEnabled()) return disabledResponse(correlation);
        const token = parseCookieToken(request.headers);
        const effective = token ?? (issuedToken = newClientToken());
        const setCookie =
          issuedToken !== undefined ? cookieHeader(issuedToken, secureCookie()) : undefined;
        const respond = (description: HttpDescription) =>
          jsonResponse(description, setCookie, correlation);
        const application = await gate.loadApplication();
        if (!application) return respond(mapScanDependencyUnavailableV1());
        if (!isJsonContentType(request.headers.get("content-type")))
          return respond(
            mapScanApplicationErrorV1(publicScanError("invalid_input", "waiting"), "create"),
          );
        const body = await readBodyLimited(request);
        if (!body.ok) return respond(body.description);
        let parsed: unknown;
        try {
          parsed = JSON.parse(body.text);
        } catch {
          return respond(
            mapScanApplicationErrorV1(publicScanError("invalid_input", "waiting"), "create"),
          );
        }
        const key = extractIdempotencyKey(request.headers);
        if (!key.ok)
          return respond(
            mapScanApplicationErrorV1(publicScanError("invalid_input", "waiting"), "create", [
              "idempotencyKey",
            ]),
          );
        const mapped = mapCreateScanRequestV1(parsed, key.value);
        if (!mapped.ok) return respond(mapped.response);
        const result = await application.submit({
          ...mapped.command,
          clientScopeHash: clientScopeHash(effective),
        });
        return respond(presentCreateScanResultV1(result));
      } catch (error) {
        const setCookie =
          issuedToken !== undefined ? cookieHeader(issuedToken, secureCookie()) : undefined;
        return jsonResponse(mapScanApplicationErrorV1(error, "create"), setCookie, correlation);
      }
    },
    async read(request: ScanApiRequest, scanId: unknown): Promise<Response> {
      const correlation = correlationIdFor(request.headers);
      try {
        if (!gate.isEnabled()) return disabledResponse(correlation);
        const token = parseCookieToken(request.headers);
        if (token === undefined)
          return jsonResponse(
            mapScanApplicationErrorV1(publicScanError("not_found", "waiting"), "read"),
            undefined,
            correlation,
          );
        const application = await gate.loadApplication();
        if (!application)
          return jsonResponse(mapScanDependencyUnavailableV1(), undefined, correlation);
        const result = await application.read(scanId, clientScopeHash(token));
        return jsonResponse(presentReadScanResultV1(result), undefined, correlation);
      } catch (error) {
        return jsonResponse(mapScanApplicationErrorV1(error, "read"), undefined, correlation);
      }
    },
  };
}
