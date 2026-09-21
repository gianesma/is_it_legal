import { describe, expect, it } from "vitest";
import { parseScanRetentionConfig } from "./retention.js";
import type { ScanRetentionConfig } from "./retention.js";

const base: ScanRetentionConfig = {
  completedDays: 30,
  failedDays: 7,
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
  it("fails closed on invalid values", () => {
    for (const invalid of [
      { ...base, completedDays: 0 },
      { ...base, completedDays: 3651 },
      { ...base, failedDays: 1.5 },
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
