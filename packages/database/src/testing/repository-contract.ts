import { beforeEach, afterEach, describe, expect, it } from "vitest";
import { publicScanError } from "@site-compliance/shared";
import type { ScanRepository } from "../index.js";
import { originKeySha256 } from "../quotas.js";
import { job, report, time } from "./fixtures.js";
export interface Harness {
  repository: ScanRepository;
  expire(): Promise<void>;
  /** Advance the repository clock by a bounded amount (origin lease tests). */
  advance?(ms: number): Promise<void>;
  close(): Promise<void>;
}
/** A fixed anonymous scope for the ownership suites; never a real cookie token. */
const scope = "a".repeat(64);
const otherScope = "b".repeat(64);
const identity = { provider: "oidc", subject: "subject-1" };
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
      // Distinct origins: one active owner per origin means same-origin jobs serialize.
      await repository.createJob(job("z", undefined, undefined, "https://z.example.com/"));
      await repository.createJob(job("a", undefined, undefined, "https://a.example.com/"));
      await repository.createJob(job("b", undefined, undefined, "https://b.example.com/"));
      expect((await repository.claimNext(time, "first"))?.job.id).toBe("a");
      const claims = await Promise.all([
        repository.claimNext(time, "second"),
        repository.claimNext(time, "third"),
      ]);
      expect(claims.map((item) => item?.job.id).sort()).toEqual(["b", "z"]);
      expect(await repository.claimNext(time, "fourth")).toBeNull();
    });
    it("renews ownership and distinguishes missing/state/owner conflicts", async () => {
      expect(await repository.renewLease("missing", "token", "0".repeat(64))).toEqual({
        status: "not_found",
      });
      await repository.createJob(job());
      expect(await repository.renewLease("one", "token", "0".repeat(64))).toEqual({
        status: "invalid_state",
      });
      const claim = await repository.claimNext(time, "token");
      if (!claim) throw new Error("Missing claim");
      expect(claim?.leaseExpiresAt).toBeTruthy();
      expect(await repository.renewLease("one", "wrong", claim.origin.originHash)).toEqual({
        status: "ownership_lost",
      });
      expect(await repository.renewLease("one", "token", claim.origin.originHash)).toMatchObject({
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
      expect(await repository.renewLease("one", "old", claim.origin.originHash)).toEqual({
        status: "ownership_lost",
      });
      expect(
        await repository.failJob(
          "one",
          "old",
          claim.origin.originHash,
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
      if (!recovered) throw new Error("Missing recovered claim");
      expect(await repository.updatePhase("one", "old", "evaluating", time)).toEqual({
        status: "ownership_lost",
      });
      expect(
        await repository.completeJob(
          "one",
          "old",
          recovered.origin.originHash,
          report(claim.job),
          time,
        ),
      ).toEqual({ status: "ownership_lost" });
      expect(
        await repository.failJob(
          "one",
          "old",
          recovered.origin.originHash,
          publicScanError("timeout", "collecting_evidence"),
          time,
        ),
      ).toEqual({ status: "ownership_lost" });
      expect(await repository.renewLease("one", "old", recovered.origin.originHash)).toEqual({
        status: "ownership_lost",
      });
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
        expect(
          await repository.completeJob("one", "owner", claim.origin.originHash, source, time),
        ).toMatchObject({
          status: "updated",
          job: { status, phase: "completed", report: source },
        });
        expect(await repository.findReport("one")).toEqual(source);
        expect(await repository.renewLease("one", "owner", claim.origin.originHash)).toEqual({
          status: "invalid_state",
        });
        expect(await repository.claimNext(time, "later")).toBeNull();
      },
    );
    it("fails with a public error and no report", async () => {
      await repository.createJob(job());
      const claim = await repository.claimNext(time, "owner");
      if (!claim) throw new Error("Missing claim");
      expect(
        await repository.failJob(
          "one",
          "owner",
          claim.origin.originHash,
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
        repository.completeJob("one", "owner", claim.origin.originHash, report(claim.job), invalid),
      ).rejects.toThrow();
      await expect(
        repository.failJob(
          "one",
          "owner",
          claim.origin.originHash,
          publicScanError("timeout", "finalizing"),
          invalid,
        ),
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
      await expect(
        repository.completeJob("one", "owner", claim.origin.originHash, invalid, time),
      ).rejects.toThrow();
      expect(await repository.findReport("one")).toBeNull();
      expect(await repository.findJob("one")).toMatchObject({
        status: "running",
        phase: "finalizing",
      });
      expect(
        await repository.completeJob(
          "one",
          "owner",
          claim.origin.originHash,
          report(claim.job),
          time,
        ),
      ).toMatchObject({ status: "updated" });
    });

    describe("distributed per-origin coordination", () => {
      const originA = "https://example-a.com/";
      const originB = "https://example-b.com/";
      it("gives one active owner per origin: the second worker gets nothing while held", async () => {
        await repository.createJob(job("a-1", undefined, undefined, originA));
        await repository.createJob(job("a-2", undefined, undefined, originA));
        const first = await repository.claimNext(time, "worker-1");
        expect(first?.job.id).toBe("a-1");
        // Same origin: nothing else is claimable while the lease is held and no other origin queues.
        expect(await repository.claimNext(time, "worker-2")).toBeNull();
      });
      it("works different origins in parallel and skips a busy head without starvation", async () => {
        await repository.createJob(job("a-1", undefined, undefined, originA));
        await repository.createJob(job("a-2", undefined, undefined, originA));
        await repository.createJob(job("b-1", undefined, undefined, originB));
        const first = await repository.claimNext(time, "worker-1");
        expect(first?.job.id).toBe("a-1");
        // The busy origin A head does not block origin B.
        const second = await repository.claimNext(time, "worker-2");
        expect(second?.job.id).toBe("b-1");
        // Both origins are now held: nothing claimable.
        expect(await repository.claimNext(time, "worker-3")).toBeNull();
      });
      it("applies the cooldown around the exact boundary after a terminal release", async () => {
        await repository.createJob(job("a-1", undefined, undefined, originA));
        await repository.createJob(job("a-2", undefined, undefined, originA));
        const first = await repository.claimNext(time, "worker-1");
        if (!first) throw new Error("Missing claim");
        for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
          await repository.updatePhase("a-1", "worker-1", phase, time);
        expect(
          await repository.completeJob(
            "a-1",
            "worker-1",
            first.origin.originHash,
            report(first.job),
            time,
          ),
        ).toMatchObject({ status: "updated" });
        // Released with a 500 ms cooldown: blocked on both sides of the boundary with
        // margins safe for a live clock, then claimable once the deadline is past.
        expect(await repository.claimNext(time, "worker-2")).toBeNull();
        await harness.advance?.(300);
        expect(await repository.claimNext(time, "worker-2")).toBeNull();
        await harness.advance?.(400);
        const second = await repository.claimNext(time, "worker-2");
        expect(second?.job.id).toBe("a-2");
      });
      it("recovers a crashed origin lease only after expiry and rejects the stale owner", async () => {
        await repository.createJob(job("a-1", undefined, undefined, originA));
        await repository.createJob(job("a-2", undefined, undefined, originA));
        const first = await repository.claimNext(time, "worker-1");
        if (!first) throw new Error("Missing claim");
        for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
          await repository.updatePhase("a-1", "worker-1", phase, time);
        // Crash: no finalization, the lease is held until expiry.
        expect(await repository.claimNext(time, "worker-2")).toBeNull();
        await harness.advance?.(1500); // past the origin lease (1000 ms), job lease (5000) still valid
        const second = await repository.claimNext(time, "worker-2");
        expect(second?.job.id).toBe("a-2");
        if (!second) throw new Error("Missing take-over claim");
        // The stale owner cannot renew, release or finalize after the take-over.
        expect(await repository.renewLease("a-1", "worker-1", first.origin.originHash)).toEqual({
          status: "ownership_lost",
        });
        expect(
          await repository.completeJob(
            "a-1",
            "worker-1",
            first.origin.originHash,
            report(first.job),
            time,
          ),
        ).toEqual({ status: "ownership_lost" });
        expect(
          await repository.failJob(
            "a-1",
            "worker-1",
            first.origin.originHash,
            publicScanError("timeout", "finalizing"),
            time,
          ),
        ).toEqual({ status: "ownership_lost" });
        // The take-over owner finalizes cleanly and releases with the cooldown.
        for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
          await repository.updatePhase("a-2", "worker-2", phase, time);
        expect(
          await repository.completeJob(
            "a-2",
            "worker-2",
            second.origin.originHash,
            report(second.job),
            time,
          ),
        ).toMatchObject({ status: "updated" });
        expect(await repository.claimNext(time, "worker-3")).toBeNull();
      });
      it("aborts on either ownership loss without persisting anything", async () => {
        await repository.createJob(job("a-1", undefined, undefined, originA));
        const claim = await repository.claimNext(time, "worker-1");
        if (!claim) throw new Error("Missing claim");
        await harness.advance?.(1500); // origin lease expired, job lease still valid
        // Either side lost: renewal reports ownership_lost and nothing is persisted.
        expect(await repository.renewLease("a-1", "worker-1", claim.origin.originHash)).toEqual({
          status: "ownership_lost",
        });
        expect(await repository.findJob("a-1")).toMatchObject({
          status: "running",
          attempt: 1,
        });
      });
      it("rolls back the origin acquisition when the job claim fails", async () => {
        await repository.createJob(job("a-1", undefined, undefined, originA));
        await expect(
          repository.claimNext("2000-01-01T00:00:00.000Z", "worker-1"),
        ).rejects.toThrow();
        // The failed attempt left no held origin: a fresh claim succeeds.
        expect((await repository.claimNext(time, "worker-2"))?.job.id).toBe("a-1");
      });
      it("keeps the same origin across an idempotent replay and stores only its digest", async () => {
        await repository.createJob(job("a-1", "same-key", undefined, originA));
        expect(await repository.createJob(job("a-2", "same-key", undefined, originA))).toEqual({
          status: "existing",
          job: job("a-1", "same-key", undefined, originA),
        });
        const claim = await repository.claimNext(time, "worker-1");
        if (!claim) throw new Error("Missing claim");
        expect(claim.origin.originHash).toBe(originKeySha256(originA));
        expect(claim.origin.originHash).toMatch(/^[0-9a-f]{64}$/);
        // The digest never leaks into persisted job state, reports or errors.
        const persisted = JSON.stringify(await repository.findJob("a-1"));
        expect(persisted).not.toContain(claim.origin.originHash);
        expect(JSON.stringify(report(claim.job))).not.toContain(claim.origin.originHash);
        expect(JSON.stringify(publicScanError("timeout", "validating_target"))).not.toContain(
          claim.origin.originHash,
        );
      });
      it("rejects malformed origin digests on renewal and finalization", async () => {
        await repository.createJob(job("a-1", undefined, undefined, originA));
        const claim = await repository.claimNext(time, "worker-1");
        if (!claim) throw new Error("Missing claim");
        await expect(repository.renewLease("a-1", "worker-1", "not-a-hash")).rejects.toThrow();
        await expect(
          repository.completeJob("a-1", "worker-1", "not-a-hash", report(claim.job), time),
        ).rejects.toThrow();
      });
    });

    describe("provider-neutral accounts and scan ownership", () => {
      it("resolves an external identity idempotently and never creates a second account", async () => {
        expect(await repository.createOrResolveAccount(identity, "account-1", time)).toEqual({
          status: "created",
          accountId: "account-1",
        });
        // A later resolution of the same pair keeps the first account, whatever id is proposed.
        expect(await repository.createOrResolveAccount(identity, "account-2", time)).toEqual({
          status: "existing",
          accountId: "account-1",
        });
        // Identities are distinct pairs: same subject on another provider is another account.
        expect(
          await repository.createOrResolveAccount(
            { provider: "paddle", subject: identity.subject },
            "account-3",
            time,
          ),
        ).toEqual({ status: "created", accountId: "account-3" });
        expect(
          await repository.createOrResolveAccount(
            { provider: identity.provider, subject: "subject-2" },
            "account-4",
            time,
          ),
        ).toEqual({ status: "created", accountId: "account-4" });
        expect(await repository.findAccountId(identity)).toEqual({
          status: "found",
          accountId: "account-1",
        });
        expect(await repository.findAccountId({ provider: "oidc", subject: "absent" })).toEqual({
          status: "not_found",
        });
      });
      it("resolves one account under concurrent creation of the same identity", async () => {
        const outcomes = await Promise.all(
          Array.from({ length: 8 }, (_, index) =>
            repository.createOrResolveAccount(identity, `account-${index}`, time),
          ),
        );
        expect(outcomes.filter((outcome) => outcome.status === "created")).toHaveLength(1);
        expect(new Set(outcomes.map((outcome) => outcome.accountId)).size).toBe(1);
        expect(await repository.findAccountId(identity)).toEqual({
          status: "found",
          accountId: outcomes[0]?.accountId,
        });
      });
      it("rejects malformed identities and account identifiers without creating anything", async () => {
        await expect(
          repository.createOrResolveAccount({ provider: "OIDC", subject: "s" }, "account-1", time),
        ).rejects.toThrow();
        await expect(
          repository.createOrResolveAccount(
            { provider: "oidc", subject: "has space" },
            "account-1",
            time,
          ),
        ).rejects.toThrow();
        await expect(repository.createOrResolveAccount(identity, "bad id", time)).rejects.toThrow();
        await expect(
          repository.findAccountId({ provider: "oidc", subject: "a\nb" }),
        ).rejects.toThrow();
        expect(await repository.findAccountId(identity)).toEqual({ status: "not_found" });
      });
      it.each(["queued", "running", "terminal"] as const)(
        "claims an anonymous scan of its own scope in the %s lifecycle state",
        async (state) => {
          const origin = "https://a.example.com/";
          await repository.createOrResolveAccount(identity, "account-1", time);
          await repository.createJob(job("scan-1", undefined, scope, origin));
          let claimToken: string | undefined;
          if (state !== "queued") {
            const claimed = await repository.claimNext(time, "worker");
            if (!claimed) throw new Error("Missing claim");
            claimToken = claimed.token;
          }
          if (state === "running")
            await repository.updatePhase("scan-1", "worker", "collecting_evidence", time);
          if (state === "terminal") {
            for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
              await repository.updatePhase("scan-1", "worker", phase, time);
            const finalizing = await repository.findJob("scan-1");
            if (!finalizing) throw new Error("Missing job");
            expect(
              await repository.completeJob(
                "scan-1",
                "worker",
                originKeySha256(origin),
                report(finalizing),
                time,
              ),
            ).toMatchObject({ status: "updated" });
          }
          const before = await repository.findJob("scan-1");
          expect(
            await repository.claimAnonymousScan({
              scanId: "scan-1",
              clientScopeHash: scope,
              accountId: "account-1",
            }),
          ).toEqual({ status: "claimed" });
          const after = await repository.findJob("scan-1");
          // Ownership is the only difference: request, state, phases, report and lease survive.
          expect({ ...after, accountId: undefined }).toEqual({ ...before, accountId: undefined });
          expect(after).toMatchObject({ accountId: "account-1", status: before?.status });
          if (state === "running" && claimToken)
            // An in-flight worker keeps its ownership: the claim never touches the lease.
            expect(
              await repository.renewLease("scan-1", claimToken, originKeySha256(origin)),
            ).toMatchObject({ status: "updated" });
        },
      );
      it("replays the same claim idempotently without touching the job", async () => {
        await repository.createOrResolveAccount(identity, "account-1", time);
        await repository.createJob(job("scan-1", "key-1", scope));
        const claim = { scanId: "scan-1", clientScopeHash: scope, accountId: "account-1" };
        expect(await repository.claimAnonymousScan(claim)).toEqual({ status: "claimed" });
        const claimed = await repository.findJob("scan-1");
        expect(await repository.claimAnonymousScan(claim)).toEqual({ status: "claimed" });
        expect(await repository.claimAnonymousScan(claim)).toEqual({ status: "claimed" });
        expect(await repository.findJob("scan-1")).toEqual(claimed);
        // The claim never consumed or refunded a creation quota and never touched idempotency.
        expect(await repository.findByIdempotencyKey(scope, "key-1")).toEqual(claimed);
      });
      it("answers not_found identically for a wrong scope, an unknown scan and no scope", async () => {
        await repository.createOrResolveAccount(identity, "account-1", time);
        await repository.createJob(job("scan-1", undefined, scope));
        // A legacy unscoped row has no anonymous owner to transfer.
        await repository.createJob(job("legacy-1"));
        const before = await repository.findJob("scan-1");
        for (const candidate of [
          { scanId: "scan-1", clientScopeHash: otherScope, accountId: "account-1" },
          { scanId: "absent", clientScopeHash: scope, accountId: "account-1" },
          { scanId: "legacy-1", clientScopeHash: scope, accountId: "account-1" },
        ])
          expect(await repository.claimAnonymousScan(candidate)).toEqual({ status: "not_found" });
        expect(await repository.findJob("scan-1")).toEqual(before);
        expect((await repository.findJob("legacy-1"))?.accountId).toBeUndefined();
      });
      it("lets exactly one of two accounts win and allows no later transfer", async () => {
        await repository.createOrResolveAccount(identity, "account-1", time);
        await repository.createOrResolveAccount(
          { provider: "oidc", subject: "subject-2" },
          "account-2",
          time,
        );
        await repository.createJob(job("scan-1", undefined, scope));
        const outcomes = await Promise.all([
          repository.claimAnonymousScan({
            scanId: "scan-1",
            clientScopeHash: scope,
            accountId: "account-1",
          }),
          repository.claimAnonymousScan({
            scanId: "scan-1",
            clientScopeHash: scope,
            accountId: "account-2",
          }),
        ]);
        const winners = outcomes.filter((outcome) => outcome.status === "claimed");
        expect(winners).toHaveLength(1);
        expect(outcomes.filter((outcome) => outcome.status === "not_found")).toHaveLength(1);
        const winner = outcomes[0]?.status === "claimed" ? "account-1" : "account-2";
        const loser = winner === "account-1" ? "account-2" : "account-1";
        expect(await repository.findJob("scan-1")).toMatchObject({ accountId: winner });
        // The losing account never reaches the scan, not even by repeating the claim.
        expect(
          await repository.claimAnonymousScan({
            scanId: "scan-1",
            clientScopeHash: scope,
            accountId: loser,
          }),
        ).toEqual({ status: "not_found" });
        expect(await repository.findJob("scan-1")).toMatchObject({ accountId: winner });
      });
      it("refuses a claim for an unknown account and leaves the scan unclaimed", async () => {
        await repository.createJob(job("scan-1", undefined, scope));
        const before = await repository.findJob("scan-1");
        await expect(
          repository.claimAnonymousScan({
            scanId: "scan-1",
            clientScopeHash: scope,
            accountId: "unknown-account",
          }),
        ).rejects.toThrow();
        expect(await repository.findJob("scan-1")).toEqual(before);
      });
      it("rejects a malformed claim without changing anything", async () => {
        await repository.createOrResolveAccount(identity, "account-1", time);
        await repository.createJob(job("scan-1", undefined, scope));
        const before = await repository.findJob("scan-1");
        await expect(
          repository.claimAnonymousScan({
            scanId: "scan-1",
            clientScopeHash: "not-a-hash",
            accountId: "account-1",
          }),
        ).rejects.toThrow();
        await expect(
          repository.claimAnonymousScan({
            scanId: "bad id",
            clientScopeHash: scope,
            accountId: "account-1",
          }),
        ).rejects.toThrow();
        await expect(
          repository.claimAnonymousScan({
            scanId: "scan-1",
            clientScopeHash: scope,
            accountId: "bad id",
          }),
        ).rejects.toThrow();
        expect(await repository.findJob("scan-1")).toEqual(before);
      });
      it("never persists the external pair or any identifier of it on the job", async () => {
        await repository.createOrResolveAccount(identity, "account-1", time);
        await repository.createJob(job("scan-1", undefined, scope));
        await repository.claimAnonymousScan({
          scanId: "scan-1",
          clientScopeHash: scope,
          accountId: "account-1",
        });
        const persisted = JSON.stringify(await repository.findJob("scan-1"));
        expect(persisted).not.toContain(identity.provider);
        expect(persisted).not.toContain(identity.subject);
        expect(persisted).toContain("account-1");
      });
    });
  });
}
