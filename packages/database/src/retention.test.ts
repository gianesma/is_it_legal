import { describe, expect, it } from "vitest";
import { parseScanRetentionConfig } from "./retention.js";
import type { ScanRetentionConfig } from "./retention.js";

const base: ScanRetentionConfig = {
  unpaidReportDays: 7,
  failedDays: 7,
  entitlementDays: 365,
  quotaWindowSeconds: 3600,
  quotaMarginSeconds: 3600,
  originLeaseDays: 30,
  batchSize: 100,
  maxBatches: 10,
  dryRun: false,
};

describe("retention configuration validation", () => {
  it("accepts the conservative defaults unchanged", () => {
    expect(parseScanRetentionConfig(base)).toEqual(base);
  });
  it("keeps the 7-day free window as the validated policy value", () => {
    // The commercial policy replaced the old 30-day completed|partial window with a 7-day free
    // window; the environment default that feeds this field is locked in the shared env tests.
    expect(parseScanRetentionConfig(base).unpaidReportDays).toBe(7);
  });
  it("fails closed on invalid values", () => {
    for (const invalid of [
      { ...base, unpaidReportDays: 0 },
      { ...base, unpaidReportDays: 3651 },
      { ...base, failedDays: 1.5 },
      { ...base, entitlementDays: 0 },
      { ...base, entitlementDays: 3651 },
      { ...base, quotaWindowSeconds: 59 },
      { ...base, quotaMarginSeconds: 86401 },
      { ...base, originLeaseDays: 0 },
      { ...base, originLeaseDays: 3651 },
      { ...base, batchSize: 0 },
      { ...base, maxBatches: 101 },
    ])
      expect(() => parseScanRetentionConfig(invalid)).toThrow("Invalid retention configuration");
  });
});
