import { z } from "zod";
import { accountIdSchema } from "./account.js";
import { entitlementProductCodeSchema } from "./entitlement.js";
import { opaqueJobIdSchema } from "./scan-lifecycle.js";

/**
 * Checkout capability: the one server-side answer to "can this deployment take a payment today?".
 *
 * It exists so that the interface never decides that question for itself. The value is resolved
 * from configuration on the server and handed to the client as a plain value, so the disabled
 * state of the payment button is a property of the deployment, not of a component. `NODE_ENV` is
 * deliberately not an input: a preview and a production deployment with the same configuration
 * answer the same way, and a build that cannot start a checkout says so wherever it runs.
 */

export const CHECKOUT_SCHEMA_VERSION = "1.0.0" as const;

/**
 * The payment providers this build knows about. The list is closed and holds exactly two members:
 * `none` is the honest name of "this deployment cannot start a checkout", and `paddle` is the one
 * provider whose server-side checkout this build can start. A provider is added here only together
 * with the code that can actually start its checkout — never before, so no value here can promise
 * more than the build can do.
 */
export const checkoutProviderSchema = z.enum(["none", "paddle"]);

export type CheckoutProvider = z.infer<typeof checkoutProviderSchema>;

/**
 * Which of the known providers this build can actually start a checkout with. `none` is not a
 * provider, it is the absence of one, so it can never be capable. Adding a real provider means
 * adding its entry here and the code that starts it, in the same change.
 */
const CHECKOUT_PROVIDER_REGISTRY: Readonly<Record<CheckoutProvider, boolean>> = Object.freeze({
  none: false,
  paddle: true,
});

/**
 * Closed contract. `status` is the only field the interface branches on; `provider` names what
 * would take the payment if there were one, it is never rendered and never reaches a log, a URL
 * or an error message.
 */
export const checkoutCapabilitySchema = z.strictObject({
  schemaVersion: z.literal(CHECKOUT_SCHEMA_VERSION),
  provider: checkoutProviderSchema,
  status: z.enum(["available", "unavailable"]),
});

export type CheckoutCapability = z.infer<typeof checkoutCapabilitySchema>;

/**
 * The one mapping from configuration to capability, and it is total: an unreadable or unknown
 * value is not a reason to fail a page render, and it fails closed to the same answer as a
 * deployment that declared no provider at all. A provider this build knows but cannot start is
 * unavailable as well — the operator's declaration never turns into a promise the code cannot
 * keep.
 *
 * `configured` is the second half of the same honesty, and it defaults to the optimistic answer
 * only because the caller that does not know is the one that read nothing at all: a deployment
 * that declares `paddle` while its credential, its price or its secret is missing or incoherent
 * is `unavailable`, not `available`. A declared provider whose configuration was never validated
 * must never light up a payment button.
 */
export function resolveCheckoutCapability(
  provider: unknown,
  options: { configured?: boolean } = {},
): CheckoutCapability {
  const parsed = checkoutProviderSchema.safeParse(provider);
  const known: CheckoutProvider = parsed.success ? parsed.data : "none";
  const usable = CHECKOUT_PROVIDER_REGISTRY[known] && options.configured !== false;
  return checkoutCapabilitySchema.parse({
    schemaVersion: CHECKOUT_SCHEMA_VERSION,
    provider: known,
    status: usable ? "available" : "unavailable",
  });
}

/**
 * The capability a deployment with no payment provider has. It is the same object the resolver
 * returns for `none`, so a surface that cannot read its configuration still declares the truth.
 */
export const NO_CHECKOUT_CAPABILITY: CheckoutCapability = checkoutCapabilitySchema.parse({
  schemaVersion: CHECKOUT_SCHEMA_VERSION,
  provider: "none",
  status: "unavailable",
});

/* ------------------------------------------------------------ Checkout intent */

/**
 * One checkout attempt, provider-neutral and fully server-side. It exists so that the browser
 * never has to be believed: a purchase is a row this process wrote before it called anybody, and
 * an entitlement can only ever be granted to the intent that row names.
 *
 * The six states are the complete machine. `pending` is the state a row is created in, `creating`
 * is committed before the provider is called, `ready` means the provider answered with a
 * transaction and its identifier is stored, `completed` means the verified notification granted
 * the entitlement, `failed` is terminal and carries a sanitized reason, and `expired` is a
 * closed attempt window that a later request may reuse.
 */
