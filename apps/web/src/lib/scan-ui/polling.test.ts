import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_POLL_BUDGET_MS,
  DEFAULT_POLL_SCHEDULE,
  nextPollDelayMs,
  watchScan,
} from "./polling";
import type { PollSchedule } from "./polling";

const fast: PollSchedule = { maxAttempts: 3, initialDelayMs: 1, maxDelayMs: 1 };

describe("nextPollDelayMs", () => {
  it("grows exponentially and then caps", () => {
    expect(nextPollDelayMs(1)).toBe(800);
    expect(nextPollDelayMs(2)).toBe(1600);
    expect(nextPollDelayMs(3)).toBe(3200);
    expect(nextPollDelayMs(4)).toBe(5000);
    expect(nextPollDelayMs(9)).toBe(5000);
    expect(nextPollDelayMs(1, DEFAULT_POLL_SCHEDULE)).toBe(800);
  });

  it("keeps a budget of at least 120 seconds with the default schedule", () => {
    let total = 0;
    for (let attempt = 1; attempt <= DEFAULT_POLL_SCHEDULE.maxAttempts; attempt++)
      total += nextPollDelayMs(attempt);
    expect(total).toBeGreaterThanOrEqual(DEFAULT_POLL_BUDGET_MS);
  });
});

describe("watchScan", () => {
  it("stops on the first terminal resource", async () => {
    const poll = vi.fn(async () => "done");
    const onUpdate = vi.fn();
    const outcome = await watchScan(poll, () => true, {
      signal: new AbortController().signal,
      onUpdate,
    });
    expect(outcome).toEqual({ kind: "terminal", resource: "done" });
    expect(poll).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith("done");
  });

  it("reports a vanished resource as not found", async () => {
    const poll = vi.fn(async () => null);
    const outcome = await watchScan(poll, () => false, { signal: new AbortController().signal });
    expect(outcome).toEqual({ kind: "not_found" });
  });

  it("gives up after the bounded number of attempts", async () => {
    const poll = vi.fn(async () => "running");
    const outcome = await watchScan(poll, () => false, {
      signal: new AbortController().signal,
      schedule: fast,
    });
    expect(outcome).toEqual({ kind: "timeout" });
    expect(poll).toHaveBeenCalledTimes(fast.maxAttempts);
  });

  it("never polls an already aborted signal", async () => {
    const controller = new AbortController();
    controller.abort();
    const poll = vi.fn(async () => "running");
    const outcome = await watchScan(poll, () => false, { signal: controller.signal });
    expect(outcome).toEqual({ kind: "cancelled" });
    expect(poll).not.toHaveBeenCalled();
  });

  it("cancels while waiting between polls", async () => {
    const controller = new AbortController();
    const poll = vi.fn(async () => {
      setTimeout(() => controller.abort(), 5);
      return "running";
    });
    const outcome = await watchScan(poll, () => false, {
      signal: controller.signal,
      schedule: { maxAttempts: 5, initialDelayMs: 50, maxDelayMs: 50 },
    });
    expect(outcome).toEqual({ kind: "cancelled" });
    expect(poll).toHaveBeenCalledTimes(1);
  });

  it("reports poll failures as errors without details", async () => {
    const poll = vi.fn(async () => {
      throw new Error("secret internal detail");
    });
    const outcome = await watchScan(poll, () => false, { signal: new AbortController().signal });
    expect(outcome).toEqual({ kind: "error" });
  });

  it("stops when the poll budget is exhausted", async () => {
    let nowValue = 0;
    const now = () => nowValue++;
    const poll = vi.fn(async () => "running");
    const outcome = await watchScan(poll, () => false, {
      signal: new AbortController().signal,
      schedule: { maxAttempts: 10, initialDelayMs: 1, maxDelayMs: 1 },
      budgetMs: 2,
      now,
    });
    expect(outcome).toEqual({ kind: "timeout" });
    expect(poll).toHaveBeenCalledTimes(2);
  });

  it("updates the caller on every intermediate resource", async () => {
    const poll = vi.fn().mockResolvedValueOnce("running").mockResolvedValueOnce("done");
    const onUpdate = vi.fn();
    const outcome = await watchScan(poll, (value) => value === "done", {
      signal: new AbortController().signal,
      schedule: fast,
      onUpdate,
    });
    expect(outcome).toEqual({ kind: "terminal", resource: "done" });
    expect(onUpdate).toHaveBeenCalledWith("running");
    expect(onUpdate).toHaveBeenCalledWith("done");
  });
});
