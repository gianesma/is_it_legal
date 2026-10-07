import { z } from "zod";
import { paddleEnvironmentSchema, paddleTransactionIdSchema } from "./paddle.js";

/**
 * The wire contract of `POST /api/v1/scans/{scanId}/checkout`, version 1.
 *
 * The request carries nothing and the answers carry no more than the browser needs to continue a
 * payment in the next increment: which environment answered, that a transaction exists, and its
 * identifier. No price, no amount, no currency, no custom data, no provider response and no
 * credential is ever part of it — a client that wanted to change a price would have to change the
 * server's configuration, because there is no field it could send that any layer above reads.
 */

export const CHECKOUT_API_VERSION = "1" as const;

/**
 * The closed request body: the empty object. Every checkout input is server-side — the scan comes
 * from the path, the account from the session, the product from this code and the price from the
 * configuration — so any key at all is a request this build refuses instead of ignoring.
 */
export const checkoutRequestV1Schema = z.strictObject({});

/** A transaction was created (or reused) and the browser may continue with its identifier. */
export const checkoutReadyV1Schema = z.strictObject({
  apiVersion: z.literal(CHECKOUT_API_VERSION),
  status: z.literal("ready"),
  transactionId: paddleTransactionIdSchema,
  environment: paddleEnvironmentSchema,
});

/**
 * The report was already unlocked when the request arrived, so no transaction was created, no
 * provider was called, and the browser is told exactly that instead of being sold the same report
 * twice.
 */
export const checkoutAlreadyUnlockedV1Schema = z.strictObject({
  apiVersion: z.literal(CHECKOUT_API_VERSION),
  status: z.literal("already_unlocked"),
  environment: paddleEnvironmentSchema,
});

export const checkoutResponseV1Schema = z.discriminatedUnion("status", [
  checkoutReadyV1Schema,
  checkoutAlreadyUnlockedV1Schema,
]);

/**
 * The closed set of client-visible failures. Every one of them is a constant this code chose: a
 * provider message, a database error, a credential or an identifier of somebody else's scan never
 * reaches a response body, and `not_found` is the same answer for a scan that does not exist, one
 * that belongs to another account and one whose ownership cannot be proven.
 */
export const CHECKOUT_ERROR_CODES = [
  "invalid_request",
  "authentication_required",
  "not_found",
  "intent_in_progress",
  "checkout_not_configured",
  "checkout_unavailable",
] as const;
export const checkoutErrorCodeSchema = z.enum(CHECKOUT_ERROR_CODES);
export type CheckoutErrorCode = z.infer<typeof checkoutErrorCodeSchema>;

export const checkoutErrorV1Schema = z.strictObject({
  apiVersion: z.literal(CHECKOUT_API_VERSION),
  error: checkoutErrorCodeSchema,
});

/**
 * The one mapping from a sanitized code to its HTTP status. `intent_in_progress` is a conflict
 * because the same client may simply wait and retry with the same account; the two unavailability
 * codes are 503 because they are states of the deployment, not of the request.
 */
export const CHECKOUT_ERROR_STATUS: Readonly<Record<CheckoutErrorCode, number>> = Object.freeze({
  invalid_request: 400,
  authentication_required: 401,
  not_found: 404,
  intent_in_progress: 409,
  checkout_not_configured: 503,
  checkout_unavailable: 503,
});
