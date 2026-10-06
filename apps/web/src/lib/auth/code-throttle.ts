/**
 * Per-recipient budget for one-time codes: a minimum interval between two deliveries to the same
 * address and a ceiling inside a rolling window. It is the only authentication limit keyed by
 * something the caller cannot choose freely, so it is what actually protects a mailbox; the
 * address itself never reaches this module, only a non-reversible identifier derived from it.
 *
 * The state is in-process and therefore per instance: with several processes the budget is
 * effectively multiplied, which is documented as a residual limitation rather than hidden. No
 * counter is ever persisted, so no address is written anywhere by this protection.
 */

export interface CodeThrottleLimits {
  /** Minimum interval between two consumed deliveries for the same key. */
  readonly cooldownSeconds: number;
  /** Rolling window of the ceiling below. */
  readonly windowSeconds: number;
  /** Deliveries allowed for one key inside one window. */
  readonly maxPerWindow: number;
}

export interface CodeThrottleDecision {
  readonly allowed: boolean;
  /** Whole seconds until the caller may retry: 0 when allowed, never below 1 when denied. */
  readonly retryAfterSeconds: number;
}

export interface CodeThrottle {
  /** Consumes one delivery for `key`; a denied call consumes nothing. */
  consume(key: string, nowMs: number): CodeThrottleDecision;
}

/** Distinct keys kept at most; a sweep drops the ones whose window and cooldown have passed. */
const MAX_ENTRIES = 4096;

interface Bucket {
  windowStartMs: number;
  count: number;
  lastConsumedMs: number;
}

/**
 * Bounded, deterministic throttle with an injected clock: every decision is a pure function of the
 * key, the instant and the state, so a test can advance time instead of waiting for it.
 */
export function createMemoryCodeThrottle(
  limits: CodeThrottleLimits,
  options: { readonly maxEntries?: number } = {},
): CodeThrottle {
  const windowMs = limits.windowSeconds * 1000;
  const cooldownMs = limits.cooldownSeconds * 1000;
  const maxEntries = options.maxEntries ?? MAX_ENTRIES;
  const buckets = new Map<string, Bucket>();

  /** Drops expired entries in insertion order, so a flood of distinct keys cannot grow forever. */
  function sweep(nowMs: number): void {
    for (const [key, bucket] of buckets) {
      const windowEnded = nowMs - bucket.windowStartMs >= windowMs;
      const cooldownEnded = nowMs - bucket.lastConsumedMs >= cooldownMs;
      if (windowEnded && cooldownEnded) buckets.delete(key);
      if (buckets.size <= maxEntries) return;
    }
    // Still full of live entries: the oldest insertion is dropped, never the newest decision.
    while (buckets.size > maxEntries) {
      const oldest = buckets.keys().next();
      if (oldest.done) break;
      buckets.delete(oldest.value);
    }
  }

  function deny(retryAfterMs: number): CodeThrottleDecision {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
  }

  return {
    consume(key: string, nowMs: number): CodeThrottleDecision {
      if (buckets.size >= maxEntries) sweep(nowMs);
      const existing = buckets.get(key);
      if (existing === undefined) {
        buckets.set(key, { windowStartMs: nowMs, count: 1, lastConsumedMs: nowMs });
        return { allowed: true, retryAfterSeconds: 0 };
      }
      // The cooldown is measured from the last accepted delivery, so a denied attempt neither
      // extends it nor consumes part of the window.
      const sinceLast = nowMs - existing.lastConsumedMs;
      if (sinceLast < cooldownMs) return deny(cooldownMs - sinceLast);
      // A window that has ended starts again now; one that is still open keeps its own start and its
      // own count. The test is the elapsed time, never an equality between the two instants: a
      // bucket created at this very instant would otherwise look like a bucket that just rolled
      // over, and the second request of a burst would be counted as the first.
      const rolledOver = nowMs - existing.windowStartMs >= windowMs;
      const windowStartMs = rolledOver ? nowMs : existing.windowStartMs;
      const count = rolledOver ? 0 : existing.count;
      if (count >= limits.maxPerWindow) return deny(existing.windowStartMs + windowMs - nowMs);
      buckets.set(key, { windowStartMs, count: count + 1, lastConsumedMs: nowMs });
      return { allowed: true, retryAfterSeconds: 0 };
    },
  };
}
