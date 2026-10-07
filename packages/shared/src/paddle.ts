import { z } from "zod";
import { CHECKOUT_SCHEMA_VERSION, checkoutInstantSchema } from "./checkout.js";

/**
 * The Paddle Billing contract, written down once and shared by everything that speaks it: the
 * server-side client, the checkout route, the webhook route and the operators' documentation.
 *
 * It is a protocol module: pure values, pure parsing, no I/O, no credential and no `node:crypto`,
 * because this package is also imported by client components and nothing here may ever put a
 * secret, a signature computation or a network call inside a browser bundle.
 *
 * The repository implements this protocol with Node primitives instead of the official
 * `@paddle/paddle-node-sdk` (3.10.0 at the time of writing). The decision is recorded in
 * `docs/architecture.md` and rests on two findings in that SDK: its client cannot take an
 * injected transport (the tests here must run with zero network and no global fetch stub), and
 * its webhook verifier compares the HMAC with a plain string equality and keeps only the last
 * `h1` value, so it is neither timing-safe nor rotation-safe — the two properties this increment
 * is required to have. Everything below follows Paddle's published documentation instead.
 */

/** The header carrying `ts` and one or more `h1` values; the SDK sends it exactly like this. */
export const PADDLE_WEBHOOK_SIGNATURE_HEADER = "Paddle-Signature";

/**
 * Version pin of the Paddle API. Version 1 is the current version, the header is optional and the
 * server falls back to the account default; sending it explicitly is what keeps the request
 * semantics of a deployment from drifting when Paddle introduces a later version.
 */
export const PADDLE_API_VERSION_HEADER = "Paddle-Version";
export const PADDLE_API_VERSION = "1";

/**
 * The documented tolerance between the signature timestamp and the current time. Paddle's own
 * SDKs use five seconds and the documentation asks a manual implementation to apply the same
 * check, so this is not a knob: a deployment with a clock that far off cannot verify signatures
 * and must fix its clock, not widen the window.
 */
export const PADDLE_SIGNATURE_TOLERANCE_SECONDS = 5;

/** Sandbox and live are separate Paddle environments with separate keys and separate hosts. */
export const paddleEnvironmentSchema = z.enum(["sandbox", "live"]);
export type PaddleEnvironment = z.infer<typeof paddleEnvironmentSchema>;

/**
 * The two hosts, and the only two. There is deliberately no configurable base URL: a deployment
 * cannot be pointed at an arbitrary host, so no configuration mistake and no compromised variable
 * can redirect a payment credential somewhere else.
 */
export const PADDLE_API_BASE_URLS: Readonly<Record<PaddleEnvironment, string>> = Object.freeze({
  sandbox: "https://sandbox-api.paddle.com",
  live: "https://api.paddle.com",
});

/**
 * Paddle API keys are environment-scoped by construction. The prefixes are Paddle's own and are
 * the reason a live key is refused by a sandbox deployment and the other way round, before any
 * socket exists: a key whose prefix does not match the declared environment is treated as an
 * invalid configuration, never as a key to try anyway.
 */
const PADDLE_API_KEY_PREFIXES: Readonly<Record<PaddleEnvironment, string>> = Object.freeze({
  sandbox: "pdl_sdbx_apikey_",
  live: "pdl_live_apikey_",
});

/** True only when the credential provably belongs to the environment it would be sent to. */
export function isPaddleApiKeyForEnvironment(key: string, environment: PaddleEnvironment): boolean {
  const prefix = PADDLE_API_KEY_PREFIXES[environment];
  if (!key.startsWith(prefix)) return false;
  return /^[\x21-\x7e]+$/.test(key);
}

/**
 * The browser half of the same credentials: the publishable token Paddle.js is initialized with.
 *
 * It is environment-scoped exactly like the API key — a sandbox token starts with `test_` and a
 * live one with `live_` — and it is publishable by the provider's own definition: it can only open
 * a checkout, preview a price and preview a transaction, and Paddle's documentation asks sellers to
 * put it in the page. It is validated all the same, for two reasons that have nothing to do with
 * secrecy: a token of the other environment opens a checkout that cannot be paid (a sandbox one on
 * a live host, or — the direction that matters — a live one opened by a deployment that believes it
 * is in sandbox), and a value that is not a client token at all (a pasted API key, a webhook
 * secret, a URL) must never reach a browser bundle in the field Paddle.js is initialized with.
 */
