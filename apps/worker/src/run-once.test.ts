import { describe, expect, it } from "vitest";
import { createMemoryScanRepository } from "@site-compliance/database";
import { createScanApplication } from "@site-compliance/scanner-core/application";
import { runLocalQueueFixture, createOfflineFixtureExecutor } from "./run-once.js";

describe("offline asynchronous worker run-once", () => {
  it("queues, claims, collects, evaluates, saves a report and drains the queue deterministically", async () => {
    const first = await runLocalQueueFixture();
    expect(first).toMatchObject({
      emptyQueue: true,
      job: {
        id: "offline-job",
        status: "partial",
        phase: "completed",
        attempt: 1,
        // No catalog version is declared by the fixture: the resolved default is persisted
        // before fingerprinting and survives the queue unchanged.
        catalogVersion: "1.4.0",
        report: { evaluationRun: { catalogVersion: "1.4.0" } },
      },
    });
    expect(first.job.report?.evidence.some((item) => item.data.recordType === "form")).toBe(true);
    expect(first.job.error).toBeUndefined();
    expect(first.job.report?.job.status).toBe("partial");
    // A complete limited queue does not override the collector's explicit partial coverage.
    expect(
      first.job.report?.evidence.find((item) => item.data.recordType === "scan")?.data.status,
    ).toBe("complete");
    expect(
      first.job.report?.evaluations
        .filter((item) => item.ruleId.startsWith("document."))
        .every((item) => item.outcome === "no_concern_observed"),
    ).toBe(true);
    expect(
      first.job.report?.evaluations.filter((item) => item.ruleId.startsWith("consent.")),
    ).toHaveLength(4);
    expect(
      first.job.report?.evaluations.filter((item) => item.ruleId.startsWith("business.")),
    ).toHaveLength(4);
    expect(
      first.job.report?.evaluations.filter((item) => item.ruleId.startsWith("contact-form.")),
    ).toHaveLength(5);
    expect(await runLocalQueueFixture()).toEqual(first);
  });
  it("refuses arbitrary targets without a network fallback", async () => {
    const clock = () => "2026-09-19T09:00:00Z";
    const application = createScanApplication({
      repository: createMemoryScanRepository(),
      executor: createOfflineFixtureExecutor(clock),
      id: () => "blocked",
      claimToken: () => "claim",
      clock,
    });
    await application.submit({
      url: "https://other.example/",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "worldwide" }],
    });
    expect(await application.runNext()).toMatchObject({
      ok: true,
      value: { status: "failed", error: { code: "destination_blocked" } },
    });
    expect(await application.runNext()).toEqual({ ok: true, value: null });
  });
});
