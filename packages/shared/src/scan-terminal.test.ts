import { describe, expect, it } from "vitest";
import { scanReportSchema, observedEvidenceSchema, evaluationOutcomeSchema } from "./domain.js";
import { deriveScanTerminalStatus } from "./scan-lifecycle.js";

const time = "2026-09-19T10:00:00Z";
function evidence(data: Record<string, string | number | boolean | null>, transport = false) {
  return observedEvidenceSchema.parse({
    id: "observation",
    scanJobId: "job",
    sourceUrl: "https://example.com/",
    observedAt: time,
    kind: transport ? "transport" : "other",
    observation: "Synthetic observation",
    collectionMethod: "automatic",
    collector: { id: transport ? "http-transport" : "html-static", version: "1.0.0" },
    data,
  });
}
const summary = {
  recordType: "scan",
  origin: "https://example.com/",
  pagesAttempted: 1,
  pagesObserved: 1,
  pendingUrls: 0,
  queueTruncated: false,
  status: "complete",
  reason: null,
};
const page = {
  recordType: "page",
  transportEvidenceId: null,
  requestedUrl: "https://example.com/",
  finalUrl: "https://example.com/",
  origin: "https://example.com/",
  statusCode: 200,
  contentType: "text/html",
  charset: "utf-8",
  bytesRead: 20,
  bodySha256: "a".repeat(64),
  title: "Example",
  titleTruncated: false,
  language: "en",
  analysisStatus: "complete",
  reason: null,
  parseErrors: 0,
  linksObserved: 1,
  linksRetained: 1,
  formsObserved: 0,
  formsRetained: 0,
  resourcesObserved: 0,
  resourcesRetained: 0,
  indicatorsObserved: 0,
  indicatorsRetained: 0,
  truncated: false,
  baseIgnored: false,
};
function report(items = [evidence(summary)]) {
  return scanReportSchema.parse({
    schemaVersion: "1.0.0",
    job: {
      id: "job",
      status: "completed",
      createdAt: time,
      startedAt: time,
      finishedAt: time,
      request: {
        url: "https://example.com/",
        operatorCountry: "IT",
        targetMarkets: [{ kind: "worldwide" }],
      },
    },
    generatedAt: time,
    evidence: items,
    rules: [],
    evaluations: [],
    findings: [],
    limitations: ["Informational audit, not legal assessment."],
    disclaimer:
      "Audit informativo: non costituisce consulenza legale né certificazione di conformità.",
  });
}
describe("terminal scan semantics", () => {
  it("completes a valid report without technical loss, regardless of textual limitations", () => {
    const value = report();
    value.limitations = ["page_limit timeout privacy absent manual review"];
    expect(deriveScanTerminalStatus(value)).toBe("completed");
  });
  it("preserves an explicit incomplete coverage declaration", () => {
    const value = report();
    value.job.status = "partial";
    expect(deriveScanTerminalStatus(value)).toBe("partial");
  });
  it.each([
    { status: "partial" },
    { pendingUrls: 2 },
    { queueTruncated: true },
    { pagesObserved: 0 },
  ])("maps structured collection loss %j", (changes) => {
    expect(deriveScanTerminalStatus(report([evidence({ ...summary, ...changes })]))).toBe(
      "partial",
    );
  });
  it.each([
    { analysisStatus: "partial" },
    { analysisStatus: "error", reason: "tls_error" },
    { analysisStatus: "not_analyzable" },
    { truncated: true },
    { titleTruncated: true },
    { parseErrors: 1 },
    { linksObserved: 2 },
  ])("maps nonfatal page loss %j with a valid report", (changes) => {
    expect(deriveScanTerminalStatus(report([evidence({ ...page, ...changes })]))).toBe("partial");
  });
  it.each(["response_too_large", "scan_limit_exceeded", "timeout", "network_error"])(
    "retains a report with nonfatal transport interruption %s",
    (errorCode) => {
      expect(deriveScanTerminalStatus(report([evidence({ partial: true, errorCode }, true)]))).toBe(
        "partial",
      );
    },
  );
  it.each([undefined, null, {}, { job: { status: "failed" } }])(
    "fails without a valid report: %j",
    (value) => {
      expect(deriveScanTerminalStatus(value)).toBe("failed");
    },
  );
  it("fails on invalid specialized evidence instead of hiding malformed data", () => {
    expect(deriveScanTerminalStatus(report([evidence({ recordType: "page" })]))).toBe("failed");
  });
  it("ignores textual observations of document absence", () => {
    // Legacy reports still parse; status derivation does not reinterpret their textual observations.
    const value = report([evidence({ ...summary, reason: "privacy_not_observed" })]);
    expect(deriveScanTerminalStatus(value)).toBe("completed");
    expect(scanReportSchema.parse(value)).toEqual(value);
  });
  it.each(evaluationOutcomeSchema.options)(
    "assessment outcome %s never determines completeness",
    (outcome) => {
      const value = report();
      const jurisdiction = { code: "global", kind: "global" as const, name: "Synthetic" };
      value.rules = [
        {
          id: "synthetic",
          version: "1.0.0",
          title: "Synthetic control",
          jurisdiction,
          normativeSources: [
            {
              title: "Synthetic reference",
              url: "https://example.com/reference",
              reference: "Test only",
              retrievedAt: time,
            },
          ],
          validFrom: "2026-09-19",
          checkMode: "automatic",
          requiredEvidenceKinds: ["other"],
          applicabilityNotes: "Test only",
          limitations: "Test only",
        },
      ];
      value.evaluations = [
        {
          id: "evaluation",
          scanJobId: "job",
          ruleId: "synthetic",
          ruleVersion: "1.0.0",
          jurisdiction,
          evaluatedAt: time,
          method: "automatic",
          outcome,
          evidenceIds: ["observation"],
          risk:
            outcome === "potential_concern"
              ? "high"
              : outcome === "no_concern_observed"
                ? "none_detected"
                : null,
          confidence: "low",
          rationale: "Synthetic assessment, not a completeness signal",
          requiresHumanReview: true,
        },
      ];
      expect(scanReportSchema.safeParse(value).success).toBe(true);
      expect(deriveScanTerminalStatus(value)).toBe("completed");
    },
  );
  it("is order independent, deterministic and does not mutate the report", () => {
    const first = evidence(summary);
    const second = { ...evidence({ ...page, truncated: true }), id: "page" };
    const value = report([first, second]);
    const original = structuredClone(value);
    expect(deriveScanTerminalStatus(value)).toBe("partial");
    expect(deriveScanTerminalStatus({ ...value, evidence: [...value.evidence].reverse() })).toBe(
      "partial",
    );
    expect(value).toEqual(original);
  });
});
