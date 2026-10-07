import { randomUUID } from "node:crypto";
import {
  CHECKOUT_API_VERSION,
  CHECKOUT_ERROR_STATUS,
  CHECKOUT_INTENT_ATTEMPT_SECONDS,
  ENTITLEMENT_PRODUCT_CODE,
  checkoutRequestV1Schema,
  opaqueJobIdSchema,
} from "@site-compliance/shared";
import type {
  CheckoutErrorCode,
  PaddleCheckoutConfig,
  PaddleEnvironment,
} from "@site-compliance/shared";
import { correlationIdFor } from "../scan-api/scan-api";
import { createPaddleCheckoutClient } from "./paddle-client";
import type { PaddleCheckoutClient } from "./paddle-client";
import { logCheckoutIntent } from "./log";
import type { CheckoutIntentOutcome, CheckoutLogSink } from "./log";
import type { CheckoutStore } from "./store";

/**
 * `POST /api/v1/scans/{scanId}/checkout`: the server-side half of a purchase.
 *
 * The browser asks for a payment and learns nothing but which environment answered, the identifier
 * of a transaction it may open, and the publishable token Paddle.js is initialized with. Everything
 * that decides the purchase is here or below it: the account comes from the verified session, the
 * scan from the path, the product from the catalogue, the price, the credential and the host from
 * the validated configuration — and the attempt is a row this process wrote before it called
 * anybody.
 *
 * This route cannot grant anything. It creates an attempt and a transaction; the entitlement
 * exists only after a signed notification has been verified and matched to that attempt.
 */

/** Hard limit for the raw request body: the contract's body is empty, so this is generous. */
export const MAX_CHECKOUT_BODY_BYTES = 4 * 1024;

/**
 * The attempt window: how long a `creating` attempt may stay in flight before a later request
 * treats it as an ambiguous one that only an operator may resolve.
 */
const ATTEMPT_SECONDS = CHECKOUT_INTENT_ATTEMPT_SECONDS;

export interface CheckoutRequest {
  headers: Headers;
  body: ReadableStream<Uint8Array> | null;
}

/**
 * What the route is wired to. `configuration` returns the validated Paddle configuration or null
 * when this deployment takes no payment; it is called at most once per request and never at import
 * time, so nothing about the provider is read during a build.
 */
export interface CheckoutGate {
  configuration(): PaddleCheckoutConfig | null;
  loadStore(): Promise<CheckoutStore | null>;
  /** The verified internal account of a request, or null. Never anything the request asserted. */
  resolveAccountId(headers: Headers): Promise<string | null>;
}

export interface CheckoutHandlerOptions {
  /** Injected in tests, so no test can ever reach the network; the shipped one is the adapter. */
  createClient(config: PaddleCheckoutConfig): PaddleCheckoutClient;
  mintIntentId(): string;
  sink: CheckoutLogSink;
  now(): number;
}

function jsonResponse(body: unknown, status: number, correlation: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Correlation-Id": correlation,
    },
  });
}

function errorResponse(code: CheckoutErrorCode, correlation: string): Response {
  return jsonResponse(
    { apiVersion: CHECKOUT_API_VERSION, error: code },
    CHECKOUT_ERROR_STATUS[code],
    correlation,
  );
}

/**
 * Reads the body and returns the parsed request, or a refusal. The contract's body is the empty
 * object — the request carries no field at all, which is why every key is refused rather than
 * ignored: there is nothing a client could send that any layer above would read, so accepting one
 * would only hide a mistake.
 */
async function readCheckoutRequest(
  request: CheckoutRequest,
): Promise<{ ok: true } | { ok: false }> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && /^\d+$/.test(contentLength)) {
    if (
      !Number.isSafeInteger(Number(contentLength)) ||
      Number(contentLength) > MAX_CHECKOUT_BODY_BYTES
    )
      return { ok: false };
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
      if (total > MAX_CHECKOUT_BODY_BYTES) {
        await reader.cancel().catch(() => undefined);
        return { ok: false };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  }
  const trimmed = text.trim();
  if (trimmed.length === 0) return { ok: true };
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false };
  }
  return checkoutRequestV1Schema.safeParse(parsed).success ? { ok: true } : { ok: false };
}

