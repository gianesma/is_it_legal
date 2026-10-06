import { describe, expect, it, vi } from "vitest";
import { createMemoryScanRepository, RepositoryUnavailableError } from "@site-compliance/database";
import { publicScanError } from "@site-compliance/shared";
import type { ObservedEvidence, ScanJob } from "@site-compliance/shared";
import { evaluateScanEvidence } from "../index.js";
import { evaluateConsentScanEvidence } from "../consent/index.js";
import { evaluateBusinessScanEvidence } from "../business/index.js";
import { evaluateContactFormScanEvidence } from "../contact-form/index.js";
import { createScanApplication, ScanExecutionError, sanitizeScanFailure } from "./index.js";
import type { ScanExecutor } from "./index.js";
import { SecureTransportError } from "../transport/contracts.js";

const time = "2026-09-19T10:00:00Z";
const request = {
  url: "https://example.com/",
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "FR" }],
};
const executor: ScanExecutor = {
  async execute(input, context) {
    await context.onPhase("collecting_evidence");
    await context.onPhase("evaluating");
    // Same version dispatch as the real worker: historical catalogs stay on the pinned entry.
    const base: {
      job: ScanJob;
      evidence: readonly ObservedEvidence[];
      evaluatedAt: string;
    } = {
      job: {
        id: context.jobId,
        request: input,
        status: "partial",
        createdAt: context.createdAt,
        startedAt: context.startedAt,
        finishedAt: time,
      },
      evidence: [],
      evaluatedAt: time,
    };
    if (context.catalogVersion === "1.4.0") return evaluateContactFormScanEvidence(base);
    if (context.catalogVersion === "1.3.0") return evaluateBusinessScanEvidence(base);
    return context.catalogVersion === "1.2.0"
      ? evaluateConsentScanEvidence(base)
      : evaluateScanEvidence({ ...base, catalogVersion: context.catalogVersion });
  },
};
function setup(execute: ScanExecutor = executor, clock: () => string = () => time) {
  let ordinal = 0;
  const repository = createMemoryScanRepository();
  const application = createScanApplication({
    repository,
    executor: execute,
    clock,
    id: () => `job-${++ordinal}`,
    claimToken: () => `claim-${++ordinal}`,
  });
  return { application, repository };
}
describe("asynchronous scan application", () => {
  it.each([true, false])(
    "preserves typed repository unavailability for submit/read: %s",
    async (unavailable) => {
      const { application, repository } = setup();
      const cause = new Error("postgresql://user:secret@private/db SELECT secret");
      const error = unavailable
        ? new RepositoryUnavailableError(cause)
        : new Error("Repository temporarily unavailable", { cause });
      vi.spyOn(repository, "createJob").mockRejectedValue(error);
      vi.spyOn(repository, "findJob").mockRejectedValue(error);
      for (const result of [await application.submit(request), await application.read("job-1")]) {
        expect(result).toMatchObject({
          ok: false,
          error: {
            code: unavailable ? "repository_unavailable" : "internal_error",
            retryable: unavailable,
          },
        });
        expect(JSON.stringify(result)).not.toMatch(/postgresql|secret|private|SELECT|stack|cause/);
      }
    },
  );
  it("handles structured ownership loss without claiming terminal persistence", async () => {
    const { repository, application } = setup();
    await application.submit(request);
    vi.spyOn(repository, "renewLease").mockResolvedValue({ status: "ownership_lost" });
    vi.spyOn(repository, "failJob").mockResolvedValue({ status: "ownership_lost" });
    const complete = vi.spyOn(repository, "completeJob");
    expect(await application.runNext()).toMatchObject({
      ok: false,
      error: { code: "internal_error" },
    });
    expect(complete).not.toHaveBeenCalled();
    expect((await repository.findJob("job-1"))?.status).toBe("running");
  });
  it("replays an expired attempt while preserving persisted monotone phases", async () => {
    let leaseClock = 0;
    const repository = createMemoryScanRepository({ clock: () => leaseClock, leaseMs: 1000 });
    const application = createScanApplication({
      repository,
      executor,
      id: () => "recovered",
      claimToken: () => "new-owner",
      clock: () => time,
    });
    await application.submit(request);
    await repository.claimNext(time, "old-owner");
    await repository.updatePhase("recovered", "old-owner", "collecting_evidence", time);
    await repository.updatePhase("recovered", "old-owner", "evaluating", time);
    leaseClock = 1001;
    expect(await application.runNext()).toMatchObject({
      ok: true,
      value: { status: "partial", attempt: 2 },
    });
  });
  it("fails without exposing an invalid executor report", async () => {
    const { application } = setup({
      async execute(input, context) {
        const report = await executor.execute(input, context);
        return { ...report, generatedAt: "2020-01-01T00:00:00Z" };
      },
    });
    await application.submit(request);
    const result = await application.runNext();
    expect(result).toMatchObject({
      ok: true,
      value: { status: "failed", error: { code: "internal_error" } },
    });
    if (!result.ok || !result.value) throw new Error("Missing job");
    expect(result.value.report).toBeUndefined();
  });
  it("completed is independent of manual, inconclusive and not-applicable evaluations", async () => {
    const { application } = setup({
      async execute(input, context) {
        const report = await executor.execute(input, context);
        return { ...report, job: { ...report.job, status: "completed" } };
      },
    });
    await application.submit(request);
    const result = await application.runNext();
    expect(result).toMatchObject({
      ok: true,
      value: {
        status: "completed",
        report: { evaluationRun: { summary: { hasUndetermined: true } } },
      },
    });
  });
  it("upgrades a claimed complete report to partial for structured nonfatal collection loss", async () => {
    const { application } = setup({
      async execute(input, context) {
        const report = await executor.execute(input, context);
        return {
          ...report,
          job: { ...report.job, status: "completed" },
          evidence: [
            {
              id: "loss",
              scanJobId: context.jobId,
              kind: "transport",
              sourceUrl: input.url,
              observedAt: time,
              observation: "Synthetic nonfatal interruption",
              data: { partial: true, errorCode: "response_too_large" },
              collectionMethod: "automatic",
              collector: { id: "http-transport", version: "1.0.0" },
            },
          ],
        };
      },
    });
    await application.submit(request);
    const result = await application.runNext();
    expect(result).toMatchObject({
      ok: true,
      value: { status: "partial", phase: "completed", report: { job: { status: "partial" } } },
    });
    if (!result.ok || !result.value) throw new Error("Missing job");
    expect(result.value.error).toBeUndefined();
  });
  it("creates with injected identity/time and reads an isolated queued state", async () => {
    const { application } = setup();
    const result = await application.submit(request);
    expect(result).toMatchObject({
      ok: true,
      value: {
        reused: false,
        job: {
          id: "job-1",
          createdAt: time,
          updatedAt: time,
          attempt: 0,
          phase: "waiting",
          status: "queued",
          catalogVersion: "1.4.0",
        },
      },
    });
    expect(await application.read("job-1")).toMatchObject({
      ok: true,
      value: { status: "queued" },
    });
    expect(await application.read("missing")).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await application.read("token=secret value")).toMatchObject({
      ok: false,
      fields: ["id"],
    });
  });
  it("canonical keyed submissions converge, including simultaneous calls", async () => {
    const { application } = setup();
    const results = await Promise.all([
      application.submit({
        ...request,
        url: "https://EXAMPLE.com:443/#here",
        idempotencyKey: "same",
      }),
      application.submit({
        ...request,
        idempotencyKey: "same",
        targetMarkets: [...request.targetMarkets, ...request.targetMarkets],
        catalogVersion: "1.4.0",
      }),
    ]);
    expect(results).toMatchObject([
      { ok: true, value: { reused: false, job: { id: "job-1" } } },
      { ok: true, value: { reused: true, job: { id: "job-1" } } },
    ]);
    expect(
      await application.submit({ ...request, operatorCountry: "GB", idempotencyKey: "same" }),
    ).toMatchObject({ ok: false, error: { code: "idempotency_conflict" } });
    expect(
      await application.submit({ ...request, catalogVersion: "1.0.0", idempotencyKey: "same" }),
    ).toMatchObject({ ok: false, error: { code: "idempotency_conflict" } });
  });
  it("does not deduplicate without a caller key", async () => {
    const { application } = setup();
    expect(await application.submit(request)).toMatchObject({
      ok: true,
      value: { job: { id: "job-1" } },
    });
    expect(await application.submit(request)).toMatchObject({
      ok: true,
      value: { job: { id: "job-2" } },
    });
  });
  it("maps a repository rate limit to a sanitized error and keeps replay free", async () => {
    let ordinal = 0;
    const repository = createMemoryScanRepository({
      quotas: {
        enabled: true,
        limits: {
          windowSeconds: 60,
          clientPerWindow: 1,
          originPerWindow: 100,
          globalActiveLimit: 100,
          retryAfterSeconds: 60,
        },
      },
    });
    const application = createScanApplication({
      repository,
      executor,
      clock: () => time,
      id: () => `job-${++ordinal}`,
      claimToken: () => `claim-${++ordinal}`,
    });
    const scope = "a".repeat(64);
    expect(
      await application.submit({ ...request, clientScopeHash: scope, idempotencyKey: "same" }),
    ).toMatchObject({ ok: true, value: { reused: false } });
    // Idempotent replay returns the existing job without consuming the exhausted quota.
    expect(
      await application.submit({ ...request, clientScopeHash: scope, idempotencyKey: "same" }),
    ).toMatchObject({ ok: true, value: { reused: true } });
    const limited = await application.submit({ ...request, clientScopeHash: scope });
    expect(limited).toMatchObject({
      ok: false,
      error: {
        code: "rate_limited",
        message: "Troppe richieste. Riprova più tardi.",
        retryable: false,
        retryAfterSeconds: expect.any(Number),
      },
      fields: [],
    });
    const serialized = JSON.stringify(limited);
    expect(serialized).not.toContain(scope);
    expect(serialized).not.toContain("client");
    expect(serialized).not.toContain("origin");
  });
  it.each([
    [{ url: "http://localhost/?token=secret" }, "invalid_input", "url"],
    [{ operatorCountry: "secret country" }, "invalid_input", "operatorCountry"],
    [
      { targetMarkets: [{ kind: "worldwide" }, ...request.targetMarkets] },
      "invalid_input",
      "targetMarkets",
    ],
    [{ catalogVersion: "unsupported-secret" }, "unsupported_catalog", "catalogVersion"],
  ])("returns safe validation errors for %j", async (changes, code, field) => {
    const { application, repository } = setup();
    const result = await application.submit({ ...request, ...changes });
    expect(result).toMatchObject({
      ok: false,
      error: { code, phase: "waiting", retryable: false },
      fields: [field],
    });
    expect(JSON.stringify(result)).not.toMatch(/secret|localhost|stack|issues/);
    expect(await repository.claimNext(time, "test")).toBeNull();
  });
  it("runs an empty queue without calling an executor", async () => {
    const execute = vi.fn(executor.execute);
    expect(await setup({ execute }).application.runNext()).toEqual({ ok: true, value: null });
    expect(execute).not.toHaveBeenCalled();
  });
  it.each(["1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0"] as const)(
    "pins catalog %s and persists the entire report before exposing completion",
    async (catalogVersion) => {
      const { application, repository } = setup();
      await application.submit({ ...request, catalogVersion, idempotencyKey: "pinned" });
      const execute = await application.runNext();
      expect(execute).toMatchObject({
        ok: true,
        value: {
          status: "partial",
          phase: "completed",
          attempt: 1,
          catalogVersion,
          report: { evaluationRun: { catalogVersion } },
        },
      });
      expect(await repository.findReport("job-1")).not.toBeNull();
      expect(
        await application.submit({ ...request, catalogVersion, idempotencyKey: "pinned" }),
      ).toMatchObject({
        ok: true,
        value: { reused: true, job: { status: "partial", attempt: 1 } },
      });
      expect(await application.runNext()).toEqual({ ok: true, value: null });
    },
  );
  it("two concurrent runs execute a queued job only once", async () => {
    const execute = vi.fn(executor.execute);
    const { application } = setup({ execute });
    await application.submit(request);
    const results = await Promise.all([application.runNext(), application.runNext()]);
    expect(results.filter((result) => result.ok && result.value !== null)).toHaveLength(1);
    expect(execute).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["unsafe_dns", "destination_blocked"],
    ["dns_failed", "connection_failed"],
    ["tls_error", "connection_failed"],
    ["network_error", "connection_failed"],
    ["timeout", "timeout"],
    ["scan_limit_exceeded", "scan_limit"],
  ] as const)(
    "maps %s and finalizes a failed job without leaking diagnostics",
    async (source, expected) => {
      const { application, repository } = setup({
        async execute(_, context) {
          await context.onPhase("collecting_evidence");
          throw new SecureTransportError(source);
        },
      });
      await application.submit(request);
      expect(await application.runNext()).toMatchObject({
        ok: true,
        value: {
          status: "failed",
          phase: "collecting_evidence",
          error: { code: expected, phase: "collecting_evidence" },
        },
      });
      expect(await repository.findReport("job-1")).toBeNull();
      expect(await application.runNext()).toEqual({ ok: true, value: null });
    },
  );
  it("never copies native errors, stack, causes, headers, HTML or peer data into public state", async () => {
    const native = new Error("10.0.0.1 token=secret Authorization: secret <html>secret</html>");
    const error = new ScanExecutionError("internal_error", native);
    expect(error.cause).toBe(native);
    const { application, repository } = setup({
      async execute() {
        throw error;
      },
    });
    await application.submit(request);
    const result = await application.runNext();
    expect(result).toMatchObject({
      ok: true,
      value: { status: "failed", error: { code: "internal_error" } },
    });
    expect(JSON.stringify(await repository.findJob("job-1"))).not.toMatch(
      /10\.0\.0\.1|secret|Authorization|<html>|stack|cause/,
    );
    expect(
      sanitizeScanFailure({ code: "timeout", message: "secret" }, "validating_target").code,
    ).toBe("internal_error");
  });
  it("turns phase regression into a finalized safe failure", async () => {
    const { application } = setup({
      async execute(input, context) {
        await context.onPhase("collecting_evidence");
        await context.onPhase("evaluating");
        return executor.execute(input, context);
      },
    });
    await application.submit(request);
    expect(await application.runNext()).toMatchObject({
      ok: true,
      value: { status: "failed", phase: "evaluating", error: { code: "internal_error" } },
    });
  });
  it("fails safely if the executor skips required phases", async () => {
    const { application } = setup({
      async execute(input, context) {
        return executor.execute(input, { ...context, onPhase: async () => {} });
      },
    });
    await application.submit(request);
    expect(await application.runNext()).toMatchObject({
      ok: true,
      value: { status: "failed", phase: "validating_target" },
    });
  });
  it("rejects a report for a different job and records failure at finalizing", async () => {
    const { application } = setup({
      async execute(input, context) {
        return executor.execute(input, { ...context, jobId: "wrong" });
      },
    });
    await application.submit(request);
    expect(await application.runNext()).toMatchObject({
      ok: true,
      value: { status: "failed", phase: "finalizing", error: { code: "internal_error" } },
    });
  });
  it("uses the last valid timestamp to finalize if the injected clock fails", async () => {
    let calls = 0;
    const { application } = setup(executor, () => {
      if (++calls > 2) throw new Error("clock secret");
      return time;
    });
    await application.submit(request);
    expect(await application.runNext()).toMatchObject({
      ok: true,
      value: { status: "failed", updatedAt: time, error: { code: "internal_error" } },
    });
  });
  it("late progress notifications cannot mutate a terminal job", async () => {
    let late: (() => Promise<void>) | undefined;
    const { application, repository } = setup({
      async execute(input, context) {
        late = () => context.onPhase("collecting_evidence");
        return executor.execute(input, context);
      },
    });
    await application.submit(request);
    await application.runNext();
    const before = await repository.findJob("job-1");
    if (!late) throw new Error("Missing callback");
    await late();
    expect(await repository.findJob("job-1")).toEqual(before);
  });
  it("finalizes a recoverable completion-storage failure as a safe failed job", async () => {
    const { application, repository } = setup();
    vi.spyOn(repository, "completeJob").mockRejectedValueOnce(
      new Error("database private details"),
    );
    await application.submit(request);
    expect(await application.runNext()).toMatchObject({
      ok: true,
      value: { status: "failed", phase: "finalizing", error: { code: "internal_error" } },
    });
    expect(await repository.findReport("job-1")).toBeNull();
  });
  it("reports an unavailable repository without falsely claiming terminal persistence", async () => {
    const { application, repository } = setup({
      async execute() {
        throw new Error("private");
      },
    });
    vi.spyOn(repository, "failJob").mockRejectedValueOnce(new Error("storage unavailable"));
    await application.submit(request);
    expect(await application.runNext()).toMatchObject({
      ok: false,
      error: { code: "internal_error" },
    });
    expect((await repository.findJob("job-1"))?.status).toBe("running");
  });
});