const PADDLE_CLIENT_TOKEN_PREFIXES: Readonly<Record<PaddleEnvironment, string>> = Object.freeze({
  sandbox: "test_",
  live: "live_",
});

/**
 * The body of a client-side token. Paddle documents it as 27 alphanumeric characters; the bound
 * here is deliberately wider than that single length, because the shape of a publishable value is
 * the provider's to lengthen and a deployment must not be refused over it. What is *not* widened is
 * the prefix rule above, which is the fact that binds a token to an environment.
 */
const PADDLE_CLIENT_TOKEN_BODY = /^[A-Za-z0-9]{8,64}$/;

/** True only when the token provably belongs to the environment it would open a checkout in. */
export function isPaddleClientTokenForEnvironment(
  token: string,
  environment: PaddleEnvironment,
): boolean {
  const prefix = PADDLE_CLIENT_TOKEN_PREFIXES[environment];
  if (!token.startsWith(prefix)) return false;
  return PADDLE_CLIENT_TOKEN_BODY.test(token.slice(prefix.length));
}

/**
 * The token as it travels to the browser, where the environment is a separate field of the same
 * answer. The two prefixes are the only ones Paddle issues, and a value that carries neither is
 * refused by the client before it could be handed to Paddle.js.
 */
export const paddleClientTokenSchema = z.string().regex(/^(?:test|live)_[A-Za-z0-9]{8,64}$/);

/**
 * Identifiers as Paddle documents them: a lowercase prefix, an underscore and 26 lowercase
 * alphanumeric characters. They are validated on the way in and on the way out, so a value that
 * does not have that shape never becomes a stored reference and never reaches a query.
 */
const paddleIdPattern = (prefix: string) => new RegExp(`^${prefix}_[a-z0-9]{26}$`);
export const paddlePriceIdSchema = z.string().regex(paddleIdPattern("pri"));
export const paddleTransactionIdSchema = z.string().regex(paddleIdPattern("txn"));
export const paddleEventIdSchema = z.string().regex(paddleIdPattern("evt"));

/**
 * Event types this build recognises. `transaction.completed` is the only one that can ever grant
 * an entitlement; the others are recorded as deliberately ignored, so an operator can see that a
 * lifecycle event arrived without any of them ever being able to unlock anything.
 */
export const PADDLE_HANDLED_EVENT_TYPE = "transaction.completed";
export const PADDLE_KNOWN_EVENT_TYPES: readonly string[] = Object.freeze([
  "transaction.created",
  "transaction.updated",
  "transaction.ready",
  "transaction.billed",
  "transaction.paid",
  PADDLE_HANDLED_EVENT_TYPE,
  "transaction.canceled",
  "transaction.past_due",
  "transaction.payment_failed",
  "transaction.revised",
]);

/** Event types are opaque provider tokens; only this shape is ever stored, never a payload. */
export const paddleEventTypeSchema = z.string().regex(/^[a-z][a-z0-9._]{0,63}$/);

/** The digest of the exact bytes the signature was verified over; the bytes themselves are not kept. */
export const paddlePayloadSha256Schema = z.string().regex(/^[0-9a-f]{64}$/);

/**
 * One notification as the inbox stores it: an identifier, its type, the provider's instant and the
 * digest of the verified body. This is the complete list — there is no field in which a body, a
 * customer, an address, a payment detail or a provider error could arrive.
 */
export const paddleStoredEventSchema = z.strictObject({
  provider: z.literal("paddle"),
  eventId: paddleEventIdSchema,
  eventType: paddleEventTypeSchema,
  occurredAt: checkoutInstantSchema,
  payloadSha256: paddlePayloadSha256Schema,
});
export type PaddleStoredEvent = z.infer<typeof paddleStoredEventSchema>;

