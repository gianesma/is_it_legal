/**
 * Delivery of an authentication code, as a port. The authentication flow depends on this
 * interface only, so a real provider becomes an adapter later without touching the routes, and
 * this increment ships exactly one adapter: a capturing one that sends nothing.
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
   * Deterministic, secret-keyed identifier of this delivery, so a future provider can deduplicate
   * a retry. It is not reversible to the address and carries no code.
   */
  readonly idempotencyKey: string;
}

export interface AuthenticationEmailSender {
  sendAuthenticationCode(message: AuthenticationEmail): Promise<void>;
}

/**
 * The only failure a sender may report. It is deliberately contentless: the library logs whatever
 * a sender throws, so a message, an address or a code must never be inside one.
 */
export class AuthenticationEmailError extends Error {
  constructor() {
    super("Authentication email delivery failed");
    this.name = "AuthenticationEmailError";
  }
}

export interface CapturingEmailSender extends AuthenticationEmailSender {
  /** Every captured message, oldest first. A test reads them; no route can reach this. */
  captured(): readonly AuthenticationEmail[];
  clear(): void;
}

/**
 * The capturing adapter: it stores an immutable copy in memory and sends nothing, so a test can
 * read the code it would have delivered. It is refused in production by the shared configuration,
 * and it is never wired to an HTTP route of any kind.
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
