import { describe, expect, it } from "vitest";
import { createMemoryScanRepository } from "@site-compliance/database";
import {
  projectReportPreview,
  publicScanError,
  publicScanErrorCodeSchema,
  scanReportSchema,
  scanSubmissionSchema,
} from "@site-compliance/shared";
import type { ManagedScanJob } from "@site-compliance/shared";
import {
  createScanResponseV1Schema,
  readScanResponseV1Schema,
  readScanStatusResponseV1Schema,
  scanResourceV1Schema,
} from "@site-compliance/shared/scan-api-v1";
import { evaluateScanEvidence } from "../index.js";
import { createScanApplication } from "./index.js";
import {
  mapCreateScanRequestV1,
  mapScanApplicationErrorV1,
  mapScanDependencyUnavailableV1,
  presentCreateScanResultV1,
  presentReadReportResultV1,
  presentReadScanStatusResultV1,
  presentScanV1,
} from "./http-v1.js";

const time = "2026-09-20T08:00:00Z";
const request = scanSubmissionSchema.parse({
  url: "https://example.com/",
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "FR" }],
}).request;
function job(status: ManagedScanJob["status"] = "queued"): ManagedScanJob {
  const base = {
    id: "scan-1",
    request,
    catalogVersion: "1.1.0" as const,
    createdAt: time,
    updatedAt: time,
    idempotencyKey: "private-key",
  };
  if (status === "queued") return { ...base, status, phase: "waiting", attempt: 0 };
  if (status === "running")
    return { ...base, status, phase: "collecting_evidence", startedAt: time, attempt: 1 };
  if (status === "failed")
    return {
      ...base,
      status,
      phase: "collecting_evidence",
      startedAt: time,
      finishedAt: time,
      attempt: 1,
      error: publicScanError("connection_failed", "collecting_evidence"),
    };
  const report = evaluateScanEvidence({
    job: { id: base.id, request, status, createdAt: time, startedAt: time, finishedAt: time },
    evidence: [],
    evaluatedAt: time,
  });
  return {
    ...base,
    status,
    phase: "completed",
    startedAt: time,
    finishedAt: time,
    attempt: 1,
    report,
  };
}

