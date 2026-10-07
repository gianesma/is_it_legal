import {
  isPaddleBrowserConfigured,
  isPaddleServerConfigured,
  resolveCheckoutCapability,
} from "@site-compliance/shared";
import type { CheckoutCapability } from "@site-compliance/shared";

/**
 * Whether this deployment can start a payment, resolved on the server and handed to the client.
 *
 * The disabled payment control is a property of the deployment, not of a component: the client
 * receives the answer as a prop and never derives it from `NODE_ENV`, from a build flag or from a
 * constant living in the component. `resolveCheckoutCapability` fails closed on an absent or
 * unrecognised value, so a deployment that declares nothing behaves exactly like one that declares
 * the shipped `none`.
 *
 * A declared provider is only the first half of the answer, and the two halves are read
 * separately: the server one (credential, environment, price, notification secret) from the same
 * variables the adapter and the webhook route use, the browser one (the publishable client token)
 * from the variable the checkout route hands over. A deployment that says `paddle` while only one
 * of the two is complete is reported as exactly that — `server_only` or `browser_only` — and the
 * control stays inert, because a transaction that no page could open and a page that could open no
 * transaction are both payments that cannot happen.
 *
 * Both checks are total predicates over their own variables alone: they cannot throw and they read
 * nothing from another subsystem, because a page must not fail, or lose its capability, over a
 * variable it never uses.
 *
 * The token itself never travels here: this function answers with four possible states and carries
 * no value from the environment at all. The browser receives the token — and only after it has
 * authenticated and proven it owns the scan — on the answer to the checkout request.
 */
export function readCheckoutCapability(
  env: Record<string, string | undefined> = process.env,
): CheckoutCapability {
  return resolveCheckoutCapability(env.SCAN_CHECKOUT_PROVIDER, {
    server: isPaddleServerConfigured(env),
    browser: isPaddleBrowserConfigured(env),
  });
}
