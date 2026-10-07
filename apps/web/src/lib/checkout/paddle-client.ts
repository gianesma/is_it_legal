import {
  CHECKOUT_SCHEMA_VERSION,
  PADDLE_API_VERSION,
  PADDLE_API_VERSION_HEADER,
  PADDLE_CUSTOM_DATA_INTENT_KEY,
  PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY,
  PRODUCT_CURRENCY,
  paddleCheckoutCustomDataSchema,
  paddleCreateTransactionRequestSchema,
  paddleTransactionEnvelopeSchema,
} from "@site-compliance/shared";
import type { PaddleCheckoutConfig, PaddleTransaction } from "@site-compliance/shared";

/**
 * The server-side Paddle adapter, and the only code in this repository that holds a Paddle
 * credential or opens a socket toward the provider.
 *
 * It speaks the official protocol with Node primitives rather than through
 * `@paddle/paddle-node-sdk` (3.10.0 at the time of writing), for two reasons the tests depend on:
 * that SDK's client cannot take an injected transport — it builds its own and calls the global
 * `fetch` — and its webhook verifier compares the HMAC with a plain `===` while keeping only the
 * last `h1` value. This increment needs an injectable transport (every test here runs with zero
 * network) and a timing-safe, rotation-safe verification, so the protocol is implemented here
 * against Paddle's published documentation. The decision is recorded in `docs/architecture.md`.
 *
 * What it will not do, by construction: follow a redirect, retry, read an unbounded body, build a
 * URL from anything but the validated environment, or put a credential, a response body or a
 * provider message into an error, a return value or a log line. Nothing here runs at import time,
 * so an import, a build or a deployment with the provider disabled performs no network call at all.
 */

/** The one path this adapter calls; the host comes from the validated configuration. */
const TRANSACTIONS_PATH = "/transactions";

/**
 * Hard cap on the bytes read from one provider answer. A transaction entity is a few kilobytes; a
 * body that grows past this is not the answer to this request, and reading it further would only
 * give an attacker who can answer for the provider a way to spend this process's memory.
 */
export const PADDLE_MAX_RESPONSE_BYTES = 32 * 1024;

/**
 * Short by design. A checkout request holds a customer waiting, and the attempt window that
 * surrounds this call must outlive it by a wide margin: a timeout is answered as an ambiguous
 * attempt, never by trying again.
 */
export const PADDLE_REQUEST_TIMEOUT_MS = 5000;

/** One request, as the transport receives it. The credential travels in `headers` and nowhere else. */
export interface PaddleTransportRequest {
  readonly url: string;
  readonly method: "POST";
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly timeoutMs: number;
}

/** One answer, already read and already bounded by the transport that produced it. */
export interface PaddleTransportResponse {
  readonly status: number;
  readonly text: string;
  /** True when the transport stopped at its cap: the body is incomplete and unusable. */
  readonly truncated: boolean;
}

/**
 * The one seam between this adapter and the network. Tests inject a fake, which is what makes the
 * whole suite run offline; the shipped implementation is the only other thing ever passed here.
 */
export type PaddleTransport = (request: PaddleTransportRequest) => Promise<PaddleTransportResponse>;

/**
 * The closed outcome of one attempt to create a transaction. There are three, and the difference
 * between the last two is the whole point:
 *
 * - `created`: the provider answered with a transaction this build validated completely.
 * - `rejected`: the provider refused the request (a 4xx). Nothing was created, so a later attempt
 *   is safe and the stored attempt stays reusable.
 * - `ambiguous`: the outcome is unknown — a timeout, a refused or redirected connection, a 5xx, a
 *   body that is missing, oversized or not the entity this build reads. A transaction may exist.
 *   Nothing is retried, nothing is granted, and the attempt waits for an operator.
 */
export type PaddleCreateOutcome =
  | { readonly status: "created"; readonly transactionId: string }
  | { readonly status: "rejected" }
  | { readonly status: "ambiguous" };

export interface PaddleCheckoutClient {
  /** Creates one immediately chargeable, one-time transaction for the configured report price. */
  createTransaction(intentId: string): Promise<PaddleCreateOutcome>;
}