/**
 * What processing one notification concluded, as a closed set of constants this layer chose. It is
 * the only trace of a webhook that survives — the body is hashed and never stored — so it says
 * what happened without ever carrying what the provider sent:
 *
 * - `granted` / `already_granted`: the entitlement was written, or was already there.
 * - `ignored_type`: a signed event whose type this build deliberately does not act on.
 * - `unknown_transaction`: no intent of this deployment ever stored that transaction identifier.
 * - `intent_conflict`: the custom data names a different intent, or the intent is not this
 *   provider's.
 * - `intent_not_grantable`: the intent exists but never stored a transaction (an ambiguous
 *   attempt): access is never granted from a guess.
 * - `product_mismatch`: the canonical product or the scan's owner no longer matches the intent.
 * - `amount_mismatch`: price, quantity, currency, recurrence or completion state disagreed.
 */
export const PADDLE_WEBHOOK_RESULT_CODES = [
  "granted",
  "already_granted",
  "ignored_type",
  "unknown_transaction",
  "intent_conflict",
  "intent_not_grantable",
  "product_mismatch",
  "amount_mismatch",
] as const;
export const paddleWebhookResultCodeSchema = z.enum(PADDLE_WEBHOOK_RESULT_CODES);
export type PaddleWebhookResultCode = z.infer<typeof paddleWebhookResultCodeSchema>;

/**
 * The only custom data this build ever puts on a Paddle transaction: the version of this contract
 * and the opaque internal checkout intent it belongs to. No account, scan, report, email or
 * analysed URL is ever sent to the provider, so the webhook can be matched back to the intent
 * without the provider ever holding anything about the customer.
 */
export const PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY = "schema_version";
export const PADDLE_CUSTOM_DATA_INTENT_KEY = "checkout_intent_id";
export const paddleCheckoutCustomDataSchema = z.object({
  [PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY]: z.literal(CHECKOUT_SCHEMA_VERSION),
  [PADDLE_CUSTOM_DATA_INTENT_KEY]: z.string().regex(/^[A-Za-z0-9_-]{1,120}$/),
});
export type PaddleCheckoutCustomData = z.infer<typeof paddleCheckoutCustomDataSchema>;

/** The body of `POST /transactions` for a one-time, immediately chargeable report purchase. */
export const paddleCreateTransactionRequestSchema = z.strictObject({
  items: z.tuple([
    z.strictObject({
      price_id: paddlePriceIdSchema,
      quantity: z.literal(1),
    }),
  ]),
  custom_data: paddleCheckoutCustomDataSchema,
  collection_mode: z.literal("automatic"),
});

/**
 * The transaction states in which the money has been captured. `transaction.completed` is the
 * event a finished one-time charge produces, and `completed` is the state it describes; `paid` is
 * the state it passes through immediately before, and a payload that says `paid` has already taken
 * the money. Nothing earlier — `draft`, `ready`, `billed`, `past_due` — is accepted, and a
 * canceled transaction can never grant anything.
 */
export const PADDLE_CAPTURED_TRANSACTION_STATUSES = ["paid", "completed"] as const;

/**
 * A minor-unit amount as the provider serializes it: a decimal string holding the amount in the
 * smallest unit of the currency, with no separator and no fraction. Integer numbers are accepted
 * too, because the provider's own payloads are not consistent about it across endpoints, and one
 * unambiguous amount must not fail a payment; a fractional value is refused, because a minor unit
 * is an integer by definition.
 */
const paddleMinorAmountSchema = z
  .union([z.string().regex(/^\d{1,12}$/), z.number().int().min(0).max(999_999_999_999)])
  .transform((value) => (typeof value === "string" ? Number(value) : value));

/**
 * The subset of the transaction entity this build reads — from the create answer and from a
 * notification alike, because both carry the same entity. Unknown fields are ignored on purpose:
 * the provider may add fields at any time and a payment must not fail because of an addition, and
 * nothing outside this schema is ever read, returned or persisted.
 */
