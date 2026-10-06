import {
  accountIdSchema,
  accountLookupSchema,
  accountResolutionSchema,
  externalIdentitySchema,
  managedScanJobSchema,
  canonicalSubmissionKey,
  clientScopeHashSchema,
  opaqueJobIdSchema,
  idempotencyKeySchema,
  scanClaimOutcomeSchema,
  scanLeaseDurationSchema,
} from "@site-compliance/shared";
import type { ManagedScanJob } from "@site-compliance/shared";
import type { ScanRepository, JobMutationResult } from "./index.js";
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
  };
}
