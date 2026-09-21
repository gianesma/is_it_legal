import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { publicScanError } from "@site-compliance/shared";
import type { ScanRepository } from "../index.js";
import type { ScanQuotaLimits } from "../quotas.js";
import { job, time } from "./fixtures.js";

export interface QuotaHarnessFactory {
  /** Fresh quota-enabled repository with the requested (validated) limits. */
  build(overrides?: Partial<ScanQuotaLimits>): ScanRepository;
  close(): Promise<void>;
}

export const QUOTA_BASE_LIMITS: ScanQuotaLimits = {
  windowSeconds: 60,
  clientPerWindow: 3,
  originPerWindow: 2,
  globalActiveLimit: 50,
  retryAfterSeconds: 60,
};

const scopeA = "a".repeat(64);
const scopeB = "b".repeat(64);
const originB = (id: string) => ({
  ...job(id, undefined, scopeB),
  request: { ...job().request, url: "https://origin-b.example/pagina" },
});

/**
 * Shared creation-quota behavior, exercised identically by the memory adapter and the
 * PostgreSQL adapter. Every repository here has quotas enabled; disabled behavior stays
 * covered by the base repository contract.
 */
export function quotaContract(name: string, setup: () => Promise<QuotaHarnessFactory>) {
  describe(name, () => {
    let factory: QuotaHarnessFactory;
    beforeEach(async () => {
      factory = await setup();
    });
    afterEach(async () => {
      await factory?.close();
    });
    it("rate-limits the client quota with an integer Retry-After and reveals nothing else", async () => {
      const repository = factory.build({
        clientPerWindow: 3,
        originPerWindow: 100,
        globalActiveLimit: 100,
      });
      for (const id of ["c-1", "c-2", "c-3"])
        expect(await repository.createJob(job(id, undefined, scopeA))).toMatchObject({
          status: "created",
        });
      const limited = await repository.createJob(job("c-4", undefined, scopeA));
      if (limited.status !== "rate_limited") throw new Error("Expected rate limit");
      expect(Object.keys(limited).sort()).toEqual(["retryAfterSeconds", "status"]);
      expect(limited).toMatchObject({
        status: "rate_limited",
        retryAfterSeconds: expect.any(Number),
      });
      expect(limited.retryAfterSeconds).toBeGreaterThanOrEqual(1);
      expect(limited.retryAfterSeconds).toBeLessThanOrEqual(QUOTA_BASE_LIMITS.windowSeconds);
    });
    it("never consumes quota on idempotent replay or on a 409 conflict", async () => {
      const repository = factory.build({
        clientPerWindow: 2,
        originPerWindow: 100,
        globalActiveLimit: 100,
      });
      expect(await repository.createJob(job("r-1", "k-1", scopeA))).toMatchObject({
        status: "created",
      });
      expect(await repository.createJob(job("r-1-replay", "k-1", scopeA))).toMatchObject({
        status: "existing",
      });
      expect(await repository.createJob(job("r-2", "k-2", scopeA))).toMatchObject({
        status: "created",
      });
      expect(
        await repository.createJob({ ...job("conflict", "k-2", scopeA), catalogVersion: "1.0.0" }),
      ).toEqual({ status: "conflict" });
      // Only two creations consumed quota: replay and conflict were free.
      expect((await repository.createJob(job("r-3", "k-3", scopeA))).status).toBe("rate_limited");
    });
    it("counts different clients and a shared origin independently", async () => {
      const repository = factory.build({
        clientPerWindow: 3,
        originPerWindow: 5,
        globalActiveLimit: 100,
      });
      for (const id of ["a-1", "a-2", "a-3"])
        expect(await repository.createJob(job(id, undefined, scopeA))).toMatchObject({
          status: "created",
        });
      expect((await repository.createJob(job("a-4", undefined, scopeA))).status).toBe(
        "rate_limited",
      );
      // A different client is not blocked by the first client's quota, only by the origin one.
      expect(await repository.createJob(job("b-1", undefined, scopeB))).toMatchObject({
        status: "created",
      });
      expect(await repository.createJob(job("b-2", undefined, scopeB))).toMatchObject({
        status: "created",
      });
      expect((await repository.createJob(job("b-3", undefined, scopeB))).status).toBe(
        "rate_limited",
      );
    });
    it("counts the canonical origin, shared by path variants and distinct per origin", async () => {
      const repository = factory.build({
        clientPerWindow: 100,
        originPerWindow: 2,
        globalActiveLimit: 100,
      });
      const variant = (id: string, path: string) => ({
        ...job(id, undefined, scopeA),
        request: { ...job().request, url: `https://example.com${path}` },
      });
      expect(await repository.createJob(variant("v-1", "/uno"))).toMatchObject({
        status: "created",
      });
      expect(await repository.createJob(variant("v-2", "/due"))).toMatchObject({
        status: "created",
      });
      expect((await repository.createJob(variant("v-3", "/tre"))).status).toBe("rate_limited");
      expect(await repository.createJob(originB("o-1"))).toMatchObject({ status: "created" });
      expect(await repository.createJob(originB("o-2"))).toMatchObject({ status: "created" });
      expect((await repository.createJob(originB("o-3"))).status).toBe("rate_limited");
    });
    it("caps the global queued|running depth and releases capacity on terminal states", async () => {
      const repository = factory.build({
        clientPerWindow: 100,
        originPerWindow: 100,
        globalActiveLimit: 2,
      });
      expect(await repository.createJob(job("g-1", undefined, scopeA))).toMatchObject({
        status: "created",
      });
      expect(await repository.createJob(job("g-2", undefined, scopeB))).toMatchObject({
        status: "created",
      });
      const limited = await repository.createJob(job("g-3", undefined, scopeA));
      expect(limited).toEqual({
        status: "rate_limited",
        retryAfterSeconds: QUOTA_BASE_LIMITS.retryAfterSeconds,
      });
      const claim = await repository.claimNext(time, "quota-owner");
      if (!claim) throw new Error("Missing claim");
      expect(
        await repository.failJob(
          claim.job.id,
          "quota-owner",
          claim.origin.originHash,
          publicScanError("timeout", "validating_target"),
          time,
        ),
      ).toMatchObject({ status: "updated" });
      expect(await repository.createJob(job("g-4", undefined, scopeA))).toMatchObject({
        status: "created",
      });
    });
    it("never creates more jobs than the limit under a concurrent burst", async () => {
      const repository = factory.build({
        clientPerWindow: 100,
        originPerWindow: 3,
        globalActiveLimit: 100,
      });
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, index) =>
          repository.createJob(
            job(`burst-${index}`, undefined, `${(index % 2 ? "b" : "a").repeat(64)}`),
          ),
        ),
      );
      expect(results.filter((item) => item.status === "created")).toHaveLength(3);
      expect(results.filter((item) => item.status === "rate_limited")).toHaveLength(5);
      expect(results.filter((item) => item.status === "conflict")).toHaveLength(0);
    });
  });
}
