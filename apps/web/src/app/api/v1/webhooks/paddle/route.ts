import { createCheckoutGate } from "../../../../../lib/checkout/compose";
import { consoleCheckoutLogSink } from "../../../../../lib/checkout/log";
import { createPaddleWebhookHandlers } from "../../../../../lib/checkout/paddle-webhook";

export const runtime = "nodejs";
const handlers = createPaddleWebhookHandlers(createCheckoutGate(), {
  sink: consoleCheckoutLogSink,
});

/**
 * Paddle's notification destination, and the only surface that can grant an entitlement.
 *
 * It requires no session and no origin check, because its caller is the provider rather than a
 * browser: the signature over the raw body is the whole authentication, and it is verified before
 * anything is parsed, before any row is read and before any pool is opened. A browser cannot
 * produce one, so none of the things a browser controls — an open checkout, a success callback, a
 * return URL, a query parameter, a transaction identifier — reaches the effect of this route.
 */
export async function POST(request: Request) {
  return handlers.receive(request);
}
