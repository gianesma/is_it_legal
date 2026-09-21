import { describe, expect, it } from "vitest";
import { createStructuredLogger, observabilityEntrySchema } from "./observability.js";

function collect() {
  const entries: unknown[] = [];
  return {
    entries,
    logger: createStructuredLogger((entry) => entries.push(entry)),
  };
}

describe("closed-schema structured logging", () => {
  it("accepts exactly the documented events and fields", () => {
    const { logger, entries } = collect();
    logger.info("startup", { process: "worker" });
    logger.info("readiness_changed", { previous: "starting", current: "ready" });
    logger.info("job_claimed", { attempt: 1 });
    logger.info("job_terminal", { status: "partial", attempt: 1, durationMs: 42 });
    logger.info("job_terminal", {
      status: "failed",
      attempt: 2,
      phase: "collecting_evidence",
      code: "timeout",
      durationMs: 3,
    });
    logger.info("job_interrupted", { attempt: 1 });
    logger.info("error", { code: "claim_failed" });
    logger.info("health_server", { action: "started" });
    logger.info("shutdown", { process: "web" });
    expect(entries).toHaveLength(9);
    expect(observabilityEntrySchema.options.map((option) => option.shape.event.value)).toEqual(
      expect.arrayContaining(["startup", "readiness_changed", "job_claimed", "job_terminal"]),
    );
  });
  it("rejects unknown events, extra fields and unsafe values fail closed", () => {
    const { logger } = collect();
    const loose = logger.info as unknown as (event: string, fields: unknown) => void;
    expect(() => loose("unknown_event", {})).toThrow();
    expect(() => loose("startup", { process: "worker", extra: 1 })).toThrow();
    expect(() => loose("startup", { process: "unsafe" })).toThrow();
    expect(() => loose("job_terminal", { status: "partial", attempt: 0 })).toThrow();
    expect(() => loose("error", { code: "anything" })).toThrow();
  });
  it("cannot carry sensitive values by construction", () => {
    const { logger, entries } = collect();
    for (const entry of [
      ["startup", { process: "worker" }],
      ["readiness_changed", { previous: "starting", current: "ready" }],
      ["job_claimed", { attempt: 2 }],
      [
        "job_terminal",
        { status: "failed", attempt: 2, phase: "evaluating", code: "timeout", durationMs: 7 },
      ],
      ["error", { code: "claim_failed" }],
      ["health_server", { action: "failed", code: "address_in_use" }],
    ] as const) {
      const [event, fields] = entry;
      logger.info(event, fields);
    }
    const serialized = JSON.stringify(entries);
    expect(serialized).not.toMatch(/https?:\/\//i);
    expect(serialized).not.toMatch(/[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/);
    expect(serialized).not.toMatch(/token|cookie|secret|password|scope|host|port/i);
    // Every string is a fixed closed-vocabulary enum, never free-form input.
    for (const entry of entries as { [key: string]: unknown }[])
      for (const value of Object.values(entry))
        if (typeof value === "string") {
          expect(value.length).toBeLessThanOrEqual(24);
          expect(value).toMatch(/^[a-z_]+$/);
        }
  });
});
