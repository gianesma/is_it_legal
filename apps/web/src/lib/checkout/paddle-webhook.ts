import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  ENTITLEMENT_PRODUCT_CODE,
  PADDLE_CAPTURED_TRANSACTION_STATUSES,
  PADDLE_CUSTOM_DATA_INTENT_KEY,
  PADDLE_HANDLED_EVENT_TYPE,
  PADDLE_KNOWN_EVENT_TYPES,
  PADDLE_WEBHOOK_SIGNATURE_HEADER,
  PRODUCT_CURRENCY,
  PRODUCT_PRICE_MINOR_UNITS,
  REPORT_UNLOCKED_AVAILABILITY_DAYS,
  isPaddleSignatureFresh,
  paddleCheckoutCustomDataSchema,
  paddleTransactionIdSchema,
  paddleTransactionResponseSchema,
  paddleWebhookEnvelopeSchema,
  parsePaddleSignatureHeader,
} from "@site-compliance/shared";
import type {
  PaddleCheckoutConfig,
  PaddleEnvironment,
  PaddleTransaction,
  PaddleWebhookResultCode,
} from "@site-compliance/shared";
import { correlationIdFor } from "../scan-api/scan-api";
import { logCheckoutWebhook } from "./log";
import type { CheckoutLogCode, CheckoutLogSink, CheckoutWebhookOutcome } from "./log";
import type { CheckoutGate } from "./checkout-api";

/**
 * The Paddle notification endpoint: the only surface of this deployment that can ever grant an
 * entitlement, and it grants one only from a body whose signature it has just verified.
 *
 * The order below is the contract. The raw body is read once and bounded before anything looks at
 * it; the signature is verified over those exact bytes with a timing-safe comparison against every
 * `h1` the header carries; and only then is the body parsed. Nothing a browser sends can reach
 * this endpoint's effect: an open checkout, a success callback, a return URL, a query parameter or
 * a transaction identifier carried by a client all stop at this verification, because none of them
 * can produce a valid signature — and a replayed valid signature is answered by the stored event,
 * never by a second grant.
 */

/**
 * Generous for a notification and small enough that a hostile body cannot spend this process's
 * memory: the transaction entity this build reads is a few kilobytes.
 */
export const PADDLE_WEBHOOK_MAX_BYTES = 64 * 1024;

/** The closed answers of this endpoint; every one of them is a constant this build chose. */
type WebhookErrorCode =
  "invalid_signature" | "invalid_payload" | "payload_too_large" | "unavailable" | "deferred";

export interface PaddleWebhookRequest {
  headers: Headers;
  body: ReadableStream<Uint8Array> | null;
}

export interface PaddleWebhookHandlerOptions {
  sink: CheckoutLogSink;
  /** Injectable clock for the freshness window; the shipped one is the process clock. */
  now(): number;
  mintEntitlementId(): string;
}

/**
 * Verifies one `Paddle-Signature` header against the exact bytes of the body.
 *
 * Every `h1` is compared, because during a secret rotation the provider signs with both the
 * outgoing and the incoming secret and either may be the one this deployment holds; the comparison
 * is timing-safe and covers every candidate without an early exit; a missing, malformed, expired
 * or simply wrong signature is `false`, and there is no other answer this function can give.
 */
export function verifyPaddleSignature(input: {
  header: string | null;
  body: Uint8Array;
  secret: string;
  nowSeconds: number;
}): boolean {
  const parsed = parsePaddleSignatureHeader(input.header);
  if (parsed === null) return false;
  if (!isPaddleSignatureFresh(parsed.timestamp, input.nowSeconds)) return false;
  const signed = Buffer.concat([
    Buffer.from(`${parsed.timestamp}:`, "utf8"),
    Buffer.from(input.body),
  ]);
  const expected = createHmac("sha256", input.secret).update(signed).digest();
  let matched = false;
  for (const signature of parsed.signatures) {
    const candidate = Buffer.from(signature, "hex");
    if (candidate.length !== expected.length) continue;
    if (timingSafeEqual(candidate, expected)) matched = true;
  }
  return matched;
}

/** Bounded raw read: the bytes the signature is verified over, and nothing is parsed from them. */
async function readRawBody(
  request: PaddleWebhookRequest,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false }> {
  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && /^\d+$/.test(contentLength)) {
    if (
      !Number.isSafeInteger(Number(contentLength)) ||
      Number(contentLength) > PADDLE_WEBHOOK_MAX_BYTES
    )
      return { ok: false };
  }
  if (!request.body) return { ok: true, bytes: new Uint8Array() };
  const chunks: Uint8Array[] = [];
  const reader = request.body.getReader();
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > PADDLE_WEBHOOK_MAX_BYTES) {
      await reader.cancel().catch(() => undefined);
      return { ok: false };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}

