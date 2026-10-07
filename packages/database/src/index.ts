import type {
  AccountLookup,
  AccountResolution,
  CheckoutIntent,
  CheckoutIntentProvider,
  EntitlementGrant,
  EntitlementGrantResult,
  EntitlementRevokeResult,
  ExternalIdentity,
  ManagedScanJob,
  PaddleWebhookResultCode,
  ReportEntitlement,
  ScanClaimOutcome,
  ScanReport,
  PublicScanError,
  RunningScanPhase,
} from "@site-compliance/shared";
export { parseDatabaseEnv } from "@site-compliance/shared";
export { RepositoryUnavailableError } from "./errors.js";

export type CreateJobResult =
  | { status: "created" | "existing"; job: ManagedScanJob }
  | { status: "conflict" }
  /** One of the creation quotas was exhausted; the scope is deliberately not revealed. */
  | { status: "rate_limited"; retryAfterSeconds: number };
export * from "./quotas.js";
export interface ScanClaim {
  job: ManagedScanJob;
  token: string;
  leaseExpiresAt: string;
  /**
   * Origin lease acquired atomically with the job claim in the same transaction: one active
   * owner per origin across workers and pools. Carries only the SHA-256 digest of the
   * canonical origin — the origin itself never leaves the repository row computation, and
   * the digest is never written to API responses, logs or reports.
   */
  origin: { originHash: string; leaseExpiresAt: string };
}
export type JobMutationResult =
  | { status: "updated"; job: ManagedScanJob }
  | { status: "not_found" | "ownership_lost" | "invalid_state" };

/** One anonymous → account ownership transfer. The scope and the account are both inputs. */
export interface AnonymousScanClaim {
  scanId: string;
  clientScopeHash: string;
  accountId: string;
}

/**
 * One purchase attempt, as the caller asks for it. Every field is server-side: the account comes
 * from the session, the scan from the path, the product and the provider from this code, and the
 * identifier is minted here — nothing in a request body can influence any of them. The row is
 * reused whenever one already exists for the same account, scan and product.
 */
export interface CheckoutIntentDraft {
  id: string;
  accountId: string;
  scanId: string;
  productCode: string;
  provider: CheckoutIntentProvider;
  /** How long the attempt stays usable before its window closes. */
  attemptSeconds: number;
}

/**
 * What opening an intent concluded:
 *
 * - `reserved`: the slot was free and this caller now owns the attempt. No provider has been
 *   called yet, and the caller must authorize the attempt before it may call one.
 * - `reusable`: an attempt already holds a provider transaction, and its identifier is returned
 *   instead of creating a second one — a repeated click must never buy the same report twice.
 * - `in_progress`: another attempt of this account and scan is inside its window.
 * - `ambiguous`: an earlier attempt ended without an answer and stays closed until an operator
 *   reconciles it against the provider. Nothing is retried automatically.
 * - `not_found`: no such scan, or not this account's. The two are deliberately the same answer.
 * - `not_sellable`: the scan exists and is this account's, but has no finished report to unlock.
 */
export type CheckoutIntentOpenResult =
  | { status: "reserved"; intent: CheckoutIntent }
  | { status: "reusable"; intent: CheckoutIntent }
  | { status: "in_progress" }
  | { status: "ambiguous"; intent: CheckoutIntent }
  | { status: "not_found" }
  | { status: "not_sellable" };

export type CheckoutIntentMutationResult =
  { status: "updated"; intent: CheckoutIntent } | { status: "not_found" | "invalid_state" };

/**
 * One verified notification, reduced to what this build is allowed to keep. The signature has
 * already been verified and the body hashed when this value exists; the body itself never reaches
 * the repository, so it cannot be stored by accident.
 */
export interface CheckoutEvent {
  provider: CheckoutIntentProvider;
  eventId: string;
  eventType: string;
  /** The provider's instant, stored as evidence and never used as a reason to grant. */
  occurredAt: string;
  /** SHA-256 of the exact bytes the signature was verified over. */
  payloadSha256: string;
}