export const paddleTransactionResponseSchema = z.object({
  id: paddleTransactionIdSchema,
  status: z.enum(["draft", "ready", "billed", "paid", "completed", "canceled", "past_due"]),
  currency_code: z.string(),
  custom_data: z.unknown().optional().nullable(),
  subscription_id: z.string().nullish(),
  billing_period: z.unknown().optional().nullable(),
  items: z.array(
    z.object({
      price_id: z.string().nullish(),
      quantity: z.number(),
      price: z
        .object({
          id: z.string(),
          billing_cycle: z.unknown().optional().nullable(),
          /**
           * Present on the prices the provider embeds in a transaction. It is the canonical amount
           * of the bought item and the only amount this build ever compares; tax arithmetic stays
           * with the provider, which is the merchant of record.
           */
          unit_price: z
            .object({ amount: paddleMinorAmountSchema, currency_code: z.string() })
            .nullish(),
        })
        .nullish(),
    }),
  ),
  /**
   * The totals the provider computed for this transaction. Only the currency is read: the amount
   * depends on the tax treatment the operator configured at the provider, and recomputing or
   * second-guessing it here would be inventing a tax formula this code must not have.
   */
  details: z
    .object({
      totals: z.object({ total: paddleMinorAmountSchema, currency_code: z.string() }).nullish(),
    })
    .nullish(),
});

/**
 * Every answer of the provider wraps its entity in a `data` envelope. Only the field this build
 * reads is described; the rest of the envelope is ignored like the rest of the entity.
 */
export const paddleTransactionEnvelopeSchema = z.object({
  data: paddleTransactionResponseSchema,
});

export type PaddleTransaction = z.infer<typeof paddleTransactionResponseSchema>;

/**
 * The webhook envelope every Paddle notification carries. `occurred_at` is the provider's instant
 * and is stored as such; it is never the reason a grant happens or does not.
 */
export const paddleWebhookEnvelopeSchema = z.object({
  event_id: paddleEventIdSchema,
  notification_id: z.string().nullish(),
  event_type: z.string(),
  occurred_at: checkoutInstantSchema,
  data: z.unknown(),
});

/** One parsed part of the `Paddle-Signature` header. */
export interface PaddleSignatureHeader {
  /** The provider's Unix timestamp, in seconds. */
  readonly timestamp: number;
  /** Every `h1` the header carried, in order: Paddle sends more than one during rotation. */
  readonly signatures: readonly string[];
}

const SIGNATURE_VALUE_PATTERN = /^[0-9a-f]{64}$/;

/**
 * Parses `ts=…;h1=…[;h1=…]`. A missing or malformed `ts`, or a header without a single
 * well-formed `h1`, is `null` — never a partially trusted value. Every `h1` is kept, because
 * during secret rotation Paddle signs with both the outgoing and the incoming secret and the one
 * this deployment holds may be either.
 */
export function parsePaddleSignatureHeader(header: string | null): PaddleSignatureHeader | null {
  if (header === null || header.length === 0 || header.length > 512) return null;
  let timestamp: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (name === "ts") {
      if (!/^\d{1,12}$/.test(value)) return null;
      timestamp = Number(value);
    } else if (name === "h1") {
      if (!SIGNATURE_VALUE_PATTERN.test(value)) return null;
      signatures.push(value);
    }
  }
  if (timestamp === null || signatures.length === 0) return null;
  return Object.freeze({ timestamp, signatures: Object.freeze(signatures) });
}

/**
 * The one freshness rule, and it is symmetric: the provider's timestamp may not be further than
 * the documented tolerance from this process's clock in either direction. Older than that is a
 * replay; newer than that is a sender whose clock cannot be trusted, which is a deployment problem
 * to fix rather than a window to widen. The signed payload is `ts:body` and the comparison over it
 * belongs to the caller, which is the only layer allowed to hold the secret and `node:crypto`.
 */
export function isPaddleSignatureFresh(timestamp: number, nowSeconds: number): boolean {
  return Math.abs(nowSeconds - timestamp) <= PADDLE_SIGNATURE_TOLERANCE_SECONDS;
}
