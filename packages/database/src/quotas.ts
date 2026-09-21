import { createHash } from "node:crypto";
import { parsePublicHttpUrl } from "@site-compliance/shared";

export interface ScanQuotaLimits {
  windowSeconds: number;
  clientPerWindow: number;
  originPerWindow: number;
  globalActiveLimit: number;
  /** Retry-After for the queue-depth limit only; window quotas compute the window remainder. */
  retryAfterSeconds: number;
}

export interface ScanQuotaConfig {
  enabled: boolean;
  limits: ScanQuotaLimits;
}

export const DEFAULT_SCAN_QUOTA_LIMITS: ScanQuotaLimits = Object.freeze({
  windowSeconds: 3600,
  clientPerWindow: 5,
  originPerWindow: 20,
  globalActiveLimit: 100,
  retryAfterSeconds: 60,
});

/** Conservative bounds only; an invalid configuration always fails closed, never open. */
const BOUNDS = Object.freeze({
  windowSeconds: [60, 86400],
  clientPerWindow: [1, 1000],
  originPerWindow: [1, 10000],
  globalActiveLimit: [1, 10000],
  retryAfterSeconds: [1, 3600],
} as const);

export function parseScanQuotaConfig(input: unknown): ScanQuotaConfig {
  if (input === undefined) return { enabled: false, limits: DEFAULT_SCAN_QUOTA_LIMITS };
  if (input === null || typeof input !== "object" || Array.isArray(input))
    throw new Error("Invalid scan quota configuration");
  const source = input as { enabled?: unknown; limits?: Record<string, unknown> };
  if (typeof source.enabled !== "boolean") throw new Error("Invalid scan quota configuration");
  const limits: Record<string, number> = { ...DEFAULT_SCAN_QUOTA_LIMITS };
  for (const entry of Object.entries(source.limits ?? {})) {
    const [key, value] = entry;
    const bounds = BOUNDS[key as keyof typeof BOUNDS];
    if (
      bounds === undefined ||
      !Number.isInteger(value) ||
      (value as number) < bounds[0] ||
      (value as number) > bounds[1]
    )
      throw new Error("Invalid scan quota configuration");
    limits[key] = value as number;
  }
  return { enabled: source.enabled, limits: limits as unknown as ScanQuotaLimits };
}

/** Fixed windows aligned to the epoch; one counter row per (scope, window, key). */
export function windowStartOf(nowSeconds: number, windowSeconds: number): number {
  return Math.floor(nowSeconds / windowSeconds) * windowSeconds;
}

/**
 * Canonical origin before hashing, with the same URL utilities used everywhere else:
 * scheme, lowercase host and default port normalization come from parsePublicHttpUrl.
 * Only the SHA-256 hex digest is ever persisted, never the origin itself.
 */
export function originKeySha256(requestUrl: string): string {
  const origin = new URL(parsePublicHttpUrl(requestUrl)).origin;
  return createHash("sha256").update(origin, "utf8").digest("hex");
}
