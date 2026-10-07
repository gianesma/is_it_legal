import { parseCheckoutEnv } from "@site-compliance/shared";
import {
  createLazyAccountResolver,
  createRealScanApiEntry,
  createSharedScanApiComposition,
} from "../scan-api/compose";
import { createCheckoutStore } from "./store";
import type { CheckoutGate } from "./checkout-api";
import type { CheckoutStore } from "./store";

/**
 * The composition of the checkout layer, and the only place where a route is wired to the
 * provider's configuration, to the shared repository and to the session.
 *
 * Nothing is built at import time. The configuration is read per request — so a rotated
 * credential or a moved price takes effect without a restart — and it is read through the same
 * validated parser the deployment already uses, which throws on an incoherent value rather than
 * letting a request reach a provider with half a configuration. The store is the shared entry's
 * own repository: one pool, one repository, no second connection and no cache, so the checkout
 * that writes an attempt is the same code that reads the entitlement that unlocks the report.
 */

export interface CheckoutGateDeps {
  env(): unknown;
  loadStore(): Promise<CheckoutStore | null>;
  resolveAccountId(headers: Headers): Promise<string | null>;
}

export function createCheckoutGate(deps: Partial<CheckoutGateDeps> = {}): CheckoutGate {
  const readEnv = deps.env ?? (() => process.env);
  // The same shared composition the scan routes use: the pool and the repository are one per
  // process, whichever route asks first.
  const composition = createSharedScanApiComposition({
    env: readEnv,
    createEntry: createRealScanApiEntry(readEnv),
  });
  const loadStore =
    deps.loadStore ??
    (async (): Promise<CheckoutStore | null> => {
      const entry = await composition.loadEntry();
      return entry === null ? null : createCheckoutStore(entry.repository);
    });
  const resolveAccountId = deps.resolveAccountId ?? createLazyAccountResolver();
  return {
    // Null means "this deployment takes no payment"; a throw means its configuration is
    // incoherent, which the caller answers exactly like an absent provider.
    configuration: () => parseCheckoutEnv(readEnv()),
    loadStore,
    resolveAccountId,
  };
}
