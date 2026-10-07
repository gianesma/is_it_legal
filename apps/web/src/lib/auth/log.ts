/**
 * Log redaction for the authentication layer. Nothing this layer writes may contain an email
 * address, a one-time code, a session token or a cookie: a log is kept, exported and shipped far
 * more casually than a database, so the guarantee has to hold at the only point where a line is
 * produced, not at every call site.
 *
 * The library's own logger interface is accepted (level, message, ...args), and every argument is
 * rendered as a redacted string: an Error contributes its name and a redacted message, never a
 * cause chain and never a stack, because a stack can carry a value captured at construction time.
 */

import type { AuthenticationEmailFailure } from "./email-sender";

export type AuthLogLevel = "debug" | "info" | "warn" | "error";

/** A single sanitized line: the level and a message that has already been redacted. */
export interface AuthLogRecord {
  readonly level: AuthLogLevel;
  readonly message: string;
}

export type AuthLogSink = (record: AuthLogRecord) => void;

/** Six digits or more of a code, and any address-like token, are replaced before anything else. */
const EMAIL_PATTERN = /[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const DIGIT_CODE_PATTERN = /\b[0-9]{4,10}\b/g;
/** Long opaque runs: session tokens, base64url secrets, hex digests, JWTs. */
const OPAQUE_PATTERN = /\b[A-Za-z0-9_\-.]{20,}\b/g;
const BEARER_PATTERN = /\b(Bearer|bearer)\s+\S+/g;
const COOKIE_PATTERN = /\b[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*=\S{8,}/g;

export const REDACTED = "[redacted]";

/**
 * Removes anything that could be an address, a code, a token or a cookie from a string. Applied
 * to every message and every argument, so a value can only ever leave this module already
 * stripped.
 */
export function sanitizeLogText(value: string): string {
  return value
    .replace(EMAIL_PATTERN, REDACTED)
    .replace(BEARER_PATTERN, REDACTED)
    .replace(COOKIE_PATTERN, REDACTED)
    .replace(OPAQUE_PATTERN, REDACTED)
    .replace(DIGIT_CODE_PATTERN, REDACTED);
}

function renderArgument(argument: unknown): string {
  if (argument instanceof Error) return `${argument.name}: ${sanitizeLogText(argument.message)}`;
  if (typeof argument === "string") return sanitizeLogText(argument);
  if (argument === null) return "null";
  if (typeof argument === "number" || typeof argument === "boolean" || typeof argument === "bigint")
    return String(argument);
  if (typeof argument === "undefined") return "undefined";
  // Objects and functions are named only: theirs is the shape that most often carries a payload.
  if (typeof argument === "function") return "[function]";
  if (typeof argument === "symbol") return argument.toString();
  const name = (argument as { constructor?: { name?: string } }).constructor?.name;
  return `[${typeof name === "string" && name.length > 0 ? name : "object"}]`;
}

/** The message plus a redacted rendering of every argument, on one line. */
export function sanitizeLogRecord(
  level: AuthLogLevel,
  message: string,
  args: readonly unknown[],
): AuthLogRecord {
  const rendered = args.map(renderArgument).filter((part) => part.length > 0);
  const base = sanitizeLogText(message);
  return {
    level,
    message: (rendered.length === 0 ? base : `${base} ${rendered.join(" ")}`).slice(0, 2000),
  };
}

/** The closed event name of a delivery attempt. It is the only event this layer emits itself. */
export const AUTH_EMAIL_DELIVERY_EVENT = "auth.email.delivery";

export interface AuthEmailDeliveryRecord {
  readonly outcome: "sent" | "failed";
  /** The internal failure code, or `none` when the message left this process. */
  readonly code: AuthenticationEmailFailure | "none";
  readonly durationMs: number;
}

/**
 * One line per delivery attempt, and the only place an outcome is written down. Every field is a
 * value this layer produced — a closed event name, a closed outcome, a code from a union and a
 * duration — so the line carries no address, no code, no subject, no body, no credential, no
 * provider answer and no idempotency key by construction, not by redaction.
 *
 * The shape is chosen so that the redactor leaves the line exactly as written. Fields are
 * separated by a colon, never by an equals sign: a `name=value` pair whose value runs to eight
 * characters or more is indistinguishable from a cookie and is replaced wholesale. The duration is
 * in seconds with three decimals and clamped, because a run of four to ten digits is
 * indistinguishable from an OTP. `log.test.ts` holds every code and a range of durations against
 * both patterns.
 */
export function logEmailDelivery(sink: AuthLogSink, record: AuthEmailDeliveryRecord): void {
  const seconds = (Math.min(Math.max(Math.round(record.durationMs), 0), 999_999) / 1000).toFixed(3);
  sink({
    level: record.outcome === "sent" ? "info" : "warn",
    message: `${AUTH_EMAIL_DELIVERY_EVENT} outcome:${record.outcome} code:${record.code} duration:${seconds}s`,
  });
}

/**
 * The sink used when the composition is not given one: one structured line per record, already
 * redacted, in the same shape the worker writes. Tests inject their own sink instead.
 */
export function consoleAuthLogSink(record: AuthLogRecord): void {
  // Redacted once more at the last point before output: the guarantee then holds even if a future
  // caller hands this sink a record that never passed through the logger above.
  const line = JSON.stringify({
    process: "web-auth",
    level: record.level,
    message: sanitizeLogText(record.message),
  });
  if (record.level === "error" || record.level === "warn") console.error(line);
  else console.info(line);
}

/**
 * The logger object accepted by the authentication library. It forwards only sanitized records
 * and never hands a message, a code or an address back to the library's own output.
 */
export function createAuthLogger(sink: AuthLogSink = consoleAuthLogSink) {
  const log = (level: AuthLogLevel, message: string, ...args: unknown[]) => {
    sink(sanitizeLogRecord(level, message, args));
  };
  return {
    disabled: false,
    disableColors: true,
    level: "warn" as const,
    log,
  };
}
