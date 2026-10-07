import type {
  CheckoutIntentErrorCode,
  PaddleEnvironment,
  PaddleWebhookResultCode,
} from "@site-compliance/shared";
import { sanitizeLogText } from "../auth/log";

/**
 * The logging of the checkout layer: one line per attempt and one per notification, and every
 * field is a value this layer produced itself — a closed event name, a closed outcome, a code from
 * a closed union, an environment, a duration in seconds and a correlation identifier.
 *
 * There is therefore no field in which a credential, a webhook secret, a signature, a body, an
 * address, a customer identifier, a transaction identifier, an account, a scan or a custom data
 * value could arrive. That is a property of the shape, not of a filter: the redactor is applied
 * once more on the way out, and it is the authentication layer's one and only redactor, so a
 * weaker second implementation cannot appear here.
 *
 * Durations are written in seconds with three decimals and clamped, and fields are separated by
 * colons rather than equals signs, for the same reason the authentication layer does it: a run of
 * four to ten digits is indistinguishable from a one-time code, and a `name=value` pair with a
 * long value is indistinguishable from a cookie, so both would be redacted away.
 */

export type CheckoutLogLevel = "info" | "warn" | "error";

export interface CheckoutLogRecord {
  readonly level: CheckoutLogLevel;
  readonly message: string;
}

export type CheckoutLogSink = (record: CheckoutLogRecord) => void;

/** Closed event names. Nothing else is ever emitted by this layer. */
export const CHECKOUT_INTENT_EVENT = "checkout.intent";
export const CHECKOUT_WEBHOOK_EVENT = "checkout.webhook";

/** What a checkout request concluded, as the layer that answered it saw it. */
export const CHECKOUT_INTENT_OUTCOMES = [
  "ready",
  "reused",
  "already_unlocked",
  "in_progress",
  "not_sellable",
  "not_found",
  "not_configured",
  "unauthenticated",
  "invalid_request",
  "unavailable",
  "rejected",
  "ambiguous",
] as const;
export type CheckoutIntentOutcome = (typeof CHECKOUT_INTENT_OUTCOMES)[number];

/** What a notification concluded, including the two refusals that happen before any storage. */
export const CHECKOUT_WEBHOOK_OUTCOMES = [
  "granted",
  "already_granted",
  "duplicate",
  "ignored",
  "deferred",
  "disabled",
  "invalid_signature",
  "invalid_payload",
  "payload_too_large",
  "unavailable",
] as const;
export type CheckoutWebhookOutcome = (typeof CHECKOUT_WEBHOOK_OUTCOMES)[number];

/** The stored outcome of an event, or `none` when the line is not about a stored outcome. */
export type CheckoutLogCode = PaddleWebhookResultCode | CheckoutIntentErrorCode | "none";

function seconds(durationMs: number): string {
  return (Math.min(Math.max(Math.round(durationMs), 0), 999_999) / 1000).toFixed(3);
}

export interface CheckoutLogFields {
  readonly outcome: CheckoutIntentOutcome | CheckoutWebhookOutcome;
  readonly code: CheckoutLogCode;
  readonly environment: PaddleEnvironment | "none";
  readonly correlationId: string;
  readonly durationMs: number;
}

/** Failure lines are warnings, refusals of a notification are warnings, everything else is info. */
function levelFor(outcome: string): CheckoutLogLevel {
  if (outcome === "granted" || outcome === "ready" || outcome === "reused") return "info";
  if (outcome === "already_unlocked" || outcome === "duplicate" || outcome === "ignored")
    return "info";
  return "warn";
}

function line(event: string, fields: CheckoutLogFields): CheckoutLogRecord {
  return {
    level: levelFor(fields.outcome),
    message:
      `${event} outcome:${fields.outcome} code:${fields.code} env:${fields.environment} ` +
      `duration:${seconds(fields.durationMs)}s correlation:${fields.correlationId}`,
  };
}

export function logCheckoutIntent(sink: CheckoutLogSink, fields: CheckoutLogFields): void {
  sink(line(CHECKOUT_INTENT_EVENT, fields));
}

export function logCheckoutWebhook(sink: CheckoutLogSink, fields: CheckoutLogFields): void {
  sink(line(CHECKOUT_WEBHOOK_EVENT, fields));
}

/** The sink used when the composition is not given one: one redacted structured line per record. */
export function consoleCheckoutLogSink(record: CheckoutLogRecord): void {
  const output = JSON.stringify({
    process: "web-checkout",
    level: record.level,
    message: sanitizeLogText(record.message),
  });
  if (record.level === "info") console.info(output);
  else console.error(output);
}