export const CHECKOUT_INTENT_STATUSES = [
  "pending",
  "creating",
  "ready",
  "completed",
  "failed",
  "expired",
] as const;
export const checkoutIntentStatusSchema = z.enum(CHECKOUT_INTENT_STATUSES);
export type CheckoutIntentStatus = z.infer<typeof checkoutIntentStatusSchema>;

/**
 * How long one attempt may stay in flight. It is the concurrent-creation lock's lifetime: while a
 * `creating` row is younger than this, a second request is answered as "already being processed",
 * and an attempt that outlives it is ambiguous rather than retried. It is short on purpose — the
 * provider call it surrounds has a short timeout of its own.
 */
export const CHECKOUT_INTENT_ATTEMPT_SECONDS = 120;

/**
 * Bounded on purpose: the window doubles as the concurrent-creation lock, and an unbounded lock is
 * not a lock. The upper bound is an hour, so a mistyped constant cannot silence an account's
 * checkout for a day.
 */
export const checkoutAttemptSecondsSchema = z.number().int().min(1).max(3600);

/**
 * The two ways an attempt can fail, as a closed set of constants this layer chose:
 *
 * - `provider_rejected`: the provider refused the request itself (a credential, payload or
 *   permission error). No transaction was created, so a later attempt by the same account is
 *   safe and the row may be reused.
 * - `ambiguous_creation`: the answer never arrived, arrived broken or arrived as a provider
 *   failure. A transaction may or may not exist. Nothing is retried automatically, nothing is
 *   granted, and the row stays in this state until an operator reconciles it against the
 *   provider's dashboard: that procedure is documented in `docs/runbook.md`.
 */
export const CHECKOUT_INTENT_ERROR_CODES = ["provider_rejected", "ambiguous_creation"] as const;
export const checkoutIntentErrorCodeSchema = z.enum(CHECKOUT_INTENT_ERROR_CODES);
export type CheckoutIntentErrorCode = z.infer<typeof checkoutIntentErrorCodeSchema>;

/**
 * The providers a purchase attempt can actually be stored for. It is narrower than the provider
 * list on purpose: `none` is the absence of a provider and can never own an attempt, so a row of
 * this kind always names something this build can complete. A provider joins this enum together
 * with its `CHECKOUT_PROVIDER_REGISTRY` entry, never before.
 */
export const checkoutIntentProviderSchema = z.enum(["paddle"]);
export type CheckoutIntentProvider = z.infer<typeof checkoutIntentProviderSchema>;

/**
 * The attempt's own identifier: opaque, server-minted and the only thing that travels to the
 * provider, as custom data on a transaction. It carries no account, scan, report or address.
 */
export const checkoutIntentIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,120}$/);

/** Every instant this contract stores is an unambiguous ISO one; nothing is parsed as a local time. */
export const checkoutInstantSchema = z.iso.datetime();

/**
 * The stored intent. `providerTransactionId` is the provider's own identifier and the only thing
 * a notification is matched by; it is unique per provider, so two intents can never claim the same
 * transaction and a transaction can never unlock two reports.
 */
export const checkoutIntentSchema = z.strictObject({
  id: checkoutIntentIdSchema,
  accountId: accountIdSchema,
  scanId: opaqueJobIdSchema,
  productCode: entitlementProductCodeSchema,
  provider: checkoutIntentProviderSchema,
  status: checkoutIntentStatusSchema,
  providerTransactionId: z.string().min(1).max(255).nullable(),
  errorCode: checkoutIntentErrorCodeSchema.nullable(),
  createdAt: checkoutInstantSchema,
  updatedAt: checkoutInstantSchema,
  expiresAt: checkoutInstantSchema,
});
export type CheckoutIntent = z.infer<typeof checkoutIntentSchema>;

/**
 * The one legal reading of the intent for a verified notification, and it is deliberately narrow:
 * the states that can carry a stored provider transaction are exactly `ready` and `completed`
 * (the migration makes that a stored invariant), so those are the states a grant may come from.
 * `completed` grants nothing new — the entitlement is already there and the replay returns it —
 * while `pending`, `creating`, `failed` and `expired` all mean no provider answer was ever
 * stored, which an ambiguous attempt must never turn into access. A payment that lands during
 * such an attempt is reconciled by an operator, not by guessing a transaction identifier.
 */
export function isCheckoutIntentGrantable(intent: CheckoutIntent): boolean {
  return intent.status === "ready" || intent.status === "completed";
}