/**
 * Everything one `transaction.completed` notification asserts, with the payload already checked
 * against this deployment's configuration. `verdict` is the payload-level conclusion — price,
 * quantity, currency, recurrence and completion state — and it is decided before any row is read,
 * because none of it depends on the attempt.
 *
 * `intentId` and `transactionId` are used to *find* the attempt, never to describe it: the account,
 * the scan and the product are read back from the stored row, so nothing a provider echoes can
 * widen what is granted.
 */
export interface CheckoutCompletionRequest {
  event: CheckoutEvent;
  transactionId: string;
  intentId: string;
  productCode: string;
  verdict: { status: "grantable" } | { status: "rejected"; code: PaddleWebhookResultCode };
  /** The entitlement row to write when every check passes. */
  entitlementId: string;
  expiresAt?: string | null;
}

/**
 * What processing a notification concluded. `granted` and `already_granted` carry the entitlement
 * that now unlocks the report; `duplicate` means this exact event had already been handled and
 * nothing was done twice; `ignored` means it was recorded and deliberately changed nothing; and
 * `deferred` means nothing at all was written — the attempt it refers to may still be storing its
 * transaction, so the provider must send this event again.
 */
export type CheckoutCompletionResult =
  | { status: "granted"; entitlement: ReportEntitlement }
  | { status: "already_granted"; entitlement: ReportEntitlement }
  | { status: "duplicate"; code: PaddleWebhookResultCode }
  | { status: "ignored"; code: PaddleWebhookResultCode }
  | { status: "deferred"; code: PaddleWebhookResultCode };

/**
 * Tokens must be fresh for every acquisition. Lease time belongs to the repository clock.
 * Every running job holds an origin lease under the same ownership token: renewal updates
 * both leases atomically, and terminal finalization releases the origin lease (applying the
 * configured cooldown) in the same transaction that persists the terminal state — losing
 * either ownership aborts the worker with nothing persisted.
 */
