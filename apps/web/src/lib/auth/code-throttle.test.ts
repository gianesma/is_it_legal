import { describe, expect, it } from "vitest";
import { createMemoryCodeThrottle } from "./code-throttle";

const limits = { cooldownSeconds: 60, windowSeconds: 3600, maxPerWindow: 5 } as const;

describe("per-recipient code throttle", () => {
  it("allows the first delivery and denies the next one inside the cooldown", () => {
    const throttle = createMemoryCodeThrottle(limits);
    expect(throttle.consume("recipient-a", 0)).toEqual({ allowed: true, retryAfterSeconds: 0 });
    expect(throttle.consume("recipient-a", 30_000)).toEqual({
      allowed: false,
      retryAfterSeconds: 30,
    });
  });

  it("allows the next delivery once the cooldown has fully elapsed", () => {
    const throttle = createMemoryCodeThrottle(limits);
    throttle.consume("recipient-a", 0);
    expect(throttle.consume("recipient-a", 59_999).allowed).toBe(false);
    expect(throttle.consume("recipient-a", 60_000).allowed).toBe(true);
  });

  it("counts a denied attempt as nothing: it neither extends the cooldown nor the window", () => {
    const throttle = createMemoryCodeThrottle(limits);
    throttle.consume("recipient-a", 0);
    for (let attempt = 1; attempt <= 10; attempt++) throttle.consume("recipient-a", attempt * 1000);
    // Still measured from the single accepted delivery, so the budget stays five in the window.
    let allowed = 0;
    for (let index = 0; index < 10; index++) {
      if (throttle.consume("recipient-a", 60_000 + index * 60_000).allowed) allowed++;
    }
    expect(allowed).toBe(4);
  });

  it("denies over the window ceiling and reports the time left in the window", () => {
    const throttle = createMemoryCodeThrottle(limits);
    for (let index = 0; index < 5; index++) throttle.consume("recipient-a", index * 60_000);
    expect(throttle.consume("recipient-a", 5 * 60_000)).toEqual({
      allowed: false,
      retryAfterSeconds: 3300,
    });
    // The window is measured from the first accepted delivery and rolls over completely.
    expect(throttle.consume("recipient-a", 3_600_000).allowed).toBe(true);
  });

  it("keys every budget by recipient: one exhausted address never closes another", () => {
    const throttle = createMemoryCodeThrottle(limits);
    for (let index = 0; index < 5; index++) throttle.consume("recipient-a", index * 60_000);
    expect(throttle.consume("recipient-a", 5 * 60_000).allowed).toBe(false);
    expect(throttle.consume("recipient-b", 5 * 60_000)).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
    });
  });

  it("stays bounded: a flood of distinct keys drops the oldest buckets first", () => {
    const throttle = createMemoryCodeThrottle(limits, { maxEntries: 4 });
    for (let index = 0; index < 10; index++) throttle.consume(`recipient-${index}`, 0);
    // The most recent key is still inside its cooldown, while the oldest was already dropped.
    expect(throttle.consume("recipient-9", 1000).allowed).toBe(false);
    expect(throttle.consume("recipient-0", 1000).allowed).toBe(true);
  });
});

/** The same mechanism without a cooldown: the shape the per-origin budget is built with. */
const originLimits = { cooldownSeconds: 0, windowSeconds: 60, maxPerWindow: 2 } as const;

describe("per-origin budget", () => {
  it("counts a burst that arrives in one instant, one request at a time", () => {
    const throttle = createMemoryCodeThrottle(originLimits);
    // The first consume creates the bucket at exactly this instant. Its window must not be mistaken
    // for one that has just rolled over, or every later request would be counted as the first and
    // a ceiling of two would never refuse anything.
    expect(throttle.consume("origin-a", 0).allowed).toBe(true);
    expect(throttle.consume("origin-a", 0).allowed).toBe(true);
    expect(throttle.consume("origin-a", 0)).toEqual({ allowed: false, retryAfterSeconds: 60 });
  });

  it("rolls the window over and starts counting again", () => {
    const throttle = createMemoryCodeThrottle(originLimits);
    throttle.consume("origin-a", 0);
    throttle.consume("origin-a", 0);
    expect(throttle.consume("origin-a", 59_999).allowed).toBe(false);
    expect(throttle.consume("origin-a", 60_000).allowed).toBe(true);
  });

  it("gives every origin a budget of its own", () => {
    const throttle = createMemoryCodeThrottle(originLimits);
    throttle.consume("origin-a", 0);
    throttle.consume("origin-a", 0);
    expect(throttle.consume("origin-a", 0).allowed).toBe(false);
    expect(throttle.consume("origin-b", 0)).toEqual({ allowed: true, retryAfterSeconds: 0 });
  });
});
