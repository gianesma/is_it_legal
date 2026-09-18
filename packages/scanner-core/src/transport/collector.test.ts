import { describe, expect, it, vi } from "vitest";
import { createScanJob, evaluateScanEvidence } from "../index.js";
import { createTransport } from "./engine.js";
import { collectorWithTransport } from "./collector.js";
import { SecureTransportError } from "./contracts.js";
import type { NetworkIo } from "./ports.js";

function fixture() {
  let hop = 0;
  const io: NetworkIo = {
    resolve: async () => ["8.8.8.8"],
    connect: async (url, selected) => ({
      remoteAddress: selected,
      tls:
        url.protocol === "https:"
          ? {
              protocol: "TLSv1.3",
              certificateValidFrom: "2026-01-01T00:00:00Z",
              certificateValidTo: "2027-01-01T00:00:00Z",
              certificateValidAtObservation: true,
            }
          : null,
      close() {},
      async send() {
        hop++;
        return {
          statusCode: hop === 1 ? 301 : 200,
          headers:
            hop === 1
              ? { location: "https://example.com/private?email=person" }
              : { "strict-transport-security": "secret-value", "set-cookie": "session=personal" },
          body: {
            async *[Symbol.asyncIterator]() {
              yield Buffer.from("body never retained");
            },
          },
        };
      },
    }),
  };
  const job = createScanJob(
    {
      url: "http://example.com/start?token=private",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "IT" }],
    },
    "job1",
    new Date().toISOString(),
  );
  return { io, job };
}
describe("transport-only evidence collector", () => {
  it("evaluates actual collector output offline with explicit scan and evaluation dates", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-18T09:00:30Z"));
    try {
      const { io, job } = fixture();
      const collected = await collectorWithTransport(() => createTransport(io)).collect(
        job,
        new AbortController().signal,
      );
      const report = evaluateScanEvidence({
        job: {
          ...job,
          status: "partial",
          startedAt: "2026-09-18T09:00:30Z",
          finishedAt: "2026-09-18T09:01:00Z",
        },
        evidence: collected.evidence,
        evaluatedAt: "2026-09-18T09:02:00Z",
        limitations: collected.limitations,
      });
      expect(report.evaluationRun?.summary.counts.no_concern_observed).toBe(4);
      expect(report.evaluationRun?.evidenceIds).toEqual(collected.evidence.map((item) => item.id));
      expect(JSON.stringify(report.evaluations)).not.toMatch(/secret-value|set-cookie|token=/);
    } finally {
      vi.useRealTimers();
    }
  });
  it("produces schema-valid facts, upgrade, redirects, TLS and HSTS without personal values", async () => {
    const { io, job } = fixture();
    const collector = collectorWithTransport(() => createTransport(io));
    const result = await collector.collect(job, new AbortController().signal);
    expect(result.coverage).toBe("partial"); // Whole-site audit remains incomplete.
    expect(result.evidence).toHaveLength(1);
    expect(result.evidence[0]).toMatchObject({
      kind: "transport",
      sourceUrl: "http://example.com/",
      scanJobId: "job1",
      collector: { id: "http-transport", version: "1.0.0" },
      data: {
        requestedUrl: "http://example.com/",
        finalUrl: "https://example.com/",
        httpToHttpsObserved: true,
        redirectCount: 1,
        statusCode: 200,
        hstsPresent: true,
        tlsProtocol: "TLSv1.3",
        certificateValidAtObservation: true,
        bytesRead: 38,
        partial: false,
      },
    });
    expect(JSON.stringify(result)).not.toMatch(
      /email|session=|set-cookie|secret-value|body never retained|token=/,
    );
    expect(result.limitations).not.toHaveLength(0);
  });
  it("keeps observed metadata and actual bytes on interruption", async () => {
    const { io, job } = fixture();
    io.connect = async (_url, selected) => ({
      remoteAddress: selected,
      tls: null,
      close() {},
      async send() {
        return {
          statusCode: 200,
          headers: {},
          body: {
            async *[Symbol.asyncIterator]() {
              yield Buffer.from("ok");
              throw new Error("https://user:secret@example.com/?personal=1");
            },
          },
        };
      },
    });
    const result = await collectorWithTransport(() => createTransport(io)).collect(
      job,
      new AbortController().signal,
    );
    expect(result.evidence[0]?.data).toMatchObject({
      statusCode: 200,
      partial: true,
      bytesRead: 2,
      errorCode: "network_error",
      finalUrl: null,
    });
    expect(JSON.stringify(result)).not.toMatch(/secret|personal/);
  });
  it("returns partial coverage with no invented evidence when cancelled before IO", async () => {
    const { job } = fixture();
    const collector = collectorWithTransport(() => ({
      request: vi.fn().mockRejectedValue(new SecureTransportError("cancelled")),
    }));
    const result = await collector.collect(job, new AbortController().signal);
    expect(result).toMatchObject({ coverage: "partial", evidence: [] });
    expect(result.limitations.join(" ")).toContain("cancelled");
  });
  it("creates a fresh transport session for every collection", async () => {
    const { io, job } = fixture();
    const factory = vi.fn(() => createTransport(io));
    const collector = collectorWithTransport(factory);
    await collector.collect(job, new AbortController().signal);
    await collector.collect(job, new AbortController().signal);
    expect(factory).toHaveBeenCalledTimes(2);
  });
});
