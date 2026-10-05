import { describe, expect, it, vi } from "vitest";
import { createScanReadinessCheck } from "./readiness";
import { healthResponse } from "./health";

describe("web readiness", () => {
  it("is ready without any database probe when the scan API is disabled", async () => {
    const checkDatabase = vi.fn(async () => true);
    const check = createScanReadinessCheck({
      env: () => ({}),
      checkDatabase,
    });
    expect(await check()).toBe(true);
    expect(checkDatabase).not.toHaveBeenCalled();
  });
  it("is unavailable on invalid configuration without probing the database", async () => {
    const checkDatabase = vi.fn(async () => true);
    const check = createScanReadinessCheck({
      env: () => ({ SCAN_API_ENABLED: "yes" }),
      checkDatabase,
    });
    expect(await check()).toBe(false);
    expect(checkDatabase).not.toHaveBeenCalled();
  });
  it("refuses, fail-closed, a production API without rate limiting", async () => {
    const checkDatabase = vi.fn(async () => true);
    const check = createScanReadinessCheck({
      env: () => ({
        NODE_ENV: "production",
        SCAN_API_ENABLED: "true",
        SCAN_RATE_LIMIT_ENABLED: "false",
      }),
      checkDatabase,
    });
    expect(await check()).toBe(false);
    expect(checkDatabase).not.toHaveBeenCalled();
  });
  it("probes the shared pool for a production API with rate limiting enabled", async () => {
    const checkDatabase = vi.fn(async () => true);
    const check = createScanReadinessCheck({
      env: () => ({
        NODE_ENV: "production",
        SCAN_API_ENABLED: "true",
        SCAN_RATE_LIMIT_ENABLED: "true",
      }),
      checkDatabase,
    });
    expect(await check()).toBe(true);
    expect(checkDatabase).toHaveBeenCalledOnce();
  });
  it("follows the database probe when enabled and recovers on retry", async () => {
    const probe = vi.fn();
    probe.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const check = createScanReadinessCheck({
      env: () => ({ SCAN_API_ENABLED: "true" }),
      checkDatabase: probe,
    });
    expect(await check()).toBe(false);
    expect(await check()).toBe(true);
    expect(probe).toHaveBeenCalledTimes(2);
  });
  it("fails closed on the bounded timeout", async () => {
    let timer: (() => void) | undefined;
    const never = new Promise<boolean>((resolve) => {
      timer = () => resolve(true);
    });
    const check = createScanReadinessCheck({
      env: () => ({ SCAN_API_ENABLED: "true" }),
      checkDatabase: () => never,
      timeoutMs: 20,
    });
    expect(await check()).toBe(false);
    timer?.();
  });
  it("returns the minimal response contract with no cookie and no detail", async () => {
    for (const [ok, status] of [
      [true, 200],
      [false, 503],
    ] as const) {
      const response = healthResponse(ok);
      expect(response.status).toBe(status);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("Set-Cookie")).toBeNull();
      expect(response.headers.get("Content-Type")).toBe("application/json");
      expect(await response.json()).toEqual({ status: ok ? "ok" : "unavailable" });
    }
  });
});
