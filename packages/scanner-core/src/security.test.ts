import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_SCAN_LIMITS,
  narrowScanLimits,
  validateDestination,
  validateRedirect,
} from "./security.js";

describe("DNS and redirect preflight (no network)", () => {
  it.each(
    [[], ["127.0.0.1"], ["8.8.8.8", "10.0.0.1"], ["8.8.8.8", "::1"], ["not-an-ip"]].map(
      (addresses) => ({ addresses }),
    ),
  )("rejects empty, private, mixed or invalid answers: $addresses", async ({ addresses }) => {
    await expect(
      validateDestination("https://example.com", async () => addresses),
    ).rejects.toThrow();
  });
  it("returns public addresses for future connection pinning", async () => {
    const result = await validateDestination("https://example.com", async () => [
      "8.8.8.8",
      "2606:4700:4700::1111",
    ]);
    expect(result.addresses).toHaveLength(2);
  });
  it("fails closed on resolver failures", async () => {
    await expect(
      validateDestination("https://example.com", async () => {
        throw new Error("DNS failed");
      }),
    ).rejects.toThrow("DNS failed");
  });
  it("does not resolve blocked literal IPs", async () => {
    const resolve = vi.fn();
    await expect(validateDestination("http://127.0.0.1", resolve)).rejects.toThrow();
    expect(resolve).not.toHaveBeenCalled();
  });
  it("rechecks DNS even on a same-host redirect, catching rebinding", async () => {
    const resolve = vi.fn().mockResolvedValueOnce(["8.8.8.8"]).mockResolvedValueOnce(["127.0.0.1"]);
    await validateDestination("https://example.com", resolve);
    await expect(validateRedirect("https://example.com", "/next", 0, resolve)).rejects.toThrow();
    expect(resolve).toHaveBeenCalledTimes(2);
  });
  it("blocks redirects to metadata and non-HTTP schemes", async () => {
    for (const location of [
      "http://169.254.169.254",
      "file:///etc/passwd",
      "//127.0.0.1",
      "http://example.com\\@localhost",
    ])
      await expect(
        validateRedirect("https://example.com", location, 0, async () => ["8.8.8.8"]),
      ).rejects.toThrow();
  });
  it("caps redirects before invoking DNS", async () => {
    const resolve = vi.fn();
    await expect(
      validateRedirect("https://example.com", "/next", DEFAULT_SCAN_LIMITS.maxRedirects, resolve),
    ).rejects.toThrow("Redirect limit");
    expect(resolve).not.toHaveBeenCalled();
  });
});

describe("narrowing-only scan limits", () => {
  it("returns the frozen defaults when no limits are supplied", () => {
    expect(narrowScanLimits(undefined)).toBe(DEFAULT_SCAN_LIMITS);
  });
  it("accepts only positive integers at most the published default", () => {
    expect(narrowScanLimits({ maxPages: 3, maxRequests: 10, scanTimeoutMs: 30_000 })).toMatchObject(
      { maxPages: 3, maxRequests: 10, scanTimeoutMs: 30_000 },
    );
    for (const invalid of [
      { maxPages: 11 },
      { maxRequests: 51 },
      { maxResponseBytes: 0 },
      { scanTimeoutMs: -1 },
      { maxPages: 1.5 },
      { unknown: 1 },
      null,
      "limits",
      [3],
    ])
      expect(() => narrowScanLimits(invalid)).toThrow("Invalid scan limits");
  });
  it("never returns a budget larger than the published default", () => {
    const narrowed = narrowScanLimits({ maxResponseBytes: 1 });
    expect(narrowed.maxResponseBytes).toBe(1);
    expect(narrowed.maxTotalResponseBytes).toBe(DEFAULT_SCAN_LIMITS.maxTotalResponseBytes);
    expect(narrowed).not.toBe(DEFAULT_SCAN_LIMITS);
  });
});