/**
 * The payload-level verdict of one completed transaction: everything that can be decided from the
 * notification and this deployment's configuration, before any attempt is read. Every refusal is
 * `amount_mismatch`, the code that says "this payment is not the product this deployment sells" —
 * and none of them can grant anything, whichever attempt the custom data names.
 *
 * The canonical proof of the amount is the configured price identifier, which is this catalogue's
 * own name for the €8.90 report; when the payload also exposes the unit price of the bought item,
 * it must be exactly 890 minor units of the catalogue's currency. When the payload exposes totals
 * computed by the provider, only their currency is read: the amount depends on the tax treatment
 * configured at the provider, which is the merchant of record, and recomputing it here would mean
 * inventing a tax formula this code must not have.
 */
function payloadVerdict(
  transaction: PaddleTransaction,
  config: PaddleCheckoutConfig,
): { status: "grantable" } | { status: "rejected"; code: PaddleWebhookResultCode } {
  const mismatch = { status: "rejected", code: "amount_mismatch" } as const;
  if (!PADDLE_CAPTURED_TRANSACTION_STATUSES.some((status) => status === transaction.status))
    return mismatch;
  if (transaction.currency_code !== PRODUCT_CURRENCY) return mismatch;
  // A subscription, a billing period or a recurring price is a different product, whatever the
  // rest of the payload says.
  if (transaction.subscription_id != null || transaction.billing_period != null) return mismatch;
  if (transaction.items.length !== 1) return mismatch;
  const item = transaction.items[0];
  if (!item || item.quantity !== 1) return mismatch;
  if (item.price_id !== config.priceId && item.price?.id !== config.priceId) return mismatch;
  if (item.price?.billing_cycle != null) return mismatch;
  const unitPrice = item.price?.unit_price;
  if (
    unitPrice != null &&
    (unitPrice.amount !== PRODUCT_PRICE_MINOR_UNITS || unitPrice.currency_code !== PRODUCT_CURRENCY)
  )
    return mismatch;
  const total = transaction.details?.totals;
  if (total != null && total.currency_code !== PRODUCT_CURRENCY) return mismatch;
  return { status: "grantable" };
}

function json(body: unknown, status: number, correlation: string): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Correlation-Id": correlation,
    },
  });
}

/** A disabled deployment is indistinguishable from one without the endpoint, as elsewhere. */
function disabledResponse(correlation: string): Response {
  return new Response(null, {
    status: 404,
    headers: { "Cache-Control": "no-store", "X-Correlation-Id": correlation },
  });
}