describe("pure HTTP v1 presenters", () => {
  it("maps safe repository unavailability to the existing v1 503 envelope", () => {
    const result = {
      ok: false as const,
      error: publicScanError("repository_unavailable", "waiting"),
      fields: [],
    };
    expect(result.error.retryable).toBe(true);
    for (const response of [
      presentCreateScanResultV1(result),
      presentReadScanStatusResultV1(result),
      presentReadReportResultV1(result),
    ]) {
      expect(response).toMatchObject({
        status: 503,
        contentType: "application/problem+json",
        body: { code: "service_unavailable", apiVersion: "v1" },
      });
      expect(createScanResponseV1Schema.safeParse(response).success).toBe(true);
      expect(readScanResponseV1Schema.safeParse(response).success).toBe(true);
      expect(readScanStatusResponseV1Schema.safeParse(response).success).toBe(true);
      expect(response).not.toHaveProperty("headers");
      expect(JSON.stringify(response)).not.toMatch(/cause|stack|SQL|DATABASE_URL|postgresql/);
    }
    expect(mapScanApplicationErrorV1(new Error("repository_unavailable"), "read").status).toBe(500);
  });
  it("maps a rate limit to the generic 429 problem with only the integer Retry-After", () => {
    const result = {
      ok: false as const,
      error: publicScanError("rate_limited", "waiting", { retryAfterSeconds: 7 }),
      fields: [],
    };
    const response = presentCreateScanResultV1(result);
    expect(response).toMatchObject({
      status: 429,
      contentType: "application/problem+json",
      retryAfterSeconds: 7,
      body: {
        code: "rate_limited",
        apiVersion: "v1",
        type: "about:blank",
        title: "Troppe richieste",
        detail: "Troppe richieste. Riprova più tardi.",
      },
    });
    expect(createScanResponseV1Schema.safeParse(response).success).toBe(true);
    const serialized = JSON.stringify(response);
    expect(serialized).not.toMatch(/client|origin|hash|quota|url/i);
    expect(serialized).not.toContain("example.com");
  });
  it("maps body/header to the existing flat application command and deduplicates through the service", async () => {
    const mapped = mapCreateScanRequestV1(
      {
        ...request,
        url: "https://EXAMPLE.com:443/#ignored",
        targetMarkets: [...request.targetMarkets, ...request.targetMarkets],
      },
      { "Idempotency-Key": "Distinct-Key" },
    );
    if (!mapped.ok) throw new Error("Expected command");
    expect(mapped.command).toEqual({
      ...request,
      catalogVersion: "1.4.0",
      idempotencyKey: "Distinct-Key",
    });
    let id = 0;
    const application = createScanApplication({
      repository: createMemoryScanRepository(),
      executor: {
        async execute() {
          throw new Error("Must not execute");
        },
      },
      id: () => `scan-${++id}`,
      claimToken: () => "unused",
      clock: () => time,
    });
    const first = await application.submit(mapped.command);
    const second = await application.submit(mapped.command);
    expect(first).toMatchObject({ ok: true, value: { reused: false } });
    expect(second).toMatchObject({ ok: true, value: { reused: true } });
    expect(presentCreateScanResultV1(first)).toEqual(presentCreateScanResultV1(second));
    expect(presentCreateScanResultV1(first)).toMatchObject({
      status: 202,
      body: { scanId: "scan-1", disposition: "accepted" },
    });
    const anonymous = { kind: "anonymous" as const, clientScopeHash: "a".repeat(64) };
    expect(
      presentReadScanStatusResultV1(await application.readStatus(anonymous, "absent")),
    ).toMatchObject({
      status: 404,
    });
    expect(
      presentReadScanStatusResultV1(await application.readStatus(anonymous, "bad/id")),
    ).toMatchObject({
      status: 400,
      body: { errors: [{ field: "scanId" }] },
    });
    expect(
      presentCreateScanResultV1(
        await application.submit({ ...mapped.command, operatorCountry: "GB" }),
      ),
    ).toMatchObject({ status: 409 });
  });
  it("omits missing idempotency and redacts invalid bodies and header values", () => {
    const result = mapCreateScanRequestV1(request, {});
    if (!result.ok) throw new Error("Expected command");
    expect(Object.hasOwn(result.command, "idempotencyKey")).toBe(false);
    const invalid = mapCreateScanRequestV1(
      { ...request, url: "http://localhost/secret", "SQL secret": "password" },
      { "Idempotency-Key": "bad\nsecret" },
    );
    expect(invalid).toMatchObject({ ok: false, response: { status: 400 } });
    expect(JSON.stringify(invalid)).not.toMatch(/secret|password|localhost|SQL/);
    expect(
      mapCreateScanRequestV1({ ...request, catalogVersion: "secret-version" }, {}),
    ).toMatchObject({
      ok: false,
      response: { status: 400, body: { code: "unsupported_catalog" } },
    });
  });
  it.each(["queued", "running", "completed", "partial", "failed"] as const)(
    "projects %s without ownership or inapplicable fields",
    (status) => {
      const original = {
        ...job(status),
        ownershipToken: "token-secret",
        workerId: "worker-secret",
        leaseExpiresAt: time,
        fingerprint: "hash-secret",
        stack: "stack-secret",
        headers: { Authorization: "secret" },
        resolvedIp: "10.0.0.1",
        tls: "internal",
        localPath: "C:/private",
      };
      const before = structuredClone(original);
      const resource = presentScanV1(original);
      expect(resource.status).toBe(status);
      expect(resource.createdAt).toBe("2026-09-20T08:00:00.000Z");
      expect(resource.updatedAt).toBe(resource.createdAt);
      expect(Object.hasOwn(resource, "report")).toBe(
        status === "completed" || status === "partial",
      );
      expect(Object.hasOwn(resource, "error")).toBe(status === "failed");
      expect(JSON.stringify(resource)).not.toMatch(
        /secret|ownership|workerId|lease|fingerprint|stack|headers|resolvedIp|localPath|idempotencyKey/,
      );
      expect(resource).toEqual(presentScanV1(original));
      expect(original).toEqual(before);
      const preview =
        original.status === "completed" || original.status === "partial"
          ? projectReportPreview(original, "locked")
          : null;
      const statusResponse = presentReadScanStatusResultV1({
        ok: true,
        value: { job: original, preview, decision: { outcome: "locked", reason: "none" } },
      });
      expect(statusResponse.status).toBe(200);
      expect(readScanStatusResponseV1Schema.safeParse(statusResponse).success).toBe(true);
      // The status projection never carries the complete report, in any lifecycle state.
      expect(JSON.stringify(statusResponse)).not.toContain('"report"');
      expect(JSON.stringify(statusResponse)).not.toMatch(
        /secret|ownership|workerId|lease|fingerprint|stack|headers|resolvedIp|localPath|idempotencyKey/,
      );
      if (resource.status === "completed" || resource.status === "partial")
        expect(
          readScanResponseV1Schema.safeParse(
            presentReadReportResultV1({
              ok: true,
              value: {
                outcome: "unlocked",
                job: job(resource.status),
                report: resource.report,
              },
            }),
          ).success,
        ).toBe(true);
      if (resource.status === "failed")
        expect(resource.error).toEqual(publicScanError("connection_failed", "collecting_evidence"));
      if (resource.status === "completed" || resource.status === "partial") {
        expect(resource.report.job.status).toBe(status);
        expect(resource.report.evaluationRun?.summary.hasUndetermined).toBe(true);
        resource.report.limitations.push("Mutated output");
        expect(original).toEqual(before);
      }
    },
  );
  it("serializes offsets in UTC without consulting a clock", () => {
    const value = job();
    value.createdAt = "2026-09-20T10:00:00+02:00";
    value.updatedAt = value.createdAt;
    expect(presentScanV1(value).createdAt).toBe("2026-09-20T08:00:00.000Z");
  });
  it("keeps an idempotent terminal submission an acceptance acknowledgement", () => {
    const response = presentCreateScanResultV1({
      ok: true,
      value: { job: job("completed"), reused: true },
    });
    expect(response.status).toBe(202);
    expect(response.body).toEqual({ apiVersion: "v1", scanId: "scan-1", disposition: "accepted" });
  });
  it("accepts a historical report and removes free-form evidence payloads and artifact references", () => {
    const value = job("completed");
    value.catalogVersion = "1.0.0";
    value.report = scanReportSchema.parse({
      schemaVersion: "1.0.0",
      job: {
        id: value.id,
        request,
        status: "completed",
        createdAt: time,
        startedAt: time,
        finishedAt: time,
      },
      generatedAt: time,
      rules: [],
      evaluations: [],
      findings: [],
      limitations: ["Historical synthetic report"],
      disclaimer:
        "Audit informativo: non costituisce consulenza legale né certificazione di conformità.",
      evidence: [
        {
          id: "e1",
          scanJobId: value.id,
          kind: "transport",
          sourceUrl: request.url,
          observedAt: time,
          observation: "Synthetic fact",
          data: {
            resolvedIp: "10.0.0.1",
            token: "secret",
            sql: "SELECT private",
            stack: "private",
          },
          artifact: { reference: "C:/secret", sha256: "a".repeat(64) },
          collectionMethod: "automatic",
          collector: { id: "legacy", version: "1.0.0" },
        },
      ],
    });
    const original = structuredClone(value);
    const output = presentScanV1(value);
    if (output.status !== "completed") throw new Error("Expected report");
    expect(output.report.schemaVersion).toBe("1.0.0");
    expect(scanReportSchema.safeParse(output.report).success).toBe(true);
    expect(output.report.evidence[0]?.data).toEqual({});
    expect(Object.hasOwn(output.report, "evaluationRun")).toBe(false);
    expect(JSON.stringify(output)).not.toMatch(/secret|10\.0\.0\.1|SELECT|private|artifact/);
    expect(value).toEqual(original);
  });
  it("rejects invalid state payloads and sanitizes presenter failures", () => {
    const queued = presentScanV1(job());
    expect(
      scanResourceV1Schema.safeParse({ ...queued, report: job("completed").report }).success,
    ).toBe(false);
    const completed = job("completed");
    delete completed.report;
    expect(
      presentReadScanStatusResultV1({
        ok: true,
        value: { job: completed, preview: null, decision: { outcome: "locked", reason: "none" } },
      }),
    ).toMatchObject({
      status: 500,
      body: { code: "internal_error" },
    });
    const partial = presentScanV1(job("partial"));
    expect(scanResourceV1Schema.safeParse({ ...partial, status: "completed" }).success).toBe(false);
  });
  it.each(publicScanErrorCodeSchema.options)(
    "maps application code %s exhaustively with fixed public messages",
    (code) => {
      const limited = code === "rate_limited";
      const expected =
        code === "invalid_input" || code === "unsupported_catalog"
          ? 400
          : code === "idempotency_conflict"
            ? 409
            : code === "repository_unavailable"
              ? 503
              : limited
                ? 429
                : 500;
      const response = mapScanApplicationErrorV1(
        publicScanError(code, "waiting", limited ? { retryAfterSeconds: 5 } : undefined),
        "create",
      );
      expect(response.status).toBe(expected);
      if (limited) expect(response).toMatchObject({ retryAfterSeconds: 5 });
    },
  );
  it("maps unavailable dependencies to 503 and unknown exceptions to generic 500", () => {
    const unavailable = mapScanDependencyUnavailableV1();
    expect(unavailable).toMatchObject({ status: 503, body: { code: "service_unavailable" } });
    expect(createScanResponseV1Schema.safeParse(unavailable).success).toBe(true);
    expect(readScanResponseV1Schema.safeParse(unavailable).success).toBe(true);
    for (const error of [
      new Error("SELECT token FROM secret", { cause: "postgres://password" }),
      { code: "repository_unavailable", stack: "secret", sql: "SELECT" },
      { code: "timeout", message: "private", token: "secret" },
      null,
    ]) {
      const output = mapScanApplicationErrorV1(error, "read");
      expect(output).toMatchObject({ status: 500, body: { code: "internal_error" } });
      expect(JSON.stringify(output)).not.toMatch(
        /SELECT|token|secret|postgres|password|stack|cause|private/,
      );
    }
  });
  it("redacts unknown validation fields and emits no undefined values", () => {
    const response = mapScanApplicationErrorV1(
      publicScanError("invalid_input", "waiting"),
      "create",
      ["url", "url", "idempotencyKey", "token=secret", "stack"],
    );
    expect(response.body.errors).toEqual([
      { field: "url", code: "invalid" },
      { field: "Idempotency-Key", code: "invalid" },
    ]);
    for (const output of [
      response,
      presentScanV1(job()),
      presentScanV1(job("completed")),
      mapScanApplicationErrorV1(undefined, "create"),
    ]) {
      expect(output).toStrictEqual(JSON.parse(JSON.stringify(output)));
    }
  });
});
