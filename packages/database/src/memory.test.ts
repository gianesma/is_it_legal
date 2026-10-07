import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  CHECKOUT_INTENT_ATTEMPT_SECONDS,
  ENTITLEMENT_PRODUCT_CODE,
  managedScanJobSchema,
  scanSubmissionSchema,
  publicScanError,
  scanReportSchema,
  summarizeEvaluations,
  AUDIT_DISCLAIMER,
} from "@site-compliance/shared";
import type { ManagedScanJob } from "@site-compliance/shared";
import { createMemoryScanRepository } from "./index.js";
import type { CheckoutCompletionRequest, CheckoutIntentDraft, ScanRepository } from "./index.js";

const time = "2026-09-19T10:00:00Z";
function job(id = "one", key?: string, url = "https://example.com/", clientScopeHash?: string) {
  return managedScanJobSchema.parse({
    id,
    ...scanSubmissionSchema.parse({
      url,
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "FR" }],
      idempotencyKey: key,
      clientScopeHash,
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

/**
 * The purchase attempt in the in-memory adapter, which is the one the interface runs against when a
 * deployment has no database. It is held to the same decisions as the PostgreSQL adapter — the same
 * reuse, the same refusal to re-enter an authorization that may have reached the provider, and the
 * same single path from a completed notification to an entitlement — so that a local run and a
 * deployed one answer a buyer the same way. Nothing here touches a network: the "provider" is a
 * value this file wrote.
 */
describe("in-memory checkout attempts", () => {
  const product = ENTITLEMENT_PRODUCT_CODE;
  const scopeOf = (id: string) => createHash("sha256").update(id).digest("hex");
  const identified = (prefix: string, tag: string) =>
    `${prefix}_${createHash("sha256").update(tag).digest("hex").slice(0, 26)}`;

  /** A terminal scan claimed by its account: the only state a purchase may be started from. */
  async function sellable(repository: ScanRepository, id: string, accountId: string) {
    await repository.createOrResolveAccount(
      { provider: "oidc", subject: `subject-${id}` },
      accountId,
      time,
    );
    const scope = scopeOf(id);
    // One origin per fixture scan: the origin lease is a scheduling concern of the queue, not of
    // anything this suite is about, and sharing a URL would make one fixture wait for another.
    const created = await repository.createJob(
      job(id, undefined, `https://${id}.example.com/`, scope),
    );
    if (created.status !== "created") throw new Error("Missing scan creation");
    const claimed = await repository.claimAnonymousScan({
      scanId: id,
      clientScopeHash: scope,
      accountId,
    });
    if (claimed.status !== "claimed") throw new Error("Missing ownership claim");
    const token = `token-${id}`;
    const claim = await repository.claimNext(time, token);
    if (!claim || claim.job.id !== id) throw new Error("Missing claim");
    for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const)
      await repository.updatePhase(id, token, phase, time);
    const finished = await repository.completeJob(
      id,
      token,
      claim.origin.originHash,
      report(claim.job),
      time,
    );
    if (finished.status !== "updated") throw new Error("Missing terminal state");
  }

  const draft = (id: string, accountId: string, scanId: string): CheckoutIntentDraft => ({
    id,
    accountId,
    scanId,
    productCode: product,
    provider: "paddle",
    attemptSeconds: CHECKOUT_INTENT_ATTEMPT_SECONDS,
  });

  function completion(
    overrides: Partial<CheckoutCompletionRequest> = {},
  ): CheckoutCompletionRequest {
    return {
      event: {
        provider: "paddle",
        eventId: identified("evt", "grant"),
        eventType: "transaction.completed",
        occurredAt: time,
        payloadSha256: createHash("sha256").update("grant").digest("hex"),
      },
      transactionId: identified("txn", "grant"),
      intentId: "intent-grant",
      productCode: product,
      verdict: { status: "grantable" },
      entitlementId: "entitlement-grant",
      expiresAt: new Date(Date.now() + 365 * 86_400_000).toISOString(),
      ...overrides,
    };
  }

  it("opens exactly one attempt per account, scan and product, and creates one transaction", async () => {
    const repository = createMemoryScanRepository();
    // Every scan this test pays for is finished first: the queue is first-in-first-out, so a scan
    // left waiting would be claimed by the next fixture that asks for its own.
    await sellable(repository, "scan-pay", "account-pay");
    await sellable(repository, "scan-theirs", "account-theirs");
    await sellable(repository, "scan-pay-other", "account-pay");
    // A scan nobody claimed, and one that is this account's but has not finished yet: neither is
    // something this account may pay for, and the answer never says which of the two it was.
    await repository.createJob(
      job(
        "scan-anonymous",
        undefined,
        "https://scan-anonymous.example.com/",
        scopeOf("scan-anonymous"),
      ),
    );
    await repository.createJob(
      job("scan-running", undefined, "https://scan-running.example.com/", scopeOf("scan-running")),
    );
    await repository.claimAnonymousScan({
      scanId: "scan-running",
      clientScopeHash: scopeOf("scan-running"),
      accountId: "account-pay",
    });
    for (const [accountId, scanId] of [
      ["account-pay", "scan-anonymous"],
      ["account-pay", "scan-theirs"],
      ["account-theirs", "scan-pay"],
      ["account-pay", "scan-absent"],
    ] as const)
      expect(
        await repository.openCheckoutIntent(draft(`intent-${scanId}`, accountId, scanId)),
      ).toEqual({ status: "not_found" });
    expect(
      await repository.openCheckoutIntent(draft("intent-running", "account-pay", "scan-running")),
    ).toEqual({ status: "not_sellable" });

    const opened = await repository.openCheckoutIntent(
      draft("intent-pay", "account-pay", "scan-pay"),
    );
    if (opened.status !== "reserved") throw new Error("Missing reservation");
    expect(opened.intent).toMatchObject({ status: "pending", providerTransactionId: null });
    // A second click while the first attempt is working starts no second attempt.
    expect(
      await repository.openCheckoutIntent(draft("intent-pay-two", "account-pay", "scan-pay")),
    ).toEqual({ status: "in_progress" });
    expect(
      await repository.authorizeCheckoutIntent("intent-pay", CHECKOUT_INTENT_ATTEMPT_SECONDS),
    ).toMatchObject({ status: "updated", intent: { status: "creating" } });
    const transaction = identified("txn", "pay");
    expect(await repository.recordCheckoutIntentReady("intent-pay", transaction)).toMatchObject({
      status: "updated",
      intent: { status: "ready", providerTransactionId: transaction },
    });
    // The attempt is now payable, and every later request is answered with what already exists.
    expect(
      await repository.openCheckoutIntent(draft("intent-pay-three", "account-pay", "scan-pay")),
    ).toMatchObject({
      status: "reusable",
      intent: { id: "intent-pay", providerTransactionId: transaction },
    });
    // One payment belongs to one attempt: another attempt can neither take it nor be finished with
    // a second identifier written over the first.
    await expect(
      repository.recordCheckoutIntentReady("intent-pay", identified("txn", "other")),
    ).resolves.toEqual({ status: "invalid_state" });
    await repository.openCheckoutIntent(draft("intent-pay-other", "account-pay", "scan-pay-other"));
    await repository.authorizeCheckoutIntent("intent-pay-other", CHECKOUT_INTENT_ATTEMPT_SECONDS);
    expect(await repository.recordCheckoutIntentReady("intent-pay-other", transaction)).toEqual({
      status: "invalid_state",
    });
  });

  it("takes over a reservation that ran out of time, and closes an authorization that did", async () => {
    let now = Date.parse(time);
    const repository = createMemoryScanRepository({ clock: () => now });
    await sellable(repository, "scan-clock", "account-clock");
    const opened = await repository.openCheckoutIntent(
      draft("intent-clock", "account-clock", "scan-clock"),
    );
    if (opened.status !== "reserved") throw new Error("Missing reservation");
    // A reservation holds no provider answer, so a closed window is simply started again...
    now += (CHECKOUT_INTENT_ATTEMPT_SECONDS + 1) * 1000;
    expect(
      await repository.openCheckoutIntent(draft("intent-clock-two", "account-clock", "scan-clock")),
    ).toMatchObject({ status: "reserved", intent: { id: "intent-clock", status: "pending" } });
    // ...while an authorization that ran out of time may have reached the provider, so it closes
    // for good, and nothing may restart it.
    expect(
      await repository.authorizeCheckoutIntent("intent-clock", CHECKOUT_INTENT_ATTEMPT_SECONDS),
    ).toMatchObject({ status: "updated", intent: { status: "creating" } });
    now += (CHECKOUT_INTENT_ATTEMPT_SECONDS + 1) * 1000;
    expect(
      await repository.openCheckoutIntent(
        draft("intent-clock-three", "account-clock", "scan-clock"),
      ),
    ).toMatchObject({
      status: "ambiguous",
      intent: { status: "failed", errorCode: "ambiguous_creation" },
    });
    expect(
      await repository.openCheckoutIntent(
        draft("intent-clock-four", "account-clock", "scan-clock"),
      ),
    ).toMatchObject({ status: "ambiguous" });
    await expect(
      repository.authorizeCheckoutIntent("intent-clock", CHECKOUT_INTENT_ATTEMPT_SECONDS),
    ).resolves.toEqual({ status: "invalid_state" });
    // A refusal that provably created nothing is the one failure that may be started again.
    await expect(
      repository.failCheckoutIntent("intent-clock", "provider_rejected"),
    ).resolves.toEqual({ status: "invalid_state" });
    expect(await repository.failCheckoutIntent("intent-absent", "provider_rejected")).toEqual({
      status: "not_found",
    });
  });

  it("grants from a completed notification, and answers a replay with what it already concluded", async () => {
    const repository = createMemoryScanRepository();
    await sellable(repository, "scan-grant", "account-grant");
    const opened = await repository.openCheckoutIntent(
      draft("intent-grant", "account-grant", "scan-grant"),
    );
    if (opened.status !== "reserved") throw new Error("Missing reservation");
    await repository.authorizeCheckoutIntent("intent-grant", CHECKOUT_INTENT_ATTEMPT_SECONDS);
    const transaction = identified("txn", "grant");
    await repository.recordCheckoutIntentReady("intent-grant", transaction);
    const request = completion({ transactionId: transaction });
    const granted = await repository.completeCheckoutFromWebhook(request);
    if (granted.status !== "granted") throw new Error("Missing grant");
    // The entitlement is written from the attempt's own identity, never from the payload.
    expect(granted.entitlement).toMatchObject({
      id: "entitlement-grant",
      accountId: "account-grant",
      scanId: "scan-grant",
      productCode: product,
      state: "active",
      provider: "paddle",
      externalReference: transaction,
      expiresAt: request.expiresAt,
    });
    expect(await repository.findEntitlement("account-grant", "scan-grant", product)).toEqual(
      granted.entitlement,
    );
    // The attempt is finished by the grant — it still holds its payment and is answered as the
    // attempt already in place — and the same notification concluded nothing new.
    expect(
      await repository.openCheckoutIntent(draft("intent-grant-two", "account-grant", "scan-grant")),
    ).toMatchObject({
      status: "reusable",
      intent: { id: "intent-grant", providerTransactionId: transaction },
    });
    expect(await repository.completeCheckoutFromWebhook(request)).toEqual({
      status: "duplicate",
      code: "granted",
    });
    // A second notification naming the same payment finds the entitlement the first one wrote.
    expect(
      await repository.completeCheckoutFromWebhook(
        completion({
          transactionId: transaction,
          entitlementId: "entitlement-again",
          event: { ...completion().event, eventId: identified("evt", "grant-again") },
        }),
      ),
    ).toMatchObject({ status: "already_granted", entitlement: { id: "entitlement-grant" } });
  });

  it("records a notification it may not act on, and stores nothing while the attempt may still be recording", async () => {
    let now = Date.parse(time);
    const repository = createMemoryScanRepository({ clock: () => now });
    await sellable(repository, "scan-wait", "account-wait");
    await repository.openCheckoutIntent(draft("intent-wait", "account-wait", "scan-wait"));
    await repository.authorizeCheckoutIntent("intent-wait", CHECKOUT_INTENT_ATTEMPT_SECONDS);
    // The caller committed to the provider and has not stored an answer yet: this notification is
    // not recorded at all, so the provider's own retry starts from a clean slate.
    const request = completion({
      transactionId: identified("txn", "wait"),
      intentId: "intent-wait",
    });
    expect(await repository.completeCheckoutFromWebhook(request)).toEqual({
      status: "deferred",
      code: "intent_not_grantable",
    });
    expect(await repository.completeCheckoutFromWebhook(request)).toEqual({
      status: "deferred",
      code: "intent_not_grantable",
    });
    // Once the window is over the attempt can never be granted, and the event is recorded as one
    // that was understood and changed nothing.
    now += (CHECKOUT_INTENT_ATTEMPT_SECONDS + 1) * 1000;
    expect(await repository.completeCheckoutFromWebhook(request)).toEqual({
      status: "ignored",
      code: "intent_not_grantable",
    });
    // A payment that is not this catalogue's is recorded and deliberately not acted on, whatever
    // the payload claims about the attempt it belongs to.
    expect(
      await repository.completeCheckoutFromWebhook(
        completion({
          intentId: "intent-wait",
          verdict: { status: "rejected", code: "amount_mismatch" },
          event: { ...request.event, eventId: identified("evt", "rejected") },
        }),
      ),
    ).toEqual({ status: "ignored", code: "amount_mismatch" });
    // And a notification naming a payment this attempt never stored grants nothing.
    await sellable(repository, "scan-other", "account-wait");
    await repository.openCheckoutIntent(draft("intent-other", "account-wait", "scan-other"));
    await repository.authorizeCheckoutIntent("intent-other", CHECKOUT_INTENT_ATTEMPT_SECONDS);
    await repository.recordCheckoutIntentReady("intent-other", identified("txn", "stored"));
    expect(
      await repository.completeCheckoutFromWebhook(
        completion({
          intentId: "intent-other",
          transactionId: identified("txn", "never-stored"),
          event: { ...request.event, eventId: identified("evt", "mismatch") },
        }),
      ),
    ).toEqual({ status: "ignored", code: "intent_conflict" });
    expect(await repository.findEntitlement("account-wait", "scan-other", product)).toBeNull();
    expect(await repository.findEntitlement("account-wait", "scan-wait", product)).toBeNull();
  });
});
