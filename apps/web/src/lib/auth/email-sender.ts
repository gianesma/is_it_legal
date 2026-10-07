/**
 * Delivery of an authentication code, as a port. The authentication flow depends on this
 * interface only, so a provider adapter is wired in without touching a route, and no layer above
 * this one names a provider or one of its types.
 *
 * Three adapters implement it, and only three: the transactional provider's, the capturing one
 * that exists for tests and is never selectable from the environment, and the empty one a
 * configuration without a provider gets. The provider's own types are never part of the port.
 *
 * A message exists in clear text only here. It is never stored, never returned by a route, never
 * written to a log, and the port is only ever called with an address the caller has validated.
 */

export interface AuthenticationEmail {
  /** The single validated recipient, normalized before the port is called. */
  readonly recipient: string;
  /** The code in clear text: it exists for the lifetime of one message and nowhere else. */
  readonly code: string;
  /** Instant the stored code stops being valid (ISO 8601, UTC); mirrors the configured lifetime. */
  readonly expiresAt: string;
  /**
   * Deterministic, secret-keyed identifier of this one issuance, so a provider can recognise a
   * repeat of it instead of sending a second message. It is not reversible to the address and
   * carries no code.
   */
  readonly idempotencyKey: string;
}

export interface AuthenticationEmailSender {
  sendAuthenticationCode(message: AuthenticationEmail): Promise<void>;
}

/**
 * Why a delivery did not happen, as a closed set. Every value is a constant this layer chose: it
 * is what an operator reads in a log line, and what no client ever sees. The names are the
 * classification the composition needs — a timeout, a refused credential, a rate limit, a
 * payload the provider rejected, a refused sender, a temporary provider failure, an answer that
 * could not be used, a conflict, an unreachable endpoint, and the configuration that delivers
 * nothing at all.
 */
export type AuthenticationEmailFailure =
  | "no_provider"
  | "timeout"
  | "auth_rejected"
  | "rate_limited"
  | "invalid_payload"
  | "sender_rejected"
  | "unavailable"
  | "malformed_reply"
  | "conflict"
  | "network_error";

/**
 * The only failure a sender may report. It is deliberately contentless: the library logs whatever
 * a sender throws, so a message, an address or a code must never be inside one. The code is the
 * internal classification, and it is what the composition turns into a log field.
 */
export class AuthenticationEmailError extends Error {
  readonly code: AuthenticationEmailFailure;

  constructor(code: AuthenticationEmailFailure = "unavailable") {
    super("Authentication email delivery failed");
    this.name = "AuthenticationEmailError";
    this.code = code;
  }
}

export interface CapturingEmailSender extends AuthenticationEmailSender {
  /** Every captured message, oldest first. A test reads them; no route can reach this. */
  captured(): readonly AuthenticationEmail[];
  clear(): void;
}

/**
 * The adapter a configuration without a provider gets: it refuses every delivery, reporting the
 * closed code that names the reason. It is not a fallback and not a silent success — a deployment
 * that chooses no provider gets no message, and the client sees exactly what it sees for any
 * other failed delivery.
 */
export function createUnavailableEmailSender(
  code: AuthenticationEmailFailure = "no_provider",
): AuthenticationEmailSender {
  return {
    async sendAuthenticationCode(): Promise<void> {
      throw new AuthenticationEmailError(code);
    },
  };
}

/**
 * The capturing adapter: it stores an immutable copy in memory and sends nothing, so a test can
 * read the code it would have delivered. It is never selectable from the environment, in
 * production or anywhere else: the only way it exists is a caller handing it to the composition.
 */
export function createCapturingEmailSender(): CapturingEmailSender {
  const messages: AuthenticationEmail[] = [];
  return {
    async sendAuthenticationCode(message: AuthenticationEmail): Promise<void> {
      messages.push(Object.freeze({ ...message }));
    },
    captured: () => [...messages],
    clear: () => {
      messages.length = 0;
    },
  };
}
