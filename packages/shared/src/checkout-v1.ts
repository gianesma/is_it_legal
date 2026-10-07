import { z } from "zod";
import {
  isPaddleClientTokenForEnvironment,
  paddleClientTokenSchema,
  paddleEnvironmentSchema,
  paddleTransactionIdSchema,
} from "./paddle.js";

/**
 * The wire contract of `POST /api/v1/scans/{scanId}/checkout`, version 1.
 *
 * The request carries nothing and the answers carry no more than the browser needs to open a
 * checkout for the transaction this process created: which environment answered, that a transaction
 * exists, its identifier, and the publishable token Paddle.js is initialized with. No price, no
 * amount, no currency, no custom data, no provider response and no secret is ever part of it — a
 * client that wanted to change a price would have to change the server's configuration, because
 * there is no field it could send that any layer above reads.
 *
 * The client token is the one Paddle value a browser may hold, and it is handed over here — on the
 * answer to an authenticated request that already owns the scan, on the `ready` branch alone — and
 * nowhere else: not in a page prop, not in a bundle, not on any answer a visitor could obtain
 * without owning the scan. The `already_unlocked` branch carries none, because no payment is about
 * to be opened.
 */

export const CHECKOUT_API_VERSION = "1" as const;

/**
 * Which environment a checkout belongs to. It is the same closed pair the adapter uses, named for
 * what a browser needs to know rather than for who operates it: a page is told which environment it
 * is being asked to open a checkout in, and that is the only thing it can do with the answer.
 */
export type CheckoutEnvironment = z.infer<typeof paddleEnvironmentSchema>;

/**
 * The closed request body: the empty object. Every checkout input is server-side — the scan comes
 * from the path, the account from the session, the product from this code and the price from the
 * configuration — so any key at all is a request this build refuses instead of ignoring.
 */
export const checkoutRequestV1Schema = z.strictObject({});

/**
 * A transaction was created (or reused) and the browser may open its checkout.
 *
 * The token is checked against the environment in the same answer, here, at the boundary: a page
 * that receives a token of the other environment — the one direction that matters being a live
 * token inside a deployment that believes it is in sandbox — refuses the whole answer instead of
 * initializing the library with it. The pairing is a property of the wire contract, so it holds
 * for every reader of this schema and not only for the one that thought of it.
 */
export const checkoutReadyV1Schema = z
  .strictObject({
    apiVersion: z.literal(CHECKOUT_API_VERSION),
    status: z.literal("ready"),
    transactionId: paddleTransactionIdSchema,
    environment: paddleEnvironmentSchema,
    clientToken: paddleClientTokenSchema,
  })
  .refine((answer) => isPaddleClientTokenForEnvironment(answer.clientToken, answer.environment), {
    message: "The publishable token does not belong to the environment of this checkout.",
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
