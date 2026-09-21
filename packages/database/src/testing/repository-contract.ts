import { beforeEach, afterEach, describe, expect, it } from "vitest";
import { publicScanError } from "@site-compliance/shared";
import type { ScanRepository } from "../index.js";
import { job, report, time } from "./fixtures.js";
export interface Harness {
  repository: ScanRepository;
  expire(): Promise<void>;
  close(): Promise<void>;
}
export function repositoryContract(name: string, setup: () => Promise<Harness>) {
  describe(name, () => {
    let harness: Harness;
    let repository: ScanRepository;
    beforeEach(async () => {
      harness = await setup();
      repository = harness.repository;
    });
    afterEach(async () => {
      await harness?.close();
    });
    it("creates, reads and keeps unkeyed requests independent", async () => {
      await repository.createJob(job("a"));
      await repository.createJob(job("b"));
      expect(await repository.findJob("a")).toEqual(job("a"));
      expect(await repository.findJob("b")).toEqual(job("b"));
      expect(await repository.findJob("absent")).toBeNull();
    });
    it("resolves concurrent idempotency and payload conflicts", async () => {
      const results = await Promise.all(
        Array.from({ length: 8 }, (_, index) => repository.createJob(job(`job-${index}`, "same"))),
      );
      expect(results.filter((item) => item.status === "created")).toHaveLength(1);
      expect(results.filter((item) => item.status === "existing")).toHaveLength(7);
      const found = await repository.findByIdempotencyKey(null, "same");
      for (const result of results)
        if (result.status === "created" || result.status === "existing")
          expect(result.job).toEqual(found);
      expect(
        await repository.createJob({ ...job("different", "same"), catalogVersion: "1.0.0" }),
      ).toEqual({ status: "conflict" });
      expect(
        await repository.createJob({
          ...job("payload", "same"),
          request: { ...job().request, operatorCountry: "GB" },
        }),
      ).toEqual({ status: "conflict" });
    });
    it("isolates idempotency per client scope", async () => {
      const scopeA = "a".repeat(64);
      const scopeB = "b".repeat(64);
      expect(await repository.createJob(job("a-1", "same", scopeA))).toEqual({
        status: "created",
        job: job("a-1", "same", scopeA),
      });
      expect(await repository.createJob(job("b-1", "same", scopeB))).toEqual({
        status: "created",
        job: job("b-1", "same", scopeB),
      });
      expect(await repository.createJob(job("a-2", "same", scopeA))).toEqual({
        status: "existing",
        job: job("a-1", "same", scopeA),
      });
      expect(
        await repository.createJob({
          ...job("a-3", "same", scopeA),
          request: { ...job().request, operatorCountry: "GB" },
        }),
      ).toEqual({ status: "conflict" });
      expect(await repository.findByIdempotencyKey(scopeA, "same")).toEqual(
        job("a-1", "same", scopeA),
      );
      expect(await repository.findByIdempotencyKey(scopeB, "same")).toEqual(
        job("b-1", "same", scopeB),
      );
      expect(await repository.findByIdempotencyKey(null, "same")).toBeNull();
    });
    it("has stable ordering, concurrent exclusive claims and an empty queue", async () => {
      for (const id of ["z", "a", "b"]) await repository.createJob(job(id));
      expect((await repository.claimNext(time, "first"))?.job.id).toBe("a");
      const claims = await Promise.all([
        repository.claimNext(time, "second"),
        repository.claimNext(time, "third"),
      ]);
      expect(claims.map((item) => item?.job.id).sort()).toEqual(["b", "z"]);
      expect(await repository.claimNext(time, "fourth")).toBeNull();
    });
    it("renews ownership and distinguishes missing/state/owner conflicts", async () => {
      expect(await repository.renewLease("missing", "token")).toEqual({ status: "not_found" });
      await repository.createJob(job());
      expect(await repository.renewLease("one", "token")).toEqual({ status: "invalid_state" });
      const claim = await repository.claimNext(time, "token");
      expect(claim?.leaseExpiresAt).toBeTruthy();
      expect(await repository.renewLease("one", "wrong")).toEqual({ status: "ownership_lost" });
      expect(await repository.renewLease("one", "token")).toMatchObject({
        status: "updated",
        job: { attempt: 1 },
      });
      expect(JSON.stringify(await repository.findJob("one"))).not.toContain("token");
    });
    it("recovers expired work without regressing phases and fences every old-owner mutation", async () => {
      await repository.createJob(job());
      const claim = await repository.claimNext(time, "old");
      if (!claim) throw new Error("Missing claim");
      await repository.updatePhase("one", "old", "collecting_evidence", time);
      await harness.expire();
      expect(await repository.renewLease("one", "old")).toEqual({ status: "ownership_lost" });
      expect(
        await repository.failJob(
          "one",
          "old",
          publicScanError("timeout", "collecting_evidence"),
          time,
        ),
      ).toEqual({ status: "ownership_lost" });
      const recovered = await repository.claimNext(time, "new");
      expect(recovered?.job).toMatchObject({
        attempt: 2,
        phase: "collecting_evidence",
        startedAt: claim.job.startedAt,
      });
      expect(await repository.updatePhase("one", "old", "evaluating", time)).toEqual({
        status: "ownership_lost",
      });
      expect(await repository.completeJob("one", "old", report(claim.job), time)).toEqual({
        status: "ownership_lost",
      });
      expect(
        await repository.failJob(
          "one",
          "old",
          publicScanError("timeout", "collecting_evidence"),
          time,
        ),
      ).toEqual({ status: "ownership_lost" });
      expect(await repository.renewLease("one", "old")).toEqual({ status: "ownership_lost" });
      expect(await repository.updatePhase("one", "new", "evaluating", time)).toMatchObject({
        status: "updated",
      });
    });
    it.each(["completed", "partial"] as const)(
      "atomically saves %s with a validated report",
      async (status) => {
        await repository.createJob(job());
        const claim = await repository.claimNext(time, "owner");
        if (!claim) throw new Error("Missing claim");
        expect(await repository.updatePhase("one", "owner", "evaluating", time)).toEqual({
          status: "invalid_state",
        });
        for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
          expect(await repository.updatePhase("one", "owner", phase, time)).toMatchObject({
            status: "updated",
          });
        const source = report(claim.job, status);
        expect(await repository.completeJob("one", "owner", source, time)).toMatchObject({
          status: "updated",
          job: { status, phase: "completed", report: source },
        });
        expect(await repository.findReport("one")).toEqual(source);
        expect(await repository.renewLease("one", "owner")).toEqual({ status: "invalid_state" });
        expect(await repository.claimNext(time, "later")).toBeNull();
      },
    );
    it("fails with a public error and no report", async () => {
      await repository.createJob(job());
      await repository.claimNext(time, "owner");
      expect(
        await repository.failJob(
          "one",
          "owner",
          publicScanError("timeout", "validating_target"),
          time,
        ),
      ).toMatchObject({ status: "updated", job: { status: "failed", error: { code: "timeout" } } });
      expect(await repository.findReport("one")).toBeNull();
      expect(await repository.claimNext(time, "later")).toBeNull();
    });
    it("rejects non-ISO mutation timestamps without changing the job", async () => {
      await repository.createJob(job());
      const claim = await repository.claimNext(time, "owner");
      if (!claim) throw new Error("Missing claim");
      for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
        await repository.updatePhase("one", "owner", phase, time);
      const before = await repository.findJob("one");
      const invalid = "2030-01-01";
      await expect(repository.updatePhase("one", "owner", "finalizing", invalid)).rejects.toThrow();
      await expect(
        repository.completeJob("one", "owner", report(claim.job), invalid),
      ).rejects.toThrow();
      await expect(
        repository.failJob("one", "owner", publicScanError("timeout", "finalizing"), invalid),
      ).rejects.toThrow();
      expect(await repository.findJob("one")).toEqual(before);
    });
    it("rejects invalid report links without partially saving a terminal state", async () => {
      await repository.createJob(job());
      const claim = await repository.claimNext(time, "owner");
      if (!claim) throw new Error("Missing claim");
      for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
        await repository.updatePhase("one", "owner", phase, time);
      const invalid = report({ ...claim.job, catalogVersion: "1.0.0" });
      await expect(repository.completeJob("one", "owner", invalid, time)).rejects.toThrow();
      expect(await repository.findReport("one")).toBeNull();
      expect(await repository.findJob("one")).toMatchObject({
        status: "running",
        phase: "finalizing",
      });
      expect(await repository.completeJob("one", "owner", report(claim.job), time)).toMatchObject({
        status: "updated",
      });
    });
  });
}
