import { describe, expect, it } from "vitest";
import {
  summarizeEvaluations,
  type EvaluationRun,
  type RuleEvaluation,
  type ScanReport,
} from "./domain.js";
import { AUDIT_DISCLAIMER } from "./identity.js";
import {
  previewMessageLevel,
  projectReportPreview,
  redactedHostname,
  REPORT_PREVIEW_LIMITATIONS,
  REPORT_PREVIEW_MESSAGES,
  reportPreviewSchema,
} from "./report-preview.js";
import { managedScanJobSchema, publicScanError } from "./scan-lifecycle.js";

/**
 * The free projection is the only terminal payload an unentitled caller ever receives, so its
 * closed shape IS the guarantee. These tests therefore attack the boundary rather than describe
 * it: the synthetic report below carries one marker for every value the projection must never
 * reproduce — a rule identifier, a title, a rationale, an observation, a source, a suggested
 * correction and a finding — and the serialization assertions are made against those exact
 * strings. Nothing here reaches the network, a database or a payment provider.
 */

const URL = "https://example.com/private/path?token=SECRET";
const STARTED_AT = "2026-09-20T09:00:00.000Z";
const FINISHED_AT = "2026-09-20T09:05:00.000Z";

const evaluation: RuleEvaluation = {
  id: "evaluation-1",
  scanJobId: "preview-1",
  ruleId: "consent.eu.cookie-policy-findability",
  ruleVersion: "1.0.0",
  jurisdiction: { code: "EU", kind: "supranational", name: "Unione europea (UE27)" },
  evaluatedAt: FINISHED_AT,
  method: "automatic",
  outcome: "potential_concern",
  evidenceIds: ["evidence-1"],
  risk: "medium",
  confidence: "high",
  rationale: "SECRET_RATIONALE",
  requiresHumanReview: false,
};

/** Version 1.1.0 metadata: the projection must read its summary, never recompute a different one. */
const evaluationRun: EvaluationRun = {
  catalogVersion: "1.4.0",
  engineVersion: "1.0.0",
  jurisdictionRegistryVersion: "1.0.0",
  evaluatedAt: FINISHED_AT,
  applicability: [
    {
      ruleId: "consent.eu.cookie-policy-findability",
      ruleVersion: "1.0.0",
      status: "applicable",
      reason: "target_market",
      rationale: "SECRET_APPLICABILITY",
    },
  ],
  consideredRules: ["consent.eu.cookie-policy-findability@1.0.0"],
  appliedRules: ["consent.eu.cookie-policy-findability@1.0.0"],
  notApplicableRules: [],
  undeterminedRules: [],
  evidenceIds: ["evidence-1"],
  coverageWarnings: [],
  summary: summarizeEvaluations([evaluation], []),
};