const scope = "a".repeat(64);
const otherScope = "b".repeat(64);
const identity = { provider: "oidc", subject: "subject-1" };
const anonymous = { kind: "anonymous", clientScopeHash: scope } as const;
const otherAnonymous = { kind: "anonymous", clientScopeHash: otherScope } as const;
const account = { kind: "account", accountId: "account-1" } as const;
const otherAccount = { kind: "account", accountId: "account-2" } as const;

/** Deterministic clock and identifiers: no real time or randomness in these suites. */
function accountSetup() {
  let ordinal = 0;
  const repository = createMemoryScanRepository({ clock: () => Date.parse(time) });
  const application = createScanApplication({
    repository,
    executor,
    clock: () => time,
    // Jobs and accounts draw from the same deterministic sequence, so no id is assumed.
    id: () => `generated-${++ordinal}`,
    claimToken: () => `claim-${++ordinal}`,
  });
  /** Submits one anonymous scan and returns its real identifier. */
  const submitScoped = async () => {
    const submitted = await application.submit({ ...request, clientScopeHash: scope });
    if (!submitted.ok) throw new Error("Missing submission");
    return submitted.value.job.id;
  };
  /** Resolves one account and returns its real identifier. */
  const resolve = async (withIdentity: typeof identity = identity) => {
    const resolved = await application.resolveAccount(withIdentity);
    if (!resolved.ok) throw new Error("Missing account");
    return resolved.value.accountId;
  };
  return { application, repository, submitScoped, resolve };
}

