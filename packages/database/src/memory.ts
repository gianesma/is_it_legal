import {
  accountIdSchema,
  accountLookupSchema,
  accountResolutionSchema,
  checkoutAttemptSecondsSchema,
  checkoutIntentErrorCodeSchema,
  checkoutIntentIdSchema,
  checkoutIntentProviderSchema,
  checkoutIntentSchema,
  checkoutInstantSchema,
  entitlementGrantResultSchema,
  entitlementGrantSchema,
  entitlementIdSchema,
  entitlementProductCodeSchema,
  entitlementRevokeResultSchema,
  externalIdentitySchema,
  managedScanJobSchema,
  canonicalSubmissionKey,
  clientScopeHashSchema,
  opaqueJobIdSchema,
  idempotencyKeySchema,
  paddleStoredEventSchema,
  paddleTransactionIdSchema,
  paddleWebhookResultCodeSchema,
  reportEntitlementSchema,
  scanClaimOutcomeSchema,
  scanLeaseDurationSchema,
  SELLABLE_SCAN_STATUSES,
} from "@site-compliance/shared";
import type {
  CheckoutIntent,
  CheckoutIntentStatus,
  ManagedScanJob,
  PaddleWebhookResultCode,
  ReportEntitlement,
} from "@site-compliance/shared";
import type {
  CheckoutCompletionResult,
  CheckoutEvent,
  CheckoutIntentOpenResult,
  ScanRepository,
  JobMutationResult,
} from "./index.js";
import { transition } from "./transitions.js";
import type { Mutation } from "./transitions.js";
import { originKeySha256, parseScanQuotaConfig, windowStartOf } from "./quotas.js";
import type { ScanQuotaConfig } from "./quotas.js";

/** Origin hash format, shared with the migration CHECK and the quota counters. */
const ORIGIN_HASH_PATTERN = /^[0-9a-f]{64}$/;
function requireOriginHash(originHash: string): void {
  if (!ORIGIN_HASH_PATTERN.test(originHash)) throw new Error("Invalid repository operation");
}
function parseOriginLeaseOptions(
  input: unknown,
  jobLeaseMs: number,
): { leaseMs: number; cooldownMs: number } {
  const source = (input ?? {}) as { leaseMs?: unknown; cooldownMs?: unknown };
  if (source === null || typeof source !== "object" || Array.isArray(source))
    throw new Error("Invalid origin lease configuration");
  const leaseMs =
    source.leaseMs === undefined ? undefined : scanLeaseDurationSchema.parse(source.leaseMs);
  const cooldownMs = source.cooldownMs === undefined ? 60_000 : source.cooldownMs;
  if (
    !Number.isInteger(cooldownMs) ||
    (cooldownMs as number) < 0 ||
    (cooldownMs as number) > 86_400_000
  )
    throw new Error("Invalid origin lease configuration");
  return { leaseMs: leaseMs ?? jobLeaseMs, cooldownMs: cooldownMs as number };
}
interface OriginLeaseRecord {
  token?: string | undefined;
  jobId?: string | undefined;
  acquiredAt?: number | undefined;
  expires?: number | undefined;
  releasedAt?: number | undefined;
  nextAllowedAt: number;
}
/**
 * Stored entitlements keep the two written states and the raw timestamps; `expired` is resolved
 * against the injected clock on every read, exactly as the PostgreSQL adapter resolves it against
 * `clock_timestamp()`, so both adapters expose the same three observable states.
 */
/**
 * Stored purchase attempts, in the same shape and with the same life as the PostgreSQL rows: the
 * two adapters must agree on every transition, so the contract suite can run against either.
 */
interface StoredCheckoutIntent {
  id: string;
  accountId: string;
  scanId: string;
  productCode: string;
  provider: "paddle";
  status: CheckoutIntentStatus;
  providerTransactionId: string | null;
  errorCode: "provider_rejected" | "ambiguous_creation" | null;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
}

/** One recorded notification: its outcome, and nothing that came out of its body. */
interface StoredCheckoutEvent {
  status: "processed" | "ignored";
  code: PaddleWebhookResultCode;
}

