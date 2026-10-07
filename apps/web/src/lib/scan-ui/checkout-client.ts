import { checkoutResponseV1Schema } from "@site-compliance/shared/checkout-v1";
import type { CheckoutEnvironment } from "@site-compliance/shared/checkout-v1";

/**
 * `POST /api/v1/scans/{scanId}/checkout`: the one request this browser makes to start a payment.
 *
 * The body is empty and closed. There is nothing a page could contribute to a purchase that the
 * server does not already know: the account comes from the session, the scan from the path, the
 * product from the catalogue and the price from the deployment's own configuration. So the request
 * carries no price, no currency, no product code, no address, no account and no custom data, and
 * the server refuses any field rather than ignoring it.
 *
 * The answer is parsed with the contract's own closed schema before anything else sees it, and only
 * a `ready` answer carries a transaction and the publishable token the checkout library is
 * initialized with. A 200 that does not parse is unavailability, not a partial success: nothing
 * downstream may be handed a half-read value.
 *
 * There is no retry here, and none above: a request that may have created a transaction is never
 * repeated automatically. The server reuses the attempt it stored, so pressing again is safe and
 * costs nothing — but it is the visitor's press, not this module's decision.
 */

export type StartCheckoutResult =
  | {
      readonly kind: "ready";
      /** The provider's identifier for the transaction the server created or reused. */
      readonly transactionId: string;
      readonly environment: CheckoutEnvironment;
      /** The publishable token, and the only provider value this browser ever receives. */
      readonly clientToken: string;
    }
  | { readonly kind: "already_unlocked" }
  | { readonly kind: "in_progress" }
  | { readonly kind: "unavailable"; readonly status: number }
  | { readonly kind: "cancelled" };

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export async function startCheckout(
  scanId: string,
  options: { signal?: AbortSignal; fetchFn?: typeof fetch } = {},
): Promise<StartCheckoutResult> {
  const fetchFn = options.fetchFn ?? fetch;
  let response: Response;
  try {
    response = await fetchFn(`/api/v1/scans/${encodeURIComponent(scanId)}/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: "{}",
      signal: options.signal ?? null,
    });
  } catch (error) {
    if (isAbortError(error)) return { kind: "cancelled" };
    return { kind: "unavailable", status: 0 };
  }
  // The one answer that is not a refusal and not an error: the attempt exists and is being
  // prepared. It is told apart from a failure because the visitor can do something different
  // about it — wait a moment and ask again — and because the alternative reading, "start another
  // one", is exactly what must not happen.
  if (response.status === 409) return { kind: "in_progress" };
  if (!response.ok) return { kind: "unavailable", status: response.status };
  const parsed = checkoutResponseV1Schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) return { kind: "unavailable", status: response.status };
  if (parsed.data.status === "already_unlocked") return { kind: "already_unlocked" };
  return {
    kind: "ready",
    transactionId: parsed.data.transactionId,
    environment: parsed.data.environment,
    clientToken: parsed.data.clientToken,
  };
}