export interface ScanRepository {
  createJob(job: ManagedScanJob): Promise<CreateJobResult>;
  findJob(id: string): Promise<ManagedScanJob | null>;
  /** Idempotency is unique per (clientScopeHash, key); a null scope means legacy global scope. */
  findByIdempotencyKey(clientScopeHash: string | null, key: string): Promise<ManagedScanJob | null>;
  claimNext(claimedAt: string, token: string): Promise<ScanClaim | null>;
  renewLease(id: string, token: string, originHash: string): Promise<JobMutationResult>;
  updatePhase(
    id: string,
    token: string,
    phase: RunningScanPhase,
    updatedAt: string,
  ): Promise<JobMutationResult>;
  completeJob(
    id: string,
    token: string,
    originHash: string,
    report: ScanReport,
    updatedAt: string,
  ): Promise<JobMutationResult>;
  failJob(
    id: string,
    token: string,
    originHash: string,
    error: PublicScanError,
    updatedAt: string,
  ): Promise<JobMutationResult>;
  findReport(jobId: string): Promise<ScanReport | null>;
  /**
   * Idempotent resolution of an external identity. The first call for a pair creates the account;
   * every later call — including a concurrent one — resolves to that same account, never a second
   * one. The pair is never returned, logged or reported: an internal account identifier is the
   * only value that crosses this boundary.
   */
  createOrResolveAccount(
    identity: ExternalIdentity,
    accountId: string,
    createdAt: string,
  ): Promise<AccountResolution>;
  /** Sanitized lookup: an unknown pair is not distinguishable from an empty one. */
  findAccountId(identity: ExternalIdentity): Promise<AccountLookup>;
  /**
   * Atomic claim of an anonymously created scan. A job of the given scope that no account owns is
   * associated with the account; repeating it for the same account is idempotent; a wrong scope,
   * an unknown job and a job owned by a different account are all reported as `not_found`, so the
   * existence of the job is never enumerable. Exactly one account can win a concurrent claim.
   *
   * Only the ownership column changes: request, status, phase, report, lease, idempotency key and
   * the creation quotas are left untouched, and the claim is valid in every lifecycle state.
   */
  claimAnonymousScan(claim: AnonymousScanClaim): Promise<ScanClaimOutcome>;
  /**
   * Grants a provider-neutral entitlement atomically and idempotently. Every input — account,
   * scan, product, provider and reference — comes from trusted internal code, such as a payment
   * notification that already verified its own signature; no HTTP body or query ever reaches here.
   *
   * The scan must already belong to the account, and a scan that does not exist is answered
   * exactly like one owned by somebody else, so neither is enumerable. Repeating the same provider
   * reference, or granting the same product twice for the same scan, yields the existing row and
   * never a second one; a reference that already points somewhere else is a conflict. The grant is
   * purely additive: the scan, its report, its ownership and its quotas are never modified, and no
   * lifecycle state is required, so a purchase made before completion is not lost.
   */
  grantEntitlement(entitlementId: string, grant: EntitlementGrant): Promise<EntitlementGrantResult>;
  /**
   * The entitlement of exactly this account, scan and product, or null. Another account's
   * entitlement is unreachable through this method by construction, so a caller can never hold the
   * value that would unlock somebody else's report. The state is resolved against the repository
   * clock on every read, so `expired` needs no sweep and cannot lag behind the clock.
   */
  findEntitlement(
    accountId: string,
    scanId: string,
    productCode: string,
  ): Promise<ReportEntitlement | null>;
  /**
   * One-way revocation: an already revoked entitlement is returned unchanged, so a repeated
   * revocation is idempotent and an expired one is revoked all the same. Nothing can reactivate a
   * row, and no other column is writable.
   */
  revokeEntitlement(entitlementId: string): Promise<EntitlementRevokeResult>;
  /**
   * Reserves the single purchase attempt of this account, scan and product, or reports why the
   * caller must not start one. The whole decision is one transaction: ownership, sellability and
   * the existing row are read under the same lock that would create it, so two simultaneous
   * requests can never both be told to call the provider.
   *
   * The reserved row is `pending` and holds no provider identifier: authorization is a second,
   * separate commit, so the state a crash leaves behind always says whether a provider call could
   * have happened at all.
   */
  openCheckoutIntent(draft: CheckoutIntentDraft): Promise<CheckoutIntentOpenResult>;
  /**
   * Moves a reserved intent into `creating` and starts its window. This commit is what authorizes
   * the provider call that follows it: from here on, a crash may have left a transaction at the
   * provider, which is exactly the ambiguity the caller must then not resolve by itself.
   */
  authorizeCheckoutIntent(
    id: string,
    attemptSeconds: number,
  ): Promise<CheckoutIntentMutationResult>;
  /** Stores the provider's transaction identifier and the intent's `ready` state, once, together. */
  recordCheckoutIntentReady(
    id: string,
    providerTransactionId: string,
  ): Promise<CheckoutIntentMutationResult>;
  /**
   * Closes a failed attempt. `provider_rejected` leaves the row reusable, because the provider
   * provably created nothing; `ambiguous_creation` is sticky and cannot be retried by this code.
   */
  failCheckoutIntent(
    id: string,
    code: "provider_rejected" | "ambiguous_creation",
  ): Promise<CheckoutIntentMutationResult>;
  /**
   * Records a verified notification this build deliberately does not act on. The event is stored
   * as `ignored` with a sanitized outcome so an operator can see it arrived, and nothing else
   * changes anywhere. Answering `duplicate` means it had already been recorded.
   */
  recordCheckoutNotification(
    event: CheckoutEvent,
    code: PaddleWebhookResultCode,
  ): Promise<{ status: "recorded" | "duplicate" }>;
  /**
   * The only path from a provider notification to an entitlement, and it is one transaction: the
   * event is deduplicated on its `(provider, event_id)` key, the attempt is locked, its account,
   * scan, product and stored transaction are re-read from the row, the entitlement is granted and
   * both rows are marked finished — or none of it happens.
   *
   * The provider's own words decide nothing here beyond matching the stored transaction: the
   * account and the scan come from the intent, never from the payload.
   */
  completeCheckoutFromWebhook(
    request: CheckoutCompletionRequest,
  ): Promise<CheckoutCompletionResult>;
}
export { createMemoryScanRepository } from "./memory.js";