const report: ScanReport = {
  schemaVersion: "1.1.0",
  evaluationRun,
  job: {
    id: "preview-1",
    request: { url: URL, operatorCountry: "IT", targetMarkets: [{ kind: "worldwide" }] },
    status: "completed",
    createdAt: STARTED_AT,
    startedAt: STARTED_AT,
    finishedAt: FINISHED_AT,
  },
  generatedAt: FINISHED_AT,
  evidence: [
    {
      id: "evidence-1",
      scanJobId: "preview-1",
      kind: "other",
      sourceUrl: URL,
      observedAt: "2026-09-20T09:02:00.000Z",
      observation: "SECRET_OBSERVATION",
      data: {},
      collectionMethod: "automatic",
      collector: { id: "collector", version: "1.0.0" },
    },
  ],
  rules: [
    {
      id: "consent.eu.cookie-policy-findability",
      version: "1.0.0",
      title: "SECRET_RULE_TITLE",
      jurisdiction: { code: "EU", kind: "supranational", name: "Unione europea (UE27)" },
      normativeSources: [
        {
          title: "SECRET_SOURCE_TITLE",
          url: "https://example.com/source",
          reference: "Art. 1",
          retrievedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
      validFrom: "2026-01-01",
      checkMode: "automatic",
      requiredEvidenceKinds: ["other"],
      applicabilityNotes: "SECRET_NOTES",
      limitations: "SECRET_LIMITS",
      suggestedCorrection: "SECRET_SUGGESTION",
    },
  ],
  evaluations: [evaluation],
  findings: [
    {
      id: "finding-1",
      evaluationId: "evaluation-1",
      title: "SECRET_FINDING_TITLE",
      interpretation: "SECRET_INTERPRETATION",
      suggestedCorrections: ["SECRET_CORRECTION"],
      humanReviewQuestions: ["SECRET_QUESTION"],
    },
  ],
  limitations: ["SECRET_LIMITATION"],
  disclaimer: AUDIT_DISCLAIMER,
};

const request = { url: URL, operatorCountry: "IT", targetMarkets: [{ kind: "worldwide" }] };

const job = managedScanJobSchema.parse({
  id: "preview-1",
  request,
  status: "completed",
  phase: "completed",
  catalogVersion: "1.4.0",
  createdAt: STARTED_AT,
  updatedAt: FINISHED_AT,
  attempt: 1,
  startedAt: STARTED_AT,
  finishedAt: FINISHED_AT,
  report,
});

const preview = projectReportPreview(job, "locked");
const serialized = JSON.stringify(preview);

describe("the closed preview contract", () => {
  it("carries exactly the allowlisted fields and nothing else", () => {
    expect(Object.keys(preview).sort()).toEqual([
      "catalogVersion",
      "commercial",
      "counts",
      "coverage",
      "destination",
      "disclaimer",
      "finishedAt",
      "limitations",
      "maxTechnicalRisk",
      "message",
      "requiresHumanReview",
      "schemaVersion",
      "status",
      "totalChecks",
    ]);
    expect(Object.keys(preview.counts).sort()).toEqual([
      "inconclusive",
      "manual_review_required",
      "no_concern_observed",
      "not_applicable",
      "potential_concern",
      "technical_error",
    ]);
  });

  it("rejects an unknown key, so the shape itself forbids a later addition", () => {
    for (const extra of [
      { rules: [] },
      { evaluations: [evaluation] },
      { findings: [] },
      { evidence: [] },
      { report: {} },
      { prompt: "text" },
      { rulesCount: 1 },
      { price: 890 },
    ])
      expect(reportPreviewSchema.safeParse({ ...preview, ...extra }).success).toBe(false);
  });

  it("accepts a message, a limitation list or a disclaimer only when it is the canonical one", () => {
    expect(reportPreviewSchema.safeParse(preview).success).toBe(true);
    expect(
      reportPreviewSchema.safeParse({ ...preview, message: "Nessun problema rilevato." }).success,
    ).toBe(false);
    expect(
      reportPreviewSchema.safeParse({ ...preview, limitations: ["Solo questa."] }).success,
    ).toBe(false);
    expect(
      reportPreviewSchema.safeParse({ ...preview, disclaimer: "Nessuna garanzia." }).success,
    ).toBe(false);
    expect(
      reportPreviewSchema.safeParse({
        ...preview,
        limitations: [...REPORT_PREVIEW_LIMITATIONS, "Extra"],
      }).success,
    ).toBe(false);
    // The canonical list is exactly the one constant, always in the same order.
    expect(preview.limitations).toEqual([...REPORT_PREVIEW_LIMITATIONS]);
    expect(Object.values(REPORT_PREVIEW_MESSAGES)).toContain(preview.message);
  });

  it("rejects counts that do not account for every evaluated control", () => {
    expect(
      reportPreviewSchema.safeParse({
        ...preview,
        counts: { ...preview.counts, potential_concern: preview.counts.potential_concern + 1 },
      }).success,
    ).toBe(false);
    expect(
      reportPreviewSchema.safeParse({ ...preview, totalChecks: preview.totalChecks + 1 }).success,
    ).toBe(false);
    expect(
      reportPreviewSchema.safeParse({ ...preview, totalChecks: preview.totalChecks - 1 }).success,
    ).toBe(false);
  });

  it("never declares complete coverage for a partial scan", () => {
    const partial = managedScanJobSchema.parse({
      ...job,
      status: "partial",
      report: { ...report, job: { ...report.job, status: "partial" } },
    });
    expect(projectReportPreview(partial, "unlocked").coverage).toBe("partial");
    expect(
      reportPreviewSchema.safeParse({ ...preview, status: "partial", coverage: "complete" })
        .success,
    ).toBe(false);
    expect(reportPreviewSchema.safeParse({ ...preview, coverage: "partial" }).success).toBe(true);
  });
});

describe("nothing from the report reaches the projection", () => {
  it("serializes without identifiers, titles, rationale, evidence, sources or suggestions", () => {
    for (const secret of [
      "consent.eu.cookie-policy-findability",
      "SECRET_RULE_TITLE",
      "SECRET_RATIONALE",
      "SECRET_APPLICABILITY",
      "SECRET_NOTES",
      "SECRET_LIMITS",
      "SECRET_OBSERVATION",
      "SECRET_SOURCE_TITLE",
      "SECRET_SUGGESTION",
      "SECRET_FINDING_TITLE",
      "SECRET_INTERPRETATION",
      "SECRET_CORRECTION",
      "SECRET_QUESTION",
      "SECRET_LIMITATION",
      "SECRET",
      "private/path",
    ])
      expect(serialized).not.toContain(secret);
  });

  it("carries only the bare host name as its destination", () => {
    expect(preview.destination).toBe("example.com");
    expect(redactedHostname("https://user:pass@example.com:8443/a/b?c=d#e")).toBe("example.com");
    expect(redactedHostname("https://Example.COM/Path?a=b#c")).toBe("example.com");
    expect(redactedHostname("https://[2001:db8::1]:8443/")).toBe("2001:db8::1");
    expect(redactedHostname("not a url")).toBeNull();
    expect(redactedHostname("")).toBeNull();
  });

  it("reads only aggregate values from the stored report", () => {
    expect(preview.totalChecks).toBe(1);
    expect(preview.counts.potential_concern).toBe(1);
    expect(preview.counts.no_concern_observed).toBe(0);
    expect(preview.maxTechnicalRisk).toBe("medium");
    expect(preview.requiresHumanReview).toBe(false);
    expect(preview.catalogVersion).toBe("1.4.0");
    expect(preview.finishedAt).toBe(FINISHED_AT);
    expect(preview.status).toBe("completed");
    expect(preview.schemaVersion).toBe("1.0.0");
    expect(preview.disclaimer).toBe(AUDIT_DISCLAIMER);
  });

  it("changes nothing but the commercial flag when the report is unlocked", () => {
    const unlocked = projectReportPreview(job, "unlocked");
    // The "blur" of the future interface is a presentation of this object: there is no second,
    // richer projection hiding behind the flag.
    expect({ ...unlocked, commercial: "locked" }).toEqual(preview);
    expect(unlocked.commercial).toBe("unlocked");
  });

  it("selects the general message by severity, never from report text", () => {
    const empty = summarizeEvaluations([], []).counts;
    expect(previewMessageLevel(empty, "complete")).toBe("no_concern_observed");
    expect(previewMessageLevel(empty, "partial")).toBe("partial_coverage");
    expect(previewMessageLevel(preview.counts, "complete")).toBe("attention");
    expect(previewMessageLevel({ ...empty, technical_error: 1 }, "complete")).toBe(
      "technical_error",
    );
    expect(previewMessageLevel({ ...empty, manual_review_required: 1 }, "complete")).toBe(
      "human_review",
    );
    expect(previewMessageLevel({ ...empty, inconclusive: 1 }, "partial")).toBe("human_review");
    // A concern outranks a technical error, and a technical error outranks a partial coverage.
    expect(
      previewMessageLevel({ ...empty, potential_concern: 1, technical_error: 1 }, "partial"),
    ).toBe("attention");
    // Every level is one canonical constant, and the projection carries exactly one of them.
    const messages = Object.values(REPORT_PREVIEW_MESSAGES);
    expect(new Set(messages).size).toBe(messages.length);
    expect(messages).toContain(preview.message);
    expect(messages.filter((message) => serialized.includes(message))).toHaveLength(1);
  });

  it("refuses a scan that is not terminal, and one without a stored report", () => {
    const queued = managedScanJobSchema.parse({
      id: "preview-2",
      request,
      status: "queued",
      phase: "waiting",
      catalogVersion: "1.4.0",
      createdAt: STARTED_AT,
      updatedAt: STARTED_AT,
      attempt: 0,
    });
    expect(() => projectReportPreview(queued, "locked")).toThrow(/terminal/);
    const failed = managedScanJobSchema.parse({
      id: "preview-3",
      request,
      status: "failed",
      phase: "finalizing",
      catalogVersion: "1.4.0",
      createdAt: STARTED_AT,
      updatedAt: FINISHED_AT,
      attempt: 1,
      startedAt: STARTED_AT,
      finishedAt: FINISHED_AT,
      error: publicScanError("timeout", "finalizing"),
    });
    expect(() => projectReportPreview(failed, "locked")).toThrow(/terminal/);
  });
});