export function createPaddleWebhookHandlers(
  gate: CheckoutGate,
  options: Partial<PaddleWebhookHandlerOptions> = {},
) {
  const sink = options.sink ?? (() => undefined);
  const now = options.now ?? (() => Date.now());
  const mintEntitlementId = options.mintEntitlementId ?? (() => randomUUID());
  const log = (
    outcome: CheckoutWebhookOutcome,
    code: CheckoutLogCode,
    environment: PaddleEnvironment | "none",
    correlation: string,
    started: number,
  ) =>
    logCheckoutWebhook(sink, {
      outcome,
      code,
      environment,
      correlationId: correlation,
      durationMs: now() - started,
    });

  return {
    /**
     * Every answer is minimal and sanitized, and none of them depends on whether a session exists:
     * the endpoint requires none, and nothing here reads a cookie, an origin or a referrer.
     */
    async receive(request: PaddleWebhookRequest): Promise<Response> {
      const started = now();
      const correlation = correlationIdFor(request.headers);
      let config: PaddleCheckoutConfig | null;
      try {
        config = gate.configuration();
      } catch {
        config = null;
      }
      if (config === null) {
        log("disabled", "none", "none", correlation, started);
        return disabledResponse(correlation);
      }
      const environment = config.environment;
      const body = await readRawBody(request);
      if (!body.ok) {
        log("payload_too_large", "none", environment, correlation, started);
        return json({ error: "payload_too_large" satisfies WebhookErrorCode }, 413, correlation);
      }
      const verified = verifyPaddleSignature({
        header: request.headers.get(PADDLE_WEBHOOK_SIGNATURE_HEADER),
        body: body.bytes,
        secret: config.webhookSecret,
        nowSeconds: Math.floor(now() / 1000),
      });
      if (!verified) {
        log("invalid_signature", "none", environment, correlation, started);
        return json({ error: "invalid_signature" satisfies WebhookErrorCode }, 401, correlation);
      }
      let envelope: unknown;
      try {
        envelope = JSON.parse(new TextDecoder().decode(body.bytes));
      } catch {
        log("invalid_payload", "none", environment, correlation, started);
        return json({ error: "invalid_payload" satisfies WebhookErrorCode }, 400, correlation);
      }
      const parsed = paddleWebhookEnvelopeSchema.safeParse(envelope);
      if (!parsed.success) {
        log("invalid_payload", "none", environment, correlation, started);
        return json({ error: "invalid_payload" satisfies WebhookErrorCode }, 400, correlation);
      }
      // The database is reached only after a signature this deployment could verify: an unsigned
      // request never initializes a pool, and never reaches a query.
      const store = await gate.loadStore().catch(() => null);
      if (store === null) {
        // A deployment whose database is unreachable must not tell the provider that a payment was
        // handled: a 5xx is what makes the notification come back.
        log("unavailable", "none", environment, correlation, started);
        return json({ error: "unavailable" satisfies WebhookErrorCode }, 503, correlation);
      }
      const event = {
        provider: config.provider,
        eventId: parsed.data.event_id,
        eventType: parsed.data.event_type,
        occurredAt: parsed.data.occurred_at,
        payloadSha256: createHash("sha256").update(body.bytes).digest("hex"),
      };
      /** Records a notification this build deliberately does not act on, and answers for it. */
      const settle = async (code: PaddleWebhookResultCode): Promise<Response> => {
        try {
          const recorded = await store.recordCheckoutNotification(event, code);
          const outcome: CheckoutWebhookOutcome =
            recorded.status === "duplicate" ? "duplicate" : "ignored";
          log(outcome, code, environment, correlation, started);
          return json({ outcome }, 200, correlation);
        } catch {
          log("unavailable", "none", environment, correlation, started);
          return json({ error: "unavailable" satisfies WebhookErrorCode }, 503, correlation);
        }
      };
      // A type this build does not store at all: it is not recognisable as one of the notification
      // kinds this deployment understands, so nothing is written and nothing changes anywhere.
      if (!PADDLE_KNOWN_EVENT_TYPES.includes(event.eventType)) {
        log("ignored", "none", environment, correlation, started);
        return json({ outcome: "ignored" }, 200, correlation);
      }
      // A lifecycle event this build deliberately does not act on: recorded, never granting.
      if (event.eventType !== PADDLE_HANDLED_EVENT_TYPE) return settle("ignored_type");
      const rawId =
        typeof parsed.data.data === "object" && parsed.data.data !== null
          ? (parsed.data.data as { id?: unknown }).id
          : undefined;
      const transactionId = paddleTransactionIdSchema.safeParse(rawId);
      // A notification that names no transaction this deployment could hold is recorded as the
      // orphan it is; it is never matched by position, by amount or by guess.
      if (!transactionId.success) return settle("unknown_transaction");
      const transaction = paddleTransactionResponseSchema.safeParse(parsed.data.data);
      if (!transaction.success) return settle("amount_mismatch");
      // The custom data is how the notification finds its attempt; it describes nothing. The
      // account, the scan and the product are read from the stored intent by the repository.
      const customData = paddleCheckoutCustomDataSchema.safeParse(transaction.data.custom_data);
      if (!customData.success) return settle("intent_conflict");
      const entitlementId = mintEntitlementId();
      const expiresAt = new Date(
        now() + REPORT_UNLOCKED_AVAILABILITY_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString();
      try {
        const result = await store.completeCheckoutFromWebhook({
          event,
          transactionId: transactionId.data,
          intentId: customData.data[PADDLE_CUSTOM_DATA_INTENT_KEY],
          productCode: ENTITLEMENT_PRODUCT_CODE,
          verdict: payloadVerdict(transaction.data, config),
          entitlementId,
          expiresAt,
        });
        if (result.status === "granted" || result.status === "already_granted") {
          log(result.status, result.status, environment, correlation, started);
          return json({ outcome: result.status }, 200, correlation);
        }
        if (result.status === "deferred") {
          // Nothing was written: the attempt may still be storing its transaction, so the provider
          // must send this notification again. Answering 200 here would lose the payment.
          log("deferred", result.code, environment, correlation, started);
          return json({ error: "deferred" satisfies WebhookErrorCode }, 503, correlation);
        }
        log(result.status, result.code, environment, correlation, started);
        return json({ outcome: result.status }, 200, correlation);
      } catch {
        log("unavailable", "none", environment, correlation, started);
        return json({ error: "unavailable" satisfies WebhookErrorCode }, 503, correlation);
      }
    },
  };
}
