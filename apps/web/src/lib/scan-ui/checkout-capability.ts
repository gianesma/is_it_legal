import { isPaddleCheckoutConfigured, resolveCheckoutCapability } from "@site-compliance/shared";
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
 * A declared provider is only half the answer. `configured` is the other half, read from the same
 * five variables the server adapter and the webhook route use: a deployment that says `paddle`
 * while its credential, its environment, its price or its secret is missing or incoherent is
 * `unavailable`, so the button never promises a payment this process could not start. The check is
 * a total predicate over those variables alone — it cannot throw and it reads nothing from another
 * subsystem, because a page must not fail, or lose its capability, over a variable it never uses.
 */
export function readCheckoutCapability(
  env: Record<string, string | undefined> = process.env,
): CheckoutCapability {
  return resolveCheckoutCapability(env.SCAN_CHECKOUT_PROVIDER, {
    configured: isPaddleCheckoutConfigured(env),
  });
}