/** The shipped transport: one `fetch`, no redirect, one abort deadline, one bounded read. */
async function fetchTransport(request: PaddleTransportRequest): Promise<PaddleTransportResponse> {
  const response = await fetch(request.url, {
    method: request.method,
    headers: { ...request.headers },
    body: request.body,
    // A redirect is refused rather than followed: following one would carry the credential to a
    // host this code never chose.
    redirect: "error",
    signal: AbortSignal.timeout(request.timeoutMs),
  });
  const body = response.body;
  if (!body) return { status: response.status, text: "", truncated: false };
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > PADDLE_MAX_RESPONSE_BYTES) {
      await reader.cancel().catch(() => undefined);
      return { status: response.status, text, truncated: true };
    }
    text += decoder.decode(value, { stream: true });
  }
  return { status: response.status, text: text + decoder.decode(), truncated: false };
}

/**
 * Reads the created transaction out of an answer, and returns its identifier only when every
 * check this build can make agrees. Anything else is `null`, which the caller treats as ambiguous:
 * a transaction may exist at the provider, so guessing is exactly what must not happen.
 *
 * The checks are the ones that can be made without trusting the caller: the identifier has the
 * documented shape, the transaction is the one this build can hand to a browser (`ready`), it is
 * denominated in the catalogue's only currency, it is not recurring and carries no billing period,
 * it holds exactly one item — the configured price, quantity one — and the custom data it echoes
 * is this attempt's own, so a response that belongs to another request cannot be adopted.
 */
function readCreatedTransactionId(
  response: PaddleTransportResponse,
  config: PaddleCheckoutConfig,
  intentId: string,
): string | null {
  if (response.truncated || response.text.length > PADDLE_MAX_RESPONSE_BYTES) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(response.text);
  } catch {
    return null;
  }
  const envelope = paddleTransactionEnvelopeSchema.safeParse(parsed);
  if (!envelope.success) return null;
  return matchedTransactionId(envelope.data.data, config, intentId);
}

/** The validation both the create answer and a notification go through, on the same entity. */
function matchedTransactionId(
  transaction: PaddleTransaction,
  config: PaddleCheckoutConfig,
  intentId: string,
): string | null {
  if (transaction.status !== "ready") return null;
  if (transaction.currency_code !== PRODUCT_CURRENCY) return null;
  if (transaction.subscription_id != null || transaction.billing_period != null) return null;
  if (transaction.items.length !== 1) return null;
  const item = transaction.items[0];
  if (!item || item.quantity !== 1) return null;
  if (item.price_id !== config.priceId && item.price?.id !== config.priceId) return null;
  if (item.price?.billing_cycle != null) return null;
  const customData = paddleCheckoutCustomDataSchema.safeParse(transaction.custom_data);
  if (!customData.success || customData.data[PADDLE_CUSTOM_DATA_INTENT_KEY] !== intentId)
    return null;
  return transaction.id;
}

/**
 * Builds the adapter for one validated configuration. The client is created lazily, by the code
 * that is about to serve a checkout request, and it is never created at all when the provider is
 * disabled or during a build.
 */
export function createPaddleCheckoutClient(
  config: PaddleCheckoutConfig,
  transport: PaddleTransport = fetchTransport,
): PaddleCheckoutClient {
  const url = `${config.baseUrl}${TRANSACTIONS_PATH}`;
  return {
    async createTransaction(intentId: string): Promise<PaddleCreateOutcome> {
      const body = paddleCreateTransactionRequestSchema.parse({
        items: [{ price_id: config.priceId, quantity: 1 }],
        // The only information the provider ever receives about this purchase: the contract
        // version and the opaque attempt identifier. No account, no scan, no address, no report.
        custom_data: {
          [PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY]: CHECKOUT_SCHEMA_VERSION,
          [PADDLE_CUSTOM_DATA_INTENT_KEY]: intentId,
        },
        collection_mode: "automatic",
      });
      let response: PaddleTransportResponse;
      try {
        response = await transport({
          url,
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${config.apiKey}`,
            [PADDLE_API_VERSION_HEADER]: PADDLE_API_VERSION,
          },
          body: JSON.stringify(body),
          timeoutMs: PADDLE_REQUEST_TIMEOUT_MS,
        });
      } catch {
        // A timeout, a refused connection, a DNS failure or a refused redirect. The request may
        // have been executed before the failure, so the outcome is unknown — never a rejection,
        // and never something to try again by itself.
        return { status: "ambiguous" };
      }
      if (response.status >= 400 && response.status < 500) return { status: "rejected" };
      if (response.status < 200 || response.status >= 300) return { status: "ambiguous" };
      const transactionId = readCreatedTransactionId(response, config, intentId);
      return transactionId === null
        ? { status: "ambiguous" }
        : { status: "created", transactionId };
    },
  };
}