describe("provider-neutral account foundation", () => {
  it("keeps anonymous access until the claim, then transfers it to the owning account", async () => {
    const { application, submitScoped, resolve } = accountSetup();
    const scanId = await submitScoped();
    // Before the claim the anonymous scope reads its own job, exactly as before.
    expect(await application.readForPrincipal(anonymous, scanId)).toMatchObject({
      ok: true,
      value: { id: scanId, status: "queued" },
    });
    const accountId = await resolve();
    const owner = { kind: "account", accountId } as const;
    expect(
      await application.claimAnonymousScan({ scanId, clientScopeHash: scope, accountId }),
    ).toEqual({ ok: true, value: { status: "claimed" } });
    // The claiming scope loses anonymous access; the owning account keeps it.
    expect(await application.readForPrincipal(anonymous, scanId)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await application.read(scanId, scope)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
    expect(await application.readForPrincipal(owner, scanId)).toMatchObject({
      ok: true,
      value: { id: scanId, status: "queued", accountId },
    });
    // No other account ever reaches it.
    expect(await application.readForPrincipal(otherAccount, scanId)).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });
  it("answers every denial with the same not_found and no other detail", async () => {
    const { application, submitScoped } = accountSetup();
    const scanId = await submitScoped();
    const denials = await Promise.all([
      application.readForPrincipal(otherAnonymous, scanId),
      application.readForPrincipal(account, scanId),
      application.readForPrincipal(otherAccount, scanId),
      application.readForPrincipal(anonymous, "missing"),
      // An unusable principal is never an account: it can only deny.
      application.readForPrincipal({ kind: "account", accountId: "bad id" }, scanId),
      application.readForPrincipal({ kind: "account" }, scanId),
      application.readForPrincipal({ kind: "anonymous", clientScopeHash: "not-a-hash" }, scanId),
      application.readForPrincipal(null, scanId),
      // A scoped job stays invisible to the historical no-cookie caller.
      application.read(scanId),
    ]);
    for (const denial of denials)
      expect(denial).toEqual({
        ok: false,
        error: publicScanError("not_found", "waiting"),
        fields: [],
      });
    // Only the malformed job identifier is reported as a field, and nothing else is.
    expect(await application.readForPrincipal(account, "bad id")).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
      fields: ["id"],
    });
  });
  it("resolves an external identity idempotently without ever returning it", async () => {
    const { application } = accountSetup();
    const first = await application.resolveAccount(identity);
    if (!first.ok) throw new Error("Missing account");
    expect(first.value.status).toBe("created");
    const replay = await application.resolveAccount({ ...identity });
    expect(replay).toEqual({
      ok: true,
      value: { status: "existing", accountId: first.value.accountId },
    });
    expect(await application.findAccount(identity)).toEqual({
      ok: true,
      value: { status: "found", accountId: first.value.accountId },
    });
    expect(await application.findAccount({ provider: "oidc", subject: "absent" })).toEqual({
      ok: true,
      value: { status: "not_found" },
    });
    for (const invalid of [
      { provider: "OIDC", subject: "subject-1" },
      { provider: "oidc", subject: "with space" },
      { provider: "oidc", subject: "subject-1", email: "a@b.test" },
      {},
      null,
      "oidc",
    ]) {
      expect(await application.resolveAccount(invalid)).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      });
      expect(await application.findAccount(invalid)).toMatchObject({
        ok: false,
        error: { code: "invalid_input" },
      });
    }
    // Neither the identity nor anything derived from its values crosses the boundary.
    for (const result of [first, replay, await application.findAccount(identity)]) {
      const serialized = JSON.stringify(result);
      expect(serialized).not.toContain(identity.provider);
      expect(serialized).not.toContain(identity.subject);
    }
  });
  it("claims idempotently and reports every other input as not_found", async () => {
    const { application, repository, submitScoped, resolve } = accountSetup();
    const scanId = await submitScoped();
    const accountId = await resolve();
    const rivalAccountId = await resolve({ provider: "oidc", subject: "subject-2" });
    const claim = { scanId, clientScopeHash: scope, accountId };
    expect(await application.claimAnonymousScan(claim)).toEqual({
      ok: true,
      value: { status: "claimed" },
    });
    const claimed = await repository.findJob(scanId);
    expect(await application.claimAnonymousScan(claim)).toEqual({
      ok: true,
      value: { status: "claimed" },
    });
    expect(await repository.findJob(scanId)).toEqual(claimed);
    for (const denied of [
      { ...claim, clientScopeHash: otherScope },
      { ...claim, scanId: "missing" },
      // A real, different account can never take over an already claimed scan.
      { ...claim, accountId: rivalAccountId },
    ])
      expect(await application.claimAnonymousScan(denied)).toEqual({
        ok: true,
        value: { status: "not_found" },
      });
    // A malformed scope reveals nothing; a malformed scan identifier is an input error.
    expect(
      await application.claimAnonymousScan({ ...claim, clientScopeHash: "not-a-hash" }),
    ).toEqual({ ok: false, error: publicScanError("not_found", "waiting"), fields: [] });
    expect(await application.claimAnonymousScan({ ...claim, scanId: "bad id" })).toMatchObject({
      ok: false,
      error: { code: "invalid_input" },
      fields: ["id"],
    });
    expect(await application.claimAnonymousScan({ ...claim, accountId: "bad id" })).toEqual({
      ok: false,
      error: publicScanError("not_found", "waiting"),
      fields: [],
    });
    expect(await repository.findJob(scanId)).toEqual(claimed);
  });
  it("sanitizes repository failures for every account operation", async () => {
    const cause = new Error("postgresql://user:secret@private/db SELECT subject");
    const operations = [
      (application: ReturnType<typeof accountSetup>["application"]) =>
        application.resolveAccount(identity),
      (application: ReturnType<typeof accountSetup>["application"]) =>
        application.findAccount(identity),
      (application: ReturnType<typeof accountSetup>["application"]) =>
        application.claimAnonymousScan({
          scanId: "job-1",
          clientScopeHash: scope,
          accountId: "account-1",
        }),
    ];
    for (const operation of operations)
      for (const unavailable of [true, false]) {
        const { application, repository } = accountSetup();
        const failure = unavailable
          ? new RepositoryUnavailableError(cause)
          : new Error("Repository temporarily unavailable", { cause });
        // Every account entry point fails closed with a fixed code, never with a cause.
        for (const method of [
          "createOrResolveAccount",
          "findAccountId",
          "claimAnonymousScan",
        ] as const)
          vi.spyOn(repository, method).mockRejectedValue(failure);
        const result = await operation(application);
        expect(result).toMatchObject({
          ok: false,
          error: {
            code: unavailable ? "repository_unavailable" : "internal_error",
            retryable: unavailable,
          },
        });
        expect(JSON.stringify(result)).not.toMatch(/postgresql|secret|private|SELECT|stack|cause/);
      }
  });
});
