import { PRODUCT_NAME, isPlainEmailAddress } from "@site-compliance/shared";
import { AuthenticationEmailError } from "./email-sender";
import type {
  AuthenticationEmail,
  AuthenticationEmailFailure,
  AuthenticationEmailSender,
} from "./email-sender";
import { isDeliverableCode, renderAuthenticationEmail } from "./email-template";

/**
 * The transactional provider adapter. It speaks to one fixed endpoint over the global `fetch`:
 * no SDK, so no dependency, no transitive update surface and no second HTTP stack in the bundle —
 * what the adapter needs from the provider is a POST with three headers and a JSON body, and the
 * platform already has everything else.
 *
 * The endpoint is a constant and never configuration: a base URL an operator could point
 * somewhere else would turn a credential into something that can be sent to an arbitrary host.
 */

/** The provider's send endpoint. Fixed by the provider, and never read from the environment. */
export const AUTH_EMAIL_ENDPOINT = "https://api.resend.com/emails";

/**
 * How long one delivery may take, as an application constant and not a setting: a request that
 * carries a code has a person waiting on the other side of it, and the caller already answers
 * before this resolves. A third party cannot decide how long this process holds a request.
 */
export const AUTH_EMAIL_TIMEOUT_MS = 4_000;

/** The largest answer body worth reading: an identifier and its envelope, nothing near this. */
const MAX_RESPONSE_BYTES = 8_192;

/**
 * Reads an accepted answer under a hard byte cap, the way the request side of this process reads
 * one. A declared length is checked first; the stream is then counted and cancelled the moment it
 * passes the cap, so a provider that keeps talking cannot make this process hold the answer.
 */
async function readAnswerText(response: Response): Promise<string | null> {
  const declared = response.headers.get("content-length");
  if (declared !== null && /^\d+$/.test(declared)) {
    if (!Number.isSafeInteger(Number(declared)) || Number(declared) > MAX_RESPONSE_BYTES)
      return null;
  }
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel().catch(() => undefined);
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

export interface ResendEmailSenderOptions {
  /** The provider credential, already validated by the configuration. */
  readonly apiKey: string;
  /** The sender, already validated: a bare address on a domain verified with the provider. */
  readonly from: string;
  /**
   * The transport. It is injected by tests and nowhere else: production always resolves the
   * global `fetch` at call time, so this module can be imported and composed without a socket
   * ever existing.
   */
  readonly transport?: typeof fetch;
  /** Bounded by the constant above; overridable so a test does not have to wait four seconds. */
  readonly timeoutMs?: number;
  /** Milliseconds since the epoch, injected so the minutes in the message are deterministic. */
  readonly now?: () => number;
}

/** The status codes whose meaning is a decision, and the class each one belongs to. */
function failureForStatus(status: number): AuthenticationEmailFailure {
  if (status === 401) return "auth_rejected";
  if (status === 403) return "sender_rejected";
  if (status === 409) return "conflict";
  if (status === 429) return "rate_limited";
  if (status >= 500) return "unavailable";
  if (status >= 400) return "invalid_payload";
  // Every other status — a redirection that was not followed, an unexpected success — is an
  // answer this adapter cannot use, and is treated as one.
  return "malformed_reply";
}

/** Whole minutes until the code expires, never below one: the message promises no less. */
function expiryInMinutes(expiresAt: string, now: number): number {
  const instant = Date.parse(expiresAt);
  if (!Number.isFinite(instant)) throw new AuthenticationEmailError("invalid_payload");
  return Math.max(1, Math.round((instant - now) / 60_000));
}

/**
 * The provider answers a successful send with a JSON object carrying an identifier. The shape is
 * checked and the identifier is then dropped: nothing of the provider's answer is stored, and the
 * port returns nothing, so no caller can print it by accident.
 */
function isAcceptedAnswer(payload: unknown): boolean {
  if (typeof payload !== "object" || payload === null) return false;
  const id = (payload as { id?: unknown }).id;
  return typeof id === "string" && id.length > 0 && id.length <= 256;
}

/**
 * The adapter. One call sends one message to one recipient, or reports one closed failure code.
 * There is no retry here: a repeat is the caller's decision, taken with the same idempotency key
 * and the same body, and a loop inside the adapter would multiply a provider's bad day by the
 * number of people waiting for a code.
 */
export function createResendEmailSender(
  options: ResendEmailSenderOptions,
): AuthenticationEmailSender {
  const { apiKey, from } = options;
  const timeoutMs = options.timeoutMs ?? AUTH_EMAIL_TIMEOUT_MS;
  const now = options.now ?? Date.now;

  return {
    async sendAuthenticationCode(message: AuthenticationEmail): Promise<void> {
      // A message this adapter cannot render is refused before any connection exists, and it is
      // refused as its own failure class rather than as a provider problem.
      if (!isPlainEmailAddress(message.recipient) || !isDeliverableCode(message.code))
        throw new AuthenticationEmailError("invalid_payload");
      const content = renderAuthenticationEmail({
        // The service name the message shows is the public constant the interface already uses.
        appName: PRODUCT_NAME,
        code: message.code,
        expiresInMinutes: expiryInMinutes(message.expiresAt, now()),
      });
      const body = JSON.stringify({
        from,
        to: [message.recipient],
        subject: content.subject,
        text: content.text,
        html: content.html,
      });
      const controller = new AbortController();
      let expired = false;
      const timer = setTimeout(() => {
        expired = true;
        controller.abort();
      }, timeoutMs);
      let response: Response;
      try {
        response = await (options.transport ?? globalThis.fetch)(AUTH_EMAIL_ENDPOINT, {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiKey}`,
            "content-type": "application/json",
            accept: "application/json",
            // The port's own key, passed through unchanged: it identifies this one issuance, so a
            // repeat of it is the same request to the provider and not a second message.
            "idempotency-key": message.idempotencyKey,
          },
          body,
          signal: controller.signal,
          // The endpoint is fixed, so a redirection is an anomaly: following one could carry the
          // credential to a host this deployment never chose.
          redirect: "error",
        });
      } catch {
        // The cause is dropped on purpose: a transport error carries the request it failed on.
        throw new AuthenticationEmailError(expired ? "timeout" : "network_error");
      } finally {
        clearTimeout(timer);
      }
      if (response.status !== 200) {
        // The refusal body is never read as a value; it is cancelled so the socket can be reused.
        try {
          await response.body?.cancel();
        } catch {
          /* the connection is closing regardless */
        }
        throw new AuthenticationEmailError(failureForStatus(response.status));
      }
      let payload: unknown;
      try {
        const raw = await readAnswerText(response);
        payload = raw === null ? null : JSON.parse(raw);
      } catch {
        // A stream that fails mid-answer, or a body that is not JSON, is one same verdict.
        payload = null;
      }
      if (!isAcceptedAnswer(payload)) throw new AuthenticationEmailError("malformed_reply");
    },
  };
}
