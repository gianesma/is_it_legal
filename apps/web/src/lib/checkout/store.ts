import type {
  CheckoutCompletionRequest,
  CheckoutCompletionResult,
  CheckoutEvent,
  CheckoutIntentDraft,
  CheckoutIntentMutationResult,
  CheckoutIntentOpenResult,
  ScanRepository,
} from "@site-compliance/database";
import type { PaddleWebhookResultCode, ReportEntitlement } from "@site-compliance/shared";

/**
 * The persistence this layer is allowed to reach, as a named subset of the repository contract.
 *
 * It exists so the checkout routes depend on the operations they actually perform and on nothing
 * else, and so a test can hold the whole seam in one object. The production implementation is the
 * shared repository itself — there is no second store, no second pool and no cache here — and the
 * web layer never writes an entitlement by hand: the only method that can grant one is
 * `completeCheckoutFromWebhook`, which re-reads the account and the scan from the stored attempt.
 */
export interface CheckoutStore {
  /** The entitlement of exactly this account, scan and product; another account's is unreachable. */
  findEntitlement(
    accountId: string,
    scanId: string,
    productCode: string,
  ): Promise<ReportEntitlement | null>;
  openCheckoutIntent(draft: CheckoutIntentDraft): Promise<CheckoutIntentOpenResult>;
  authorizeCheckoutIntent(
    id: string,
    attemptSeconds: number,
  ): Promise<CheckoutIntentMutationResult>;
  recordCheckoutIntentReady(
    id: string,
    providerTransactionId: string,
  ): Promise<CheckoutIntentMutationResult>;
  failCheckoutIntent(
    id: string,
    code: "provider_rejected" | "ambiguous_creation",
  ): Promise<CheckoutIntentMutationResult>;
  recordCheckoutNotification(
    event: CheckoutEvent,
    code: PaddleWebhookResultCode,
  ): Promise<{ status: "recorded" | "duplicate" }>;
  completeCheckoutFromWebhook(
    request: CheckoutCompletionRequest,
  ): Promise<CheckoutCompletionResult>;
}

/** The repository already satisfies this subset; nothing is wrapped, copied or cached. */
export function createCheckoutStore(repository: ScanRepository): CheckoutStore {
  return repository;
}
