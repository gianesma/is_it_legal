import { describe, expect, it } from "vitest";
import { createOriginPacer } from "./pacing.js";

describe("per-origin pacing", () => {
  it("waits the remaining interval between requests to the same origin only", async () => {
    let now = 1_000_000;
    const sleeps: number[] = [];
    const pacer = createOriginPacer({
      minIntervalMs: 1000,
      clock: () => now,
      sleep: async (ms) => {
        sleeps.push(ms);
        now += ms;
      },
    });
    const signal = new AbortController().signal;
    await pacer.wait("https://a.example", signal);
    expect(sleeps).toEqual([]);
    now += 250;
    await pacer.wait("https://a.example", signal);
    expect(sleeps).toEqual([750]);
    // A different origin is independent.
    await pacer.wait("https://b.example", signal);
    expect(sleeps).toEqual([750]);
  });
  it("aborts the wait through the signal", async () => {
    const pacer = createOriginPacer({
      minIntervalMs: 5000,
      clock: () => 0,
      sleep: (_ms, signal) =>
        new Promise((_, reject) =>
          signal.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            {
              once: true,
            },
          ),
        ),
    });
    const controller = new AbortController();
    await pacer.wait("https://a.example", controller.signal);
    const pending = pacer.wait("https://a.example", controller.signal);
    controller.abort();
    await expect(pending).rejects.toThrow("Aborted");
  });
  it("is a no-op with interval zero and rejects invalid configuration", () => {
    const signal = new AbortController().signal;
    const pacer = createOriginPacer({ minIntervalMs: 0 });
    expect(pacer.wait("https://a.example", signal)).resolves.toBeUndefined();
    expect(() => createOriginPacer({ minIntervalMs: -1 })).toThrow("Invalid pacing interval");
  });
});
