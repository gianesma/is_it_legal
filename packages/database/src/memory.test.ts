import { describe, expect, it } from "vitest";
import {
  managedScanJobSchema,
  scanSubmissionSchema,
  publicScanError,
  scanReportSchema,
  summarizeEvaluations,
  AUDIT_DISCLAIMER,
} from "@site-compliance/shared";
import type { ManagedScanJob } from "@site-compliance/shared";
import { createMemoryScanRepository } from "./index.js";

const time = "2026-09-19T10:00:00Z";
function job(id = "one", key?: string, url = "https://example.com/") {
  return managedScanJobSchema.parse({
    id,
    ...scanSubmissionSchema.parse({
      url,
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "FR" }],
      idempotencyKey: key,
    }),
    status: "queued",
    phase: "waiting",
    createdAt: time,
    updatedAt: time,
    attempt: 0,
  });
}
function report(input: ManagedScanJob, status: "completed" | "partial" = "partial") {
  return scanReportSchema.parse({
    schemaVersion: "1.1.0",
    job: { ...input, status, finishedAt: time },
    generatedAt: time,
    evidence: [],
    rules: [],
    evaluations: [],
    findings: [],
    limitations: ["Synthetic repository fixture, no collection"],
    disclaimer: AUDIT_DISCLAIMER,
    evaluationRun: {
      catalogVersion: input.catalogVersion,
      engineVersion: "1.0.0",
      jurisdictionRegistryVersion: "1.0.0",
      evaluatedAt: time,
      applicability: [],
      consideredRules: [],
      appliedRules: [],
      notApplicableRules: [],
      undeterminedRules: [],
      evidenceIds: [],
      coverageWarnings: [],
      summary: summarizeEvaluations([], []),
    },
  });
}
async function acquired() {
  const repository = createMemoryScanRepository();
  await repository.createJob(job());
  const claim = await repository.claimNext(time, "token");
  if (!claim) throw new Error("Missing claim");
  return { repository, claim };
}
describe("single-instance atomic memory repository", () => {
  it("rejects completed reports with technical loss, but accepts partial without a fatal error", async () => {
    const { repository, claim } = await acquired();
    await repository.updatePhase("one", "token", "collecting_evidence", time);
    await repository.updatePhase("one", "token", "evaluating", time);
    await repository.updatePhase("one", "token", "finalizing", time);
    const input = report(claim.job, "completed");
    input.evidence.push({
      id: "loss",
      scanJobId: "one",
      kind: "transport",
      sourceUrl: "https://example.com/",
      observedAt: time,
      observation: "Nonfatal secondary request loss",
      collectionMethod: "automatic",
      collector: { id: "http-transport", version: "1.0.0" },
      data: { partial: true, errorCode: "network_error" },
    });
    await expect(
      repository.completeJob("one", "token", claim.origin.originHash, input, time),
    ).rejects.toThrow();
    expect((await repository.findJob("one"))?.status).toBe("running");
    input.job.status = "partial";
    const saved = await repository.completeJob(
      "one",
      "token",
      claim.origin.originHash,
      input,
      time,
    );
    if (saved.status !== "updated") throw new Error("Missing update");
    expect(saved.job.status).toBe("partial");
    expect(saved.job.error).toBeUndefined();
    expect(await repository.findReport("one")).toEqual(input);
  });
  it("returns empty acquisition without changing state", async () => {
    const repository = createMemoryScanRepository();
    expect(await repository.claimNext(time, "token")).toBeNull();
    expect(await repository.findJob("missing")).toBeNull();
    expect(await repository.findReport("missing")).toBeNull();
  });
  it("atomically resolves concurrent keyed creations and detects conflicts", async () => {
    const repository = createMemoryScanRepository();
    const results = await Promise.all([
      repository.createJob(job("one", "same")),
      repository.createJob(job("two", "same")),
    ]);
    expect(results.map((result) => result.status)).toEqual(["created", "existing"]);
    expect(await repository.findByIdempotencyKey(null, "same")).toMatchObject({ id: "one" });
    expect(
      await repository.createJob({ ...job("three", "same"), catalogVersion: "1.0.0" }),
    ).toEqual({ status: "conflict" });
    expect(await repository.findJob("two")).toBeNull();
  });
  it("creates separate unkeyed jobs and has stable queue ordering", async () => {
    const repository = createMemoryScanRepository();
    await repository.createJob(job("b", undefined, "https://b.example.com/"));
    await repository.createJob(job("a", undefined, "https://a.example.com/"));
    expect((await repository.claimNext(time, "a-token"))?.job.id).toBe("a");
    expect((await repository.claimNext(time, "b-token"))?.job.id).toBe("b");
  });
  it("only one of two concurrent workers can claim a job", async () => {
    const repository = createMemoryScanRepository();
    await repository.createJob(job());
    const claims = await Promise.all([
      repository.claimNext(time, "worker-a"),
      repository.claimNext(time, "worker-b"),
    ]);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(await repository.findJob("one")).toMatchObject({
      status: "running",
      phase: "validating_target",
      attempt: 1,
    });
    expect(JSON.stringify(await repository.findJob("one"))).not.toContain("worker-a");
  });
  it("isolates input and output values, including nested requests", async () => {
    const repository = createMemoryScanRepository();
    const input = job();
    const created = await repository.createJob(input);
    input.request.operatorCountry = "GB";
    if (created.status !== "created" && created.status !== "existing")
      throw new Error("Unexpected repository result");
    created.job.request.operatorCountry = "US";
    const found = await repository.findJob("one");
    if (!found) throw new Error("Missing job");
    found.request.targetMarkets.length = 0;
    expect((await repository.findJob("one"))?.request).toMatchObject({
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "FR" }],
    });
  });
  it("rejects queued updates, duplicate IDs, wrong ownership and phase skipping/regression", async () => {
    const repository = createMemoryScanRepository();
    await repository.createJob(job());
    await expect(repository.createJob(job())).rejects.toThrow();
    await expect(
      repository.updatePhase("one", "token", "collecting_evidence", time),
    ).resolves.toEqual({ status: "invalid_state" });
    await expect(
      repository.failJob(
        "one",
        "token",
        "0".repeat(64),
        publicScanError("timeout", "waiting"),
        time,
      ),
    ).resolves.toEqual({ status: "invalid_state" });
    const claim = await repository.claimNext(time, "token");
    if (!claim) throw new Error("Missing claim");
    await expect(
      repository.completeJob("one", "token", claim.origin.originHash, report(claim.job), time),
    ).resolves.toEqual({
      status: "invalid_state",
    });
    await expect(
      repository.updatePhase("one", "other", "collecting_evidence", time),
    ).resolves.toEqual({ status: "ownership_lost" });
    await expect(repository.updatePhase("one", "token", "evaluating", time)).resolves.toEqual({
      status: "invalid_state",
    });
    await repository.updatePhase("one", "token", "collecting_evidence", time);
    await expect(
      repository.updatePhase("one", "token", "validating_target", time),
    ).resolves.toEqual({ status: "invalid_state" });
    await expect(
      repository.updatePhase("one", "token", "evaluating", "2026-09-18T00:00:00Z"),
    ).resolves.toEqual({ status: "invalid_state" });
    expect((await repository.findJob("one"))?.phase).toBe("collecting_evidence");
  });
  it.each(["completed", "partial"] as const)(
    "atomically finishes with %s report and prevents re-execution",
    async (status) => {
      const { repository, claim } = await acquired();
      await repository.updatePhase("one", "token", "collecting_evidence", time);
      await repository.updatePhase("one", "token", "evaluating", time);
      await repository.updatePhase("one", "token", "finalizing", time);
      const source = report(claim.job, status);
      const result = await repository.completeJob(
        "one",
        "token",
        claim.origin.originHash,
        source,
        time,
      );
      if (result.status !== "updated") throw new Error("Missing update");
      expect(result.job).toMatchObject({
        status,
        phase: "completed",
        attempt: 1,
        report: { job: { status } },
      });
      expect(result.job.error).toBeUndefined();
      source.limitations.push("mutated source");
      result.job.report?.limitations.push("mutated result");
      expect((await repository.findReport("one"))?.limitations).toEqual([
        "Synthetic repository fixture, no collection",
      ]);
      expect(await repository.claimNext(time, "again")).toBeNull();
      await expect(
        repository.completeJob("one", "token", claim.origin.originHash, source, time),
      ).resolves.toEqual({
        status: "invalid_state",
      });
      await expect(
        repository.failJob(
          "one",
          "token",
          claim.origin.originHash,
          publicScanError("timeout", "finalizing"),
          time,
        ),
      ).resolves.toEqual({ status: "invalid_state" });
    },
  );
  it("rejects report mismatches without saving partial state", async () => {
    const { repository, claim } = await acquired();
    await repository.updatePhase("one", "token", "collecting_evidence", time);
    await repository.updatePhase("one", "token", "evaluating", time);
    await repository.updatePhase("one", "token", "finalizing", time);
    const wrong = report({ ...claim.job, catalogVersion: "1.0.0" });
    await expect(
      repository.completeJob("one", "token", claim.origin.originHash, wrong, time),
    ).rejects.toThrow();
    const otherRequest = report({
      ...claim.job,
      request: { ...claim.job.request, operatorCountry: "GB" },
    });
    await expect(
      repository.completeJob("one", "token", claim.origin.originHash, otherRequest, time),
    ).rejects.toThrow();
    expect(await repository.findReport("one")).toBeNull();
    expect((await repository.findJob("one"))?.status).toBe("running");
  });
  it("stores only public failure at its current phase and leaves no report", async () => {
    const { repository, claim } = await acquired();
    await repository.updatePhase("one", "token", "collecting_evidence", time);
    const result = await repository.failJob(
      "one",
      "token",
      claim.origin.originHash,
      publicScanError("timeout", "collecting_evidence"),
      time,
    );
    if (result.status !== "updated") throw new Error("Missing update");
    expect(result.job).toMatchObject({
      status: "failed",
      phase: "collecting_evidence",
      error: { code: "timeout" },
    });
    expect(result.job.report).toBeUndefined();
    await expect(repository.updatePhase("one", "token", "evaluating", time)).resolves.toEqual({
      status: "invalid_state",
    });
    expect(await repository.claimNext(time, "again")).toBeNull();
  });
});
