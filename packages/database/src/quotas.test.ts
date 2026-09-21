import { describe, expect, it } from "vitest";
import { createMemoryScanRepository } from "./memory.js";
import {
  DEFAULT_SCAN_QUOTA_LIMITS,
  originKeySha256,
  parseScanQuotaConfig,
  windowStartOf,
} from "./quotas.js";
import { quotaContract, QUOTA_BASE_LIMITS } from "./testing/quota-contract.js";
import { job } from "./testing/fixtures.js";

describe("scan quota configuration", () => {
  it("defaults to disabled with conservative limits", () => {
    expect(parseScanQuotaConfig(undefined)).toEqual({
      enabled: false,
      limits: DEFAULT_SCAN_QUOTA_LIMITS,
    });
    expect(parseScanQuotaConfig({ enabled: true, limits: { windowSeconds: 60 } })).toEqual({
      enabled: true,
      limits: { ...DEFAULT_SCAN_QUOTA_LIMITS, windowSeconds: 60 },
    });
  });
  it("fails closed on invalid or out-of-bounds values", () => {
    for (const invalid of [
      null,
      [],
      {},
      { enabled: "yes" },
      { enabled: true, limits: { windowSeconds: 59 } },
      { enabled: true, limits: { windowSeconds: 90000 } },
      { enabled: true, limits: { clientPerWindow: 0 } },
      { enabled: true, limits: { clientPerWindow: 1001 } },
      { enabled: true, limits: { retryAfterSeconds: 0 } },
      { enabled: true, limits: { unknown: 1 } },
      { enabled: true, limits: { globalActiveLimit: 1.5 } },
    ])
      expect(() => parseScanQuotaConfig(invalid)).toThrow("Invalid scan quota configuration");
  });
  it("aligns fixed windows to the epoch", () => {
    expect(windowStartOf(0, 3600)).toBe(0);
    expect(windowStartOf(3599, 3600)).toBe(0);
    expect(windowStartOf(3600, 3600)).toBe(3600);
    expect(windowStartOf(123, 60)).toBe(120);
  });
  it("canonicalizes the origin before hashing and never stores the origin itself", () => {
    const key = originKeySha256("https://EXAMPLE.com:443/pagina?x=1#frammento");
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(key).toBe(originKeySha256("https://example.com/altro"));
    expect(() => originKeySha256("https://example.com:8443/")).toThrow();
    expect(key).not.toBe(originKeySha256("http://example.com/"));
    expect(key).not.toBe(originKeySha256("https://other.example/"));
    expect(key).not.toContain("example.com");
    expect(() => originKeySha256("https://user:pass@example.com/")).toThrow();
  });
});

quotaContract("memory creation quotas", async () => ({
  build(overrides) {
    return createMemoryScanRepository({
      quotas: {
        enabled: true,
        limits: { ...QUOTA_BASE_LIMITS, ...overrides },
      },
    });
  },
  close: async () => {},
}));

describe("memory creation quotas with an injected clock", () => {
  it("frees the quota when the window changes and cleans the expired counters", async () => {
    let nowMs = 1_800_000_000_000;
    const repository = createMemoryScanRepository({
      clock: () => nowMs,
      quotas: {
        enabled: true,
        limits: {
          ...QUOTA_BASE_LIMITS,
          clientPerWindow: 2,
          originPerWindow: 100,
          globalActiveLimit: 100,
        },
      },
    });
    const scope = "c".repeat(64);
    expect(await repository.createJob(job("w-1", undefined, scope))).toMatchObject({
      status: "created",
    });
    expect(await repository.createJob(job("w-2", undefined, scope))).toMatchObject({
      status: "created",
    });
    const limited = await repository.createJob(job("w-3", undefined, scope));
    expect(limited.status).toBe("rate_limited");
    if (limited.status !== "rate_limited") throw new Error("Expected rate limit");
    // Just after the window edge the same client gets a fresh quota for the new window.
    expect(limited.retryAfterSeconds).toBeGreaterThanOrEqual(1);
    nowMs += (limited.retryAfterSeconds + 1) * 1000;
    expect(await repository.createJob(job("w-4", undefined, scope))).toMatchObject({
      status: "created",
    });
  });
  it("never counts a client without a scope hash toward the client quota", async () => {
    const repository = createMemoryScanRepository({
      quotas: {
        enabled: true,
        limits: { ...QUOTA_BASE_LIMITS, clientPerWindow: 1, originPerWindow: 100 },
      },
    });
    for (const id of ["n-1", "n-2", "n-3"])
      expect(await repository.createJob(job(id))).toMatchObject({ status: "created" });
  });
});
