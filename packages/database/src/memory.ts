import {
  managedScanJobSchema,
  canonicalSubmissionKey,
  clientScopeHashSchema,
  opaqueJobIdSchema,
  idempotencyKeySchema,
  scanLeaseDurationSchema,
} from "@site-compliance/shared";
import type { ManagedScanJob } from "@site-compliance/shared";
import type { ScanRepository, JobMutationResult } from "./index.js";
import { transition } from "./transitions.js";
import type { Mutation } from "./transitions.js";
import { originKeySha256, parseScanQuotaConfig, windowStartOf } from "./quotas.js";
import type { ScanQuotaConfig } from "./quotas.js";

/** Atomic only within this instance/event loop; clock injection keeps lease tests offline. */
export function createMemoryScanRepository(
  options: { clock?: () => number; leaseMs?: number; quotas?: ScanQuotaConfig } = {},
): ScanRepository {
  const clock = options.clock ?? Date.now;
  const leaseMs = scanLeaseDurationSchema.parse(options.leaseMs);
  const quotas = parseScanQuotaConfig(options.quotas);
  const jobs = new Map<string, { job: ManagedScanJob; token?: string; expires?: number }>();
  const keys = new Map<string, string>();
  const counters = new Map<string, number>();
  const counterKey = (scope: string, windowStart: number, key: string) =>
    `${scope}\n${windowStart}\n${key}`;
  function owned(id: string, token: string) {
    const record = jobs.get(id);
    if (!record) return { status: "not_found" as const };
    if (record.job.status !== "running") return { status: "invalid_state" as const };
    if (record.token !== token || record.expires === undefined || record.expires <= clock())
      return { status: "ownership_lost" as const };
    return record;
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
      const record = [...jobs.values()]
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
        )[0];
      if (!record) return null;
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
      return {
        job: structuredClone(record.job),
        token,
        leaseExpiresAt: new Date(record.expires).toISOString(),
      };
    },
    async renewLease(id, token) {
      const record = owned(id, token);
      if ("status" in record) return record;
      record.expires = Math.max(record.expires ?? 0, clock() + leaseMs);
      return { status: "updated", job: structuredClone(record.job) };
    },
    async updatePhase(id, token, phase, updatedAt) {
      return mutate(id, token, { kind: "phase", phase }, updatedAt);
    },
    async completeJob(id, token, report, updatedAt) {
      return mutate(id, token, { kind: "complete", report }, updatedAt);
    },
    async failJob(id, token, error, updatedAt) {
      return mutate(id, token, { kind: "fail", error }, updatedAt);
    },
    async findReport(id) {
      return structuredClone(jobs.get(id)?.job.report ?? null);
    },
  };
}