interface StoredEntitlement {
  id: string;
  accountId: string;
  scanId: string;
  productCode: string;
  status: "active" | "revoked";
  grantedAt: number;
  expiresAt: number | null;
  revokedAt: number | null;
  provider: string;
  externalReference: string | null;
  createdAt: number;
  updatedAt: number;
}

/** Atomic only within this instance/event loop; clock injection keeps lease tests offline. */
export function createMemoryScanRepository(
  options: {
    clock?: () => number;
    leaseMs?: number;
    quotas?: ScanQuotaConfig;
    originLease?: { leaseMs?: number; cooldownMs?: number };
  } = {},
): ScanRepository {
  const clock = options.clock ?? Date.now;
  const leaseMs = scanLeaseDurationSchema.parse(options.leaseMs);
  const quotas = parseScanQuotaConfig(options.quotas);
  const originLease = parseOriginLeaseOptions(options.originLease, leaseMs);
  const jobs = new Map<string, { job: ManagedScanJob; token?: string; expires?: number }>();
  const keys = new Map<string, string>();
  const counters = new Map<string, number>();
  const leases = new Map<string, OriginLeaseRecord>();
  const accounts = new Map<string, { createdAt: string }>();
  /** Keyed by the validated pair only; the identity itself is never stored, returned or logged. */
  const identities = new Map<string, string>();
  const entitlements = new Map<string, StoredEntitlement>();
  const entitlementGrants = new Map<string, string>();
  const entitlementReferences = new Map<string, string>();
  const checkoutIntents = new Map<string, StoredCheckoutIntent>();
  /** One attempt per account, scan and product: the same uniqueness the partial-free index keeps. */
  const checkoutIntentSlots = new Map<string, string>();
  /** One attempt per provider transaction, so two attempts can never claim one payment. */
  const checkoutIntentTransactions = new Map<string, string>();
  const checkoutEvents = new Map<string, StoredCheckoutEvent>();
  const intentSlotKey = (accountId: string, scanId: string, productCode: string) =>
    `${accountId}\n${scanId}\n${productCode}`;
  const eventKey = (provider: string, eventId: string) => `${provider}\n${eventId}`;
  function decodeIntent(record: StoredCheckoutIntent): CheckoutIntent {
    return checkoutIntentSchema.parse({
      ...record,
      createdAt: new Date(record.createdAt).toISOString(),
      updatedAt: new Date(record.updatedAt).toISOString(),
      expiresAt: new Date(record.expiresAt).toISOString(),
    });
  }
  /**
   * The decision for an attempt that already exists, mirroring the PostgreSQL adapter exactly.
   * Nothing that could hold a provider transaction is ever re-entered: a closed window is the only
   * state that is taken over, and an authorization that ran out of time becomes ambiguous.
   */
  function resolveIntent(record: StoredCheckoutIntent): CheckoutIntentOpenResult {
    if (record.status === "ready" || record.status === "completed")
      return { status: "reusable", intent: decodeIntent(record) };
    const live = record.expiresAt > clock();
    if (record.status === "pending" || record.status === "creating") {
      if (live) return { status: "in_progress" };
      if (record.status === "pending") return { status: "reserved", intent: decodeIntent(record) };
      record.status = "failed";
      record.errorCode = "ambiguous_creation";
      record.updatedAt = clock();
      return { status: "ambiguous", intent: decodeIntent(record) };
    }
    if (record.status === "failed" && record.errorCode === "ambiguous_creation")
      return { status: "ambiguous", intent: decodeIntent(record) };
    return { status: "reserved", intent: decodeIntent(record) };
  }
  const grantKey = (accountId: string, scanId: string, productCode: string) =>
    `${accountId}\n${scanId}\n${productCode}`;
  const referenceKey = (provider: string, externalReference: string) =>
    `${provider}\n${externalReference}`;
  /** The third state is derived here, never stored, and always against the injected clock. */
  function decodeEntitlement(record: StoredEntitlement): ReportEntitlement {
    const now = clock();
    return reportEntitlementSchema.parse({
      id: record.id,
      accountId: record.accountId,
      scanId: record.scanId,
      productCode: record.productCode,
      state:
        record.status === "revoked"
          ? "revoked"
          : record.expiresAt !== null && record.expiresAt <= now
            ? "expired"
            : "active",
      grantedAt: new Date(record.grantedAt).toISOString(),
      expiresAt: record.expiresAt === null ? null : new Date(record.expiresAt).toISOString(),
      revokedAt: record.revokedAt === null ? null : new Date(record.revokedAt).toISOString(),
      provider: record.provider,
      externalReference: record.externalReference,
      createdAt: new Date(record.createdAt).toISOString(),
      updatedAt: new Date(record.updatedAt).toISOString(),
    });
  }
  const counterKey = (scope: string, windowStart: number, key: string) =>
    `${scope}\n${windowStart}\n${key}`;
  /** Validates the pair and rebuilds the key from the parsed values, never from raw input. */
  function identityKey(identity: { provider: string; subject: string }): string {
    const parsed = externalIdentitySchema.parse(identity);
    return `${parsed.provider}\n${parsed.subject}`;
  }
  function owned(id: string, token: string) {
    const record = jobs.get(id);
    if (!record) return { status: "not_found" as const };
    if (record.job.status !== "running") return { status: "invalid_state" as const };
    if (record.token !== token || record.expires === undefined || record.expires <= clock())
      return { status: "ownership_lost" as const };
    return record;
  }
  function originOwned(originHash: string, token: string) {
    const entry = leases.get(originHash);
    if (!entry || entry.token !== token || entry.expires === undefined || entry.expires <= clock())
      return false;
    return true;
  }
  function mutate(
    id: string,
    token: string,
    mutation: Mutation,
    updatedAt: string,
  ): JobMutationResult {
    const record = owned(id, token);
    if ("status" in record) return record;
    const result = transition(record.job, mutation, updatedAt);
    if (result.status === "updated") {
      if (result.job.status === "running") record.job = result.job;
      else jobs.set(id, { job: result.job });
    }
    return structuredClone(result);
  }
  /** Terminal finalization releases the origin lease with the cooldown, atomically with the
   * terminal state; a stale or expired token releases nothing and nothing is persisted. */
  function finalize(
    id: string,
    token: string,
    originHash: string,
    mutation: Mutation,
    updatedAt: string,
  ): JobMutationResult {
    requireOriginHash(originHash);
    const record = owned(id, token);
    if ("status" in record) return record;
    if (!originOwned(originHash, token)) return { status: "ownership_lost" };
    const result = transition(record.job, mutation, updatedAt);
    if (result.status === "updated") {
      const entry = leases.get(originHash);
      const now = clock();
      leases.set(originHash, {
        nextAllowedAt: now + originLease.cooldownMs,
        releasedAt: now,
        acquiredAt: entry?.acquiredAt,
      });
      jobs.set(id, { job: result.job });
    }
    return structuredClone(result);
  }
  return {
    async createJob(input) {
      const job = managedScanJobSchema.parse(input);
      if (job.status !== "queued") throw new Error("Invalid repository operation");
      const previousId = job.idempotencyKey
        ? keys.get(`${job.clientScopeHash ?? ""}\n${job.idempotencyKey}`)
        : undefined;
      const previous = previousId ? jobs.get(previousId)?.job : undefined;
      // Replay and conflict resolve before any quota: only an actual creation consumes.
      if (previous)
        return canonicalSubmissionKey(previous) === canonicalSubmissionKey(job)
          ? { status: "existing", job: structuredClone(previous) }
          : { status: "conflict" };
      if (jobs.has(job.id)) throw new Error("Invalid repository operation");
      if (quotas.enabled) {
        const nowSeconds = Math.floor(clock() / 1000);
        const windowStart = windowStartOf(nowSeconds, quotas.limits.windowSeconds);
        const retryAfter = Math.max(1, windowStart + quotas.limits.windowSeconds - nowSeconds);
        let active = 0;
        for (const record of jobs.values())
          if (record.job.status === "queued" || record.job.status === "running") active++;
        if (active >= quotas.limits.globalActiveLimit)
          return {
            status: "rate_limited",
            retryAfterSeconds: quotas.limits.retryAfterSeconds,
          };
        if (job.clientScopeHash) {
          const count = counters.get(counterKey("client", windowStart, job.clientScopeHash)) ?? 0;
          if (count >= quotas.limits.clientPerWindow)
            return { status: "rate_limited", retryAfterSeconds: retryAfter };
        }
        const originKey = originKeySha256(job.request.url);
        const originCount = counters.get(counterKey("origin", windowStart, originKey)) ?? 0;
        if (originCount >= quotas.limits.originPerWindow)
          return { status: "rate_limited", retryAfterSeconds: retryAfter };
        jobs.set(job.id, { job });
        if (job.idempotencyKey)
          keys.set(`${job.clientScopeHash ?? ""}\n${job.idempotencyKey}`, job.id);
        // Quotas are consumed atomically with the creation, in the same synchronous section.
        if (job.clientScopeHash) {
          const key = counterKey("client", windowStart, job.clientScopeHash);
          counters.set(key, (counters.get(key) ?? 0) + 1);
        }
        const originEntry = counterKey("origin", windowStart, originKey);
        counters.set(originEntry, (counters.get(originEntry) ?? 0) + 1);
        // Bounded cleanup: only expired windows of the two keys touched by this creation.
        for (const key of [...counters.keys()]) {
          const [scope, startText, value] = key.split("\n");
          const start = Number(startText);
          if (
            start < windowStart &&
            ((scope === "client" && value === job.clientScopeHash) ||
              (scope === "origin" && value === originKey))
          )
            counters.delete(key);
        }
        return { status: "created", job: structuredClone(job) };
      }
      jobs.set(job.id, { job });
      if (job.idempotencyKey)
        keys.set(`${job.clientScopeHash ?? ""}\n${job.idempotencyKey}`, job.id);
      return { status: "created", job: structuredClone(job) };
    },
    async findJob(id) {
      return structuredClone(jobs.get(id)?.job ?? null);
    },
    async findByIdempotencyKey(clientScopeHash, key) {
      idempotencyKeySchema.parse(key);
      if (clientScopeHash != null) clientScopeHashSchema.parse(clientScopeHash);
      const id = keys.get(`${clientScopeHash ?? ""}\n${key}`);
      return structuredClone(id ? (jobs.get(id)?.job ?? null) : null);
    },
    async claimNext(claimedAt, token) {
      managedScanJobSchema.shape.updatedAt.parse(claimedAt);
      opaqueJobIdSchema.parse(token);
      if ([...jobs.values()].some((record) => record.token === token))
        throw new Error("Invalid repository operation");
      const now = clock();
      const candidates = [...jobs.values()]
        .filter(
          (record) =>
            record.job.status === "queued" ||
            (record.job.status === "running" &&
              record.expires !== undefined &&
              record.expires <= now),
        )
        .sort(
          (a, b) =>
            Date.parse(a.job.createdAt) - Date.parse(b.job.createdAt) ||
            (a.job.id < b.job.id ? -1 : a.job.id > b.job.id ? 1 : 0),
        );
      for (const record of candidates) {
        const originHash = originKeySha256(record.job.request.url);
        const entry = leases.get(originHash);
        const claimable =
          !entry ||
          (entry.token === undefined && now >= entry.nextAllowedAt) ||
          (entry.token !== undefined && entry.expires !== undefined && entry.expires <= now);
        if (!claimable) continue; // origin held or cooling down: next candidate
        if (Date.parse(claimedAt) < Date.parse(record.job.updatedAt))
          throw new Error("Invalid repository operation");
        record.job = managedScanJobSchema.parse({
          ...record.job,
          status: "running",
          phase: record.job.status === "queued" ? "validating_target" : record.job.phase,
          startedAt: record.job.startedAt ?? claimedAt,
          updatedAt: claimedAt,
          attempt: record.job.attempt + 1,
        });
        record.token = token;
        record.expires = now + leaseMs;
        leases.set(originHash, {
          token,
          jobId: record.job.id,
          acquiredAt: now,
          expires: now + originLease.leaseMs,
          nextAllowedAt: now,
        });
        return {
          job: structuredClone(record.job),
          token,
          leaseExpiresAt: new Date(record.expires).toISOString(),
          origin: {
            originHash,
            leaseExpiresAt: new Date(now + originLease.leaseMs).toISOString(),
          },
        };
      }
      return null;
    },
    async renewLease(id, token, originHash) {
      requireOriginHash(originHash);
      const record = owned(id, token);
      if ("status" in record) return record;
      if (!originOwned(originHash, token)) return { status: "ownership_lost" };
      const now = clock();
      record.expires = Math.max(record.expires ?? 0, now + leaseMs);
      const entry = leases.get(originHash);
      leases.set(originHash, {
        token,
        jobId: entry?.jobId,
        acquiredAt: entry?.acquiredAt,
        expires: Math.max(entry?.expires ?? 0, now + originLease.leaseMs),
        releasedAt: entry?.releasedAt,
        nextAllowedAt: entry?.nextAllowedAt ?? now,
      });
      return { status: "updated", job: structuredClone(record.job) };
    },
    async updatePhase(id, token, phase, updatedAt) {
      return mutate(id, token, { kind: "phase", phase }, updatedAt);
    },
    async completeJob(id, token, originHash, report, updatedAt) {
      return finalize(id, token, originHash, { kind: "complete", report }, updatedAt);
    },
    async failJob(id, token, originHash, error, updatedAt) {
      return finalize(id, token, originHash, { kind: "fail", error }, updatedAt);
    },
    async findReport(id) {
      return structuredClone(jobs.get(id)?.job.report ?? null);
    },
    async createOrResolveAccount(identity, accountId, createdAt) {
      const key = identityKey(identity);
      const parsedAccountId = accountIdSchema.parse(accountId);
      // Validation precedes any mutation, so an invalid timestamp cannot leave an account behind.
      const created = managedScanJobSchema.shape.updatedAt.parse(createdAt);
      const existing = identities.get(key);
      // Single-threaded between the read and the write: no interleaving is possible here.
      if (existing !== undefined)
        return structuredClone(
          accountResolutionSchema.parse({ status: "existing", accountId: existing }),
        );
      accounts.set(parsedAccountId, { createdAt: created });
      identities.set(key, parsedAccountId);
      return structuredClone(
        accountResolutionSchema.parse({ status: "created", accountId: parsedAccountId }),
      );
    },
    async findAccountId(identity) {
      const accountId = identities.get(identityKey(identity));
      return structuredClone(
        accountLookupSchema.parse(
          accountId === undefined ? { status: "not_found" } : { status: "found", accountId },
        ),
      );
    },
    async claimAnonymousScan(claim) {
      const id = opaqueJobIdSchema.parse(claim.scanId);
      const scope = clientScopeHashSchema.parse(claim.clientScopeHash);
      const accountId = accountIdSchema.parse(claim.accountId);
      // The account must already exist, exactly as the restrictive foreign key requires.
      if (!accounts.has(accountId)) throw new Error("Invalid repository operation");
      const record = jobs.get(id);
      const job = record?.job;
      // Only a scoped job is claimable: a legacy unscoped row has no anonymous owner to transfer.
      const scoped = job?.clientScopeHash === scope ? job : undefined;
      const unclaimed = scoped !== undefined && scoped.accountId === undefined;
      // A repeat by the owning account is idempotent; every other mismatch is a plain not_found.
      const replay = scoped !== undefined && scoped.accountId === accountId;
      if (!unclaimed && !replay)
        return structuredClone(scanClaimOutcomeSchema.parse({ status: "not_found" }));
      // Ownership only: the row keeps its request, state, report, quota and a running lease.
      if (unclaimed && record && scoped)
        jobs.set(id, { ...record, job: managedScanJobSchema.parse({ ...scoped, accountId }) });
      return structuredClone(scanClaimOutcomeSchema.parse({ status: "claimed" }));
    },
    async grantEntitlement(entitlementId, input) {
      const id = entitlementIdSchema.parse(entitlementId);
      const grant = entitlementGrantSchema.parse(input);
      const reference = grant.externalReference ?? null;
      const grantedAt = clock();
      const expiresAt = grant.expiresAt === undefined ? null : Date.parse(grant.expiresAt);
      if (expiresAt !== null && expiresAt <= grantedAt)
        throw new Error("Invalid repository operation");
      // Ownership is read before anything is written: a missing scan and somebody else's scan are
      // the same answer, so the existence of a foreign scan is never enumerable.
      const job = jobs.get(grant.scanId)?.job;
      if (!job || job.accountId !== grant.accountId || !accounts.has(grant.accountId))
        return structuredClone(entitlementGrantResultSchema.parse({ status: "not_found" }));
      if (reference !== null) {
        const clashId = entitlementReferences.get(referenceKey(grant.provider, reference));
        const clash = clashId === undefined ? undefined : entitlements.get(clashId);
        if (clash)
          return structuredClone(
            clash.accountId === grant.accountId &&
              clash.scanId === grant.scanId &&
              clash.productCode === grant.productCode
              ? entitlementGrantResultSchema.parse({
                  status: "existing",
                  entitlement: decodeEntitlement(clash),
                })
              : entitlementGrantResultSchema.parse({ status: "conflict" }),
          );
      }
      const existingId = entitlementGrants.get(
        grantKey(grant.accountId, grant.scanId, grant.productCode),
      );
      const existing = existingId === undefined ? undefined : entitlements.get(existingId);
      if (existing)
        return structuredClone(
          entitlementGrantResultSchema.parse({
            status: "existing",
            entitlement: decodeEntitlement(existing),
          }),
        );
      const record: StoredEntitlement = {
        id,
        accountId: grant.accountId,
        scanId: grant.scanId,
        productCode: grant.productCode,
        status: "active",
        grantedAt,
        expiresAt,
        revokedAt: null,
        provider: grant.provider,
        externalReference: reference,
        createdAt: grantedAt,
        updatedAt: grantedAt,
      };
      entitlements.set(id, record);
      entitlementGrants.set(grantKey(grant.accountId, grant.scanId, grant.productCode), id);
      if (reference !== null)
        entitlementReferences.set(referenceKey(grant.provider, reference), id);
      return structuredClone(
        entitlementGrantResultSchema.parse({
          status: "granted",
          entitlement: decodeEntitlement(record),
        }),
      );
    },
    async findEntitlement(accountId, scanId, productCode) {
      const account = accountIdSchema.parse(accountId);
      const scan = opaqueJobIdSchema.parse(scanId);
      const product = entitlementProductCodeSchema.parse(productCode);
      const foundId = entitlementGrants.get(grantKey(account, scan, product));
      const found = foundId === undefined ? undefined : entitlements.get(foundId);
      return found ? structuredClone(decodeEntitlement(found)) : null;
    },
    async revokeEntitlement(entitlementId) {
      const id = entitlementIdSchema.parse(entitlementId);
      const record = entitlements.get(id);
      if (!record)
        return structuredClone(entitlementRevokeResultSchema.parse({ status: "not_found" }));
      // Already revoked is idempotent and changes nothing; nothing can make a row active again.
      if (record.status === "active") {
        const now = clock();
        record.status = "revoked";
        record.revokedAt = now;
        record.updatedAt = Math.max(record.updatedAt, now);
      }
      return structuredClone(
        entitlementRevokeResultSchema.parse({
          status: "revoked",
          entitlement: decodeEntitlement(record),
        }),
      );
    },
    async openCheckoutIntent(draft) {
      const id = checkoutIntentIdSchema.parse(draft.id);
      const accountId = accountIdSchema.parse(draft.accountId);
      const scanId = opaqueJobIdSchema.parse(draft.scanId);
      const productCode = entitlementProductCodeSchema.parse(draft.productCode);
      const provider = checkoutIntentProviderSchema.parse(draft.provider);
      const attemptSeconds = checkoutAttemptSecondsSchema.parse(draft.attemptSeconds);
      const job = jobs.get(scanId)?.job;
      if (!job || job.accountId !== accountId) return { status: "not_found" };
      if (!SELLABLE_SCAN_STATUSES.includes(job.status)) return { status: "not_sellable" };
      const slot = checkoutIntentSlots.get(intentSlotKey(accountId, scanId, productCode));
      const existing = slot === undefined ? undefined : checkoutIntents.get(slot);
      if (existing) return structuredClone(resolveIntent(existing));
      const now = clock();
      const record: StoredCheckoutIntent = {
        id,
        accountId,
        scanId,
        productCode,
        provider,
        status: "pending",
        providerTransactionId: null,
        errorCode: null,
        createdAt: now,
        updatedAt: now,
        expiresAt: now + attemptSeconds * 1000,
      };
      checkoutIntents.set(id, record);
      checkoutIntentSlots.set(intentSlotKey(accountId, scanId, productCode), id);
      return { status: "reserved", intent: decodeIntent(record) };
    },
    async authorizeCheckoutIntent(id, attemptSeconds) {
      const intentId = checkoutIntentIdSchema.parse(id);
      const seconds = checkoutAttemptSecondsSchema.parse(attemptSeconds);
      const record = checkoutIntents.get(intentId);
      if (!record) return { status: "not_found" };
      const reentrant =
        record.status === "pending" ||
        record.status === "expired" ||
        (record.status === "failed" && record.errorCode === "provider_rejected");
      if (!reentrant) return { status: "invalid_state" };
      const now = clock();
      record.status = "creating";
      record.errorCode = null;
      record.updatedAt = now;
      record.expiresAt = now + seconds * 1000;
      return { status: "updated", intent: decodeIntent(record) };
    },
    async recordCheckoutIntentReady(id, providerTransactionId) {
      const intentId = checkoutIntentIdSchema.parse(id);
      const transactionId = paddleTransactionIdSchema.parse(providerTransactionId);
      const record = checkoutIntents.get(intentId);
      if (!record) return { status: "not_found" };
      // The unique index on the stored transaction: one payment can never be claimed twice.
      const claimed = checkoutIntentTransactions.get(referenceKey(record.provider, transactionId));
      if (record.status !== "creating" || (claimed !== undefined && claimed !== intentId))
        return { status: "invalid_state" };
      record.status = "ready";
      record.providerTransactionId = transactionId;
      record.updatedAt = clock();
      checkoutIntentTransactions.set(referenceKey(record.provider, transactionId), intentId);
      return { status: "updated", intent: decodeIntent(record) };
    },
    async failCheckoutIntent(id, code) {
      const intentId = checkoutIntentIdSchema.parse(id);
      const errorCode = checkoutIntentErrorCodeSchema.parse(code);
      const record = checkoutIntents.get(intentId);
      if (!record) return { status: "not_found" };
      if (record.status !== "creating") return { status: "invalid_state" };
      record.status = "failed";
      record.errorCode = errorCode;
      record.updatedAt = clock();
      return { status: "updated", intent: decodeIntent(record) };
    },
    async recordCheckoutNotification(event: CheckoutEvent, code: PaddleWebhookResultCode) {
      const stored = paddleStoredEventSchema.parse(event);
      const result = paddleWebhookResultCodeSchema.parse(code);
      const key = eventKey(stored.provider, stored.eventId);
      if (checkoutEvents.has(key)) return { status: "duplicate" };
      checkoutEvents.set(key, { status: "ignored", code: result });
      return { status: "recorded" };
    },
    async completeCheckoutFromWebhook(request) {
      const stored = paddleStoredEventSchema.parse(request.event);
      const transactionId = paddleTransactionIdSchema.parse(request.transactionId);
      const intentId = checkoutIntentIdSchema.parse(request.intentId);
      const productCode = entitlementProductCodeSchema.parse(request.productCode);
      const entitlementId = entitlementIdSchema.parse(request.entitlementId);
      const expiresAt =
        request.expiresAt === undefined || request.expiresAt === null
          ? null
          : Date.parse(checkoutInstantSchema.parse(request.expiresAt));
      if (expiresAt !== null && expiresAt <= Date.now())
        throw new Error("Invalid repository operation");
      const verdict =
        request.verdict.status === "grantable"
          ? ({ status: "grantable" } as const)
          : {
              status: "rejected" as const,
              code: paddleWebhookResultCodeSchema.parse(request.verdict.code),
            };
      const key = eventKey(stored.provider, stored.eventId);
      const seen = checkoutEvents.get(key);
      if (seen) return { status: "duplicate", code: seen.code };
      const settle = (code: PaddleWebhookResultCode): CheckoutCompletionResult => {
        checkoutEvents.set(key, { status: "ignored", code });
        return { status: "ignored", code };
      };
      if (verdict.status === "rejected") return settle(verdict.code);
      const record = checkoutIntents.get(intentId);
      if (!record) {
        const held = checkoutIntentTransactions.get(referenceKey(stored.provider, transactionId));
        return settle(held === undefined ? "unknown_transaction" : "intent_conflict");
      }
      if (record.provider !== stored.provider) return settle("intent_conflict");
      if (record.providerTransactionId === null) {
        // Nothing was stored for this attempt yet: while it may still be recording an answer the
        // event is not recorded either, so the provider's retry starts from a clean slate.
        return record.expiresAt > clock()
          ? { status: "deferred", code: "intent_not_grantable" }
          : settle("intent_not_grantable");
      }
      if (record.providerTransactionId !== transactionId) return settle("intent_conflict");
      if (record.productCode !== productCode) return settle("product_mismatch");
      // Ownership is re-read from the scan itself, never from what the attempt remembers.
      const job = jobs.get(record.scanId)?.job;
      if (!job || job.accountId !== record.accountId) return settle("product_mismatch");
      const byReference = entitlementReferences.get(referenceKey(stored.provider, transactionId));
      const referenced = byReference === undefined ? undefined : entitlements.get(byReference);
      const existingId = entitlementGrants.get(
        grantKey(record.accountId, record.scanId, record.productCode),
      );
      const existing =
        referenced ?? (existingId === undefined ? undefined : entitlements.get(existingId));
      let entitlement: ReportEntitlement;
      let granted = false;
      if (existing) {
        if (
          existing.accountId !== record.accountId ||
          existing.scanId !== record.scanId ||
          existing.productCode !== record.productCode
        )
          return settle("intent_conflict");
        entitlement = decodeEntitlement(existing);
      } else {
        const now = clock();
        const created: StoredEntitlement = {
          id: entitlementId,
          accountId: record.accountId,
          scanId: record.scanId,
          productCode: record.productCode,
          status: "active",
          grantedAt: now,
          expiresAt,
          revokedAt: null,
          provider: stored.provider,
          externalReference: transactionId,
          createdAt: now,
          updatedAt: now,
        };
        entitlements.set(entitlementId, created);
        entitlementGrants.set(
          grantKey(record.accountId, record.scanId, record.productCode),
          entitlementId,
        );
        entitlementReferences.set(referenceKey(stored.provider, transactionId), entitlementId);
        entitlement = decodeEntitlement(created);
        granted = true;
      }
      const code: PaddleWebhookResultCode = granted ? "granted" : "already_granted";
      // The attempt is finished by the entitlement, never the other way round.
      record.status = "completed";
      record.updatedAt = clock();
      checkoutEvents.set(key, { status: "processed", code });
      return granted
        ? { status: "granted", entitlement }
        : { status: "already_granted", entitlement };
    },
  };
}