export function createCheckoutHandlers(
  gate: CheckoutGate,
  options: Partial<CheckoutHandlerOptions> = {},
) {
  const createClient = options.createClient ?? createPaddleCheckoutClient;
  const mintIntentId = options.mintIntentId ?? (() => randomUUID());
  const sink = options.sink ?? (() => undefined);
  const now = options.now ?? (() => Date.now());

  return {
    /**
     * The whole flow of one purchase attempt, in the order the contract states it: authenticate,
     * answer a report that is already unlocked, open or reuse the single attempt of this account
     * and scan, authorize it — the commit that permits the provider call — and only then call the
     * provider, once, without retrying. Every failure between those steps leaves a stored state an
     * operator can read; none of them can leave a transaction that unlocks anything.
     */
    async create(request: CheckoutRequest, scanId: unknown): Promise<Response> {
      const started = now();
      const correlation = correlationIdFor(request.headers);
      const log = (
        outcome: CheckoutIntentOutcome,
        code: "provider_rejected" | "ambiguous_creation" | "none",
        environment: PaddleEnvironment | "none",
      ) =>
        logCheckoutIntent(sink, {
          outcome,
          code,
          environment,
          correlationId: correlation,
          durationMs: now() - started,
        });
      let config: PaddleCheckoutConfig | null;
      try {
        config = gate.configuration();
      } catch {
        config = null;
      }
      if (config === null) {
        log("not_configured", "none", "none");
        return errorResponse("checkout_not_configured", correlation);
      }
      // The browser half is as necessary as the server half here, and for a reason that is about
      // the visitor rather than about this process: without the publishable token no page can open
      // a checkout, and creating a transaction anyway would create a chargeable object nobody
      // could complete. The capability reports this deployment as `server_only`; a client that
      // ignores it still gets no transaction.
      if (config.clientToken === null) {
        log("not_configured", "none", config.environment);
        return errorResponse("checkout_not_configured", correlation);
      }
      const clientToken = config.clientToken;
      const environment = config.environment;
      const parsed = await readCheckoutRequest(request).catch(() => ({ ok: false }) as const);
      if (!parsed.ok) {
        log("invalid_request", "none", environment);
        return errorResponse("invalid_request", correlation);
      }
      const accountId = await gate.resolveAccountId(request.headers).catch(() => null);
      if (accountId === null) {
        log("unauthenticated", "none", environment);
        return errorResponse("authentication_required", correlation);
      }
      // A malformed identifier is answered exactly like one that does not exist, before any query.
      const target = opaqueJobIdSchema.safeParse(scanId);
      if (!target.success) {
        log("not_found", "none", environment);
        return errorResponse("not_found", correlation);
      }
      const store = await gate.loadStore().catch(() => null);
      if (store === null) {
        log("unavailable", "none", environment);
        return errorResponse("checkout_unavailable", correlation);
      }
      try {
        // The report is unlocked already: no attempt is opened and no transaction is created, so
        // the same report is never sold twice.
        const entitlement = await store.findEntitlement(
          accountId,
          target.data,
          ENTITLEMENT_PRODUCT_CODE,
        );
        if (entitlement !== null && entitlement.state === "active") {
          log("already_unlocked", "none", environment);
          return jsonResponse(
            { apiVersion: CHECKOUT_API_VERSION, status: "already_unlocked", environment },
            200,
            correlation,
          );
        }
        const opened = await store.openCheckoutIntent({
          id: mintIntentId(),
          accountId,
          scanId: target.data,
          productCode: ENTITLEMENT_PRODUCT_CODE,
          provider: config.provider,
          attemptSeconds: ATTEMPT_SECONDS,
        });
        if (opened.status === "not_found") {
          log("not_found", "none", environment);
          return errorResponse("not_found", correlation);
        }
        if (opened.status === "not_sellable") {
          // Not an error of the deployment and not a secret: this scan has no finished report.
          log("not_sellable", "none", environment);
          return errorResponse("checkout_unavailable", correlation);
        }
        if (opened.status === "in_progress") {
          log("in_progress", "none", environment);
          return errorResponse("intent_in_progress", correlation);
        }
        if (opened.status === "ambiguous") {
          // An attempt whose outcome nobody knows. Nothing is retried here: the attempt is
          // reconciled against the provider's dashboard by an operator, and until then no second
          // transaction is created for this report.
          log("ambiguous", "ambiguous_creation", environment);
          return errorResponse("checkout_unavailable", correlation);
        }
        if (opened.status === "reusable") {
          const stored = opened.intent.providerTransactionId;
          // A granted attempt whose entitlement is gone (revoked, or expired): the purchase exists
          // and only a human may decide what to do with it.
          if (opened.intent.status === "completed" || stored === null) {
            log("unavailable", "none", environment);
            return errorResponse("checkout_unavailable", correlation);
          }
          log("reused", "none", environment);
          return jsonResponse(
            {
              apiVersion: CHECKOUT_API_VERSION,
              status: "ready",
              transactionId: stored,
              environment,
              clientToken,
            },
            200,
            correlation,
          );
        }
        const authorized = await store.authorizeCheckoutIntent(opened.intent.id, ATTEMPT_SECONDS);
        if (authorized.status !== "updated") {
          log("unavailable", "none", environment);
          return errorResponse("checkout_unavailable", correlation);
        }
        const outcome = await createClient(config).createTransaction(opened.intent.id);
        if (outcome.status !== "created") {
          const code = outcome.status === "rejected" ? "provider_rejected" : "ambiguous_creation";
          await store
            .failCheckoutIntent(opened.intent.id, code)
            .catch(() => ({ status: "not_found" as const }));
          log(code === "provider_rejected" ? "rejected" : "ambiguous", code, environment);
          return errorResponse("checkout_unavailable", correlation);
        }
        const recorded = await store
          .recordCheckoutIntentReady(opened.intent.id, outcome.transactionId)
          .catch(() => ({ status: "not_found" as const }));
        if (recorded.status !== "updated") {
          // The transaction exists but this deployment could not store it: an operator reconciles
          // it. It is never handed to a browser, because nothing could match it back to an attempt.
          log("ambiguous", "ambiguous_creation", environment);
          return errorResponse("checkout_unavailable", correlation);
        }
        log("ready", "none", environment);
        return jsonResponse(
          {
            apiVersion: CHECKOUT_API_VERSION,
            status: "ready",
            transactionId: outcome.transactionId,
            environment,
            clientToken,
          },
          200,
          correlation,
        );
      } catch {
        log("unavailable", "none", environment);
        return errorResponse("checkout_unavailable", correlation);
      }
    },
  };
}
