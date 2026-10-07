import { createCheckoutHandlers } from "../../../../../../lib/checkout/checkout-api";
import { createCheckoutGate } from "../../../../../../lib/checkout/compose";
import { consoleCheckoutLogSink } from "../../../../../../lib/checkout/log";

export const runtime = "nodejs";
const handlers = createCheckoutHandlers(createCheckoutGate(), { sink: consoleCheckoutLogSink });

/**
 * Starts one purchase of this scan's complete report. The body is the empty object and the answer
 * carries exactly what the browser needs to open the checkout — the transaction identifier, the
 * environment and the publishable client token Paddle.js is initialized with — and never a price,
 * a secret, a custom data value or the provider's own answer. Nothing here grants access: the
 * entitlement exists only after a signed notification has been verified against a stored attempt.
 */
export async function POST(request: Request, context: { params: Promise<{ scanId: string }> }) {
  const { scanId } = await context.params;
  return handlers.create(request, scanId);
}
