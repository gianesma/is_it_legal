import { describe, expect, it } from "vitest";
import { catalogRuleSchema } from "@site-compliance/shared";
import type { CatalogRule, ObservedEvidence, ScanJob } from "@site-compliance/shared";
import {
  defineCatalog,
  technicalCatalog,
  evaluateCatalog,
  resolveApplicability,
  jurisdictionWarnings,
  JURISDICTION_GROUPS,
} from "./index.js";
import type { RuleDefinition } from "./catalog.js";

const time = "2026-09-18T09:00:00Z";
const job: ScanJob = {
  id: "scan",
  request: {
    url: "https://example.com/",
    operatorCountry: "IT",
    targetMarkets: [{ kind: "country", countryCode: "FR" }],
  },
  status: "partial",
  createdAt: time,
  startedAt: time,
  finishedAt: "2026-09-18T09:01:00Z",
};
function evidence(overrides: ObservedEvidence["data"] = {}): ObservedEvidence {
  return {
    id: "transport",
    scanJobId: job.id,
    kind: "transport",
    sourceUrl: "https://example.com/",
    observedAt: "2026-09-18T09:00:30Z",
    observation: "Offline synthetic fixture",
    collectionMethod: "automatic",
    collector: { id: "http-transport", version: "1.0.0" },
    data: {
      requestedUrl: "https://example.com/",
      finalUrl: "https://example.com/",
      partial: false,
      errorCode: null,
      statusCode: 200,
      hstsPresent: true,
      tlsProtocol: "TLSv1.3",
      certificateValidFrom: "2026-01-01T00:00:00Z",
      certificateValidTo: "2027-01-01T00:00:00Z",
      certificateValidAtObservation: true,
      redirectCount: 0,
      "hop.0.url": "https://example.com/",
      "hop.0.statusCode": 200,
      "hop.0.complete": true,
      "hop.0.redirectTo": null,
      ...overrides,
    },
  };
}
const input = (items: ObservedEvidence[] = [evidence()]) => ({
  job,
  evidence: items,
  evaluatedAt: "2026-09-18T09:02:00Z",
});
function definition(changes: Partial<CatalogRule> = {}): RuleDefinition {
  const original = technicalCatalog.rules[0];
  if (!original) throw new Error("Missing catalog");
  return { ...original, metadata: { ...original.metadata, id: "synthetic.scope", ...changes } };
}
function rule(changes: Partial<CatalogRule> = {}) {
  return definition(changes).metadata;
}
function check(id: string, data: ObservedEvidence["data"] = {}) {
  const result = evaluateCatalog(input([evidence(data)]));
  const evaluation = result.evaluations.find((item) => item.ruleId === `transport.${id}`);
  if (!evaluation) throw new Error("Missing evaluation");
  return evaluation;
}

describe("deterministic applicability", () => {
  it("applies global rules independently of country knowledge", () => {
    expect(
      resolveApplicability(rule(), { ...job.request, operatorCountry: "US" }, time),
    ).toMatchObject({ status: "applicable", reason: "global" });
  });
  it.each(["operator", "target_market"] as const)(
    "matches the declared %s independently",
    (basis) => {
      const countries = basis === "operator" ? ["IT"] : ["FR"];
      expect(
        resolveApplicability(
          rule({ scope: { kind: "geographic", basis, countries, groups: [] } }),
          job.request,
          time,
        ),
      ).toMatchObject({ status: "applicable", reason: basis });
      expect(
        resolveApplicability(
          rule({
            scope: {
              kind: "geographic",
              basis,
              countries: basis === "operator" ? ["FR"] : ["IT"],
              groups: [],
            },
          }),
          job.request,
          time,
        ).status,
      ).toBe("not_applicable");
    },
  );
  it("supports the centralized EU group, but does not include GB in EU", () => {
    expect(JURISDICTION_GROUPS.EU).toHaveLength(27);
    expect(new Set(JURISDICTION_GROUPS.EU).size).toBe(27);
    expect(JURISDICTION_GROUPS.EU).not.toContain("GB");
    const eu = rule({
      scope: { kind: "geographic", basis: "operator", countries: [], groups: ["EU"] },
    });
    expect(resolveApplicability(eu, job.request, time).status).toBe("applicable");
    expect(resolveApplicability(eu, { ...job.request, operatorCountry: "GB" }, time).status).toBe(
      "not_applicable",
    );
  });
  it("expands a region target without confusing it with operator country", () => {
    const scoped = rule({
      scope: { kind: "geographic", basis: "target_market", countries: ["DE"], groups: [] },
    });
    expect(
      resolveApplicability(
        scoped,
        { ...job.request, operatorCountry: "GB", targetMarkets: [{ kind: "region", code: "EU" }] },
        time,
      ).reason,
    ).toBe("target_market");
  });
  it("worldwide selects all supported active scopes and warns about coverage", () => {
    const request = { ...job.request, targetMarkets: [{ kind: "worldwide" as const }] };
    const scoped = rule({
      scope: { kind: "geographic", basis: "operator", countries: ["GB"], groups: [] },
    });
    expect(resolveApplicability(scoped, request, time).reason).toBe("worldwide");
    expect(jurisdictionWarnings(request).join(" ")).toContain("manual review");
    expect(resolveApplicability({ ...scoped, status: "retired" }, request, time).status).toBe(
      "not_applicable",
    );
    expect(
      resolveApplicability(
        {
          ...scoped,
          scope: { kind: "geographic", basis: "either", countries: ["US"], groups: [] },
        },
        request,
        time,
      ).status,
    ).toBe("unknown");
  });
  it.each([
    { kind: "country" as const, countryCode: "US" },
    { kind: "region" as const, code: "UNKNOWN" },
  ])("retains unsupported target jurisdictions: %j", (market) => {
    const request = { ...job.request, targetMarkets: [market] };
    expect(
      resolveApplicability(
        rule({
          scope: { kind: "geographic", basis: "target_market", countries: ["IT"], groups: [] },
        }),
        request,
        time,
      ).status,
    ).toBe("unknown");
    expect(jurisdictionWarnings(request)).not.toHaveLength(0);
  });
  it("returns unknown for unsupported operator or rule group", () => {
    expect(
      resolveApplicability(
        rule({ scope: { kind: "geographic", basis: "operator", countries: ["IT"], groups: [] } }),
        { ...job.request, operatorCountry: "US" },
        time,
      ).status,
    ).toBe("unknown");
    expect(
      resolveApplicability(
        rule({
          scope: { kind: "geographic", basis: "either", countries: [], groups: ["UNKNOWN"] },
        }),
        job.request,
        time,
      ).status,
    ).toBe("unknown");
  });
  it.each(["draft", "retired"] as const)("excludes %s entries", (status) =>
    expect(resolveApplicability(rule({ status }), job.request, time).reason).toBe("inactive"),
  );
  it("uses scan date with inclusive boundaries, not the current clock", () => {
    const scoped = rule({ validFrom: "2026-09-18", validUntil: "2026-09-18" });
    expect(resolveApplicability(scoped, job.request, time).status).toBe("applicable");
    expect(resolveApplicability(scoped, job.request, "2026-09-17T23:59:59Z").reason).toBe(
      "outside_validity",
    );
    expect(resolveApplicability(scoped, job.request, "2026-09-19T00:00:00Z").reason).toBe(
      "outside_validity",
    );
  });
});

describe("catalog validation", () => {
  it.each(["1.0.0", "2.0.0"])("rejects duplicate ID with version %s", (version) => {
    expect(() =>
      defineCatalog({ version: "1.0.0", rules: [definition(), definition({ version })] }),
    ).toThrow("Duplicate");
  });
  it.each(["", "1", "v1.0.0", "01.0.0", "1.0.0-beta"])(
    "rejects unsupported version %s",
    (version) => {
      expect(() => defineCatalog({ version, rules: [definition()] })).toThrow();
      expect(catalogRuleSchema.safeParse(rule({ version })).success).toBe(false);
    },
  );
  it.each([
    "version",
    "description",
    "category",
    "status",
    "scope",
    "requiredData",
    "checkMode",
    "validFrom",
    "normativeSources",
    "suggestedCorrection",
    "defaultRisk",
  ])("requires %s on catalog entries", (field) => {
    const candidate: Record<string, unknown> = { ...rule() };
    delete candidate[field];
    expect(catalogRuleSchema.safeParse(candidate).success).toBe(false);
  });
  it("requires an evaluator and freezes nested metadata", () => {
    expect(() =>
      defineCatalog({
        version: "1.0.0",
        rules: [Object.assign(definition(), { evaluate: undefined })],
      }),
    ).toThrow();
    expect(Object.isFrozen(technicalCatalog)).toBe(true);
    expect(Object.isFrozen(technicalCatalog.rules[0]?.metadata.normativeSources)).toBe(true);
  });
});

describe("pure transport baseline evaluation", () => {
  it("returns identical stable output without mutating inputs", () => {
    const data = input();
    const before = JSON.stringify(data);
    const result = evaluateCatalog(data);
    expect(evaluateCatalog(data)).toEqual(result);
    expect(JSON.stringify(data)).toBe(before);
    expect(result.evaluations.map((item) => item.ruleId)).toEqual(
      result.evaluations.map((item) => item.ruleId).sort(),
    );
    expect(result.evaluationRun.summary.counts.no_concern_observed).toBe(4);
    expect(result.evaluations.every((item) => item.evidenceIds[0] === "transport")).toBe(true);
  });
  it("orders catalog input without changing output", () => {
    expect(
      evaluateCatalog(input(), {
        ...technicalCatalog,
        rules: [...technicalCatalog.rules].reverse(),
      }),
    ).toEqual(evaluateCatalog(input()));
  });
  it("retains missing evidence as inconclusive, never low risk", () => {
    const result = evaluateCatalog(input([]));
    expect(
      result.evaluations.every((item) => item.outcome === "inconclusive" && item.risk === null),
    ).toBe(true);
    expect(result.evaluationRun.summary).toMatchObject({
      maxTechnicalRisk: null,
      hasUndetermined: true,
      requiresHumanReview: true,
    });
    expect(result.evaluationRun.undeterminedRules).toHaveLength(4);
  });
  it.each(["tls_error", "dns_failed", "timeout", "network_error"])(
    "does not hide transport failure %s",
    (errorCode) => {
      const result = evaluateCatalog(
        input([evidence({ partial: true, errorCode, finalUrl: null })]),
      );
      expect(
        result.evaluations.every(
          (item) => item.outcome === "technical_error" && item.risk === null,
        ),
      ).toBe(true);
      expect(result.evaluationRun.summary.counts.technical_error).toBe(4);
    },
  );
  it("rejects incomplete and contradictory TLS dates", () => {
    expect(check("tls-connection", { tlsProtocol: null }).outcome).toBe("inconclusive");
    expect(check("tls-connection", { certificateValidTo: "2025-01-01T00:00:00Z" }).outcome).toBe(
      "inconclusive",
    );
    expect(check("tls-connection", { certificateValidAtObservation: false }).outcome).toBe(
      "inconclusive",
    );
  });
  it.each([true, false, null])("HSTS presence %s has a distinct result", (hstsPresent) => {
    const result = check("hsts-presence", { hstsPresent });
    expect(result.outcome).toBe(
      hstsPresent === true
        ? "no_concern_observed"
        : hstsPresent === false
          ? "potential_concern"
          : "inconclusive",
    );
    expect(result.risk).toBe(
      hstsPresent === true ? "none_detected" : hstsPresent === false ? "low" : null,
    );
    expect(result.confidence).toBe(hstsPresent === null ? "low" : "high");
  });
  it("does not assess HSTS/TLS on HTTP and reports the observed downgrade", () => {
    const data = {
      "hop.0.statusCode": 302,
      "hop.0.redirectTo": "http://example.com/",
      "hop.1.url": "http://example.com/",
      "hop.1.statusCode": 200,
      "hop.1.complete": true,
      "hop.1.redirectTo": null,
      redirectCount: 1,
      finalUrl: "http://example.com/",
    };
    expect(check("no-downgrade", data)).toMatchObject({
      outcome: "potential_concern",
      risk: "high",
      confidence: "high",
      evidenceIds: ["transport"],
    });
    expect(check("final-https", data)).toMatchObject({
      outcome: "potential_concern",
      risk: "medium",
    });
    expect(check("hsts-presence", data).outcome).toBe("not_applicable");
    expect(check("tls-connection", data).outcome).toBe("not_applicable");
    expect(
      check("no-downgrade", {
        ...data,
        partial: true,
        errorCode: "network_error",
        finalUrl: null,
        "hop.1.complete": false,
      }).outcome,
    ).toBe("potential_concern");
  });
  it.each([
    { partial: true },
    { "hop.0.complete": false },
    { redirectCount: 2 },
    { "hop.0.url": "https://other.example/" },
    { requestedUrl: "https://example.com/?secret=value" },
    { statusCode: 201 },
  ])("does not interpret malformed/partial observations as passed: %j", (data) =>
    expect(check("final-https", data).outcome).toBe("inconclusive"),
  );
  it("does not trust unsupported collectors or choose among multiple observations", () => {
    expect(
      evaluateCatalog(
        input([{ ...evidence(), collector: { id: "http-transport", version: "2.0.0" } }]),
      ).evaluations.every((item) => item.outcome === "inconclusive"),
    ).toBe(true);
    expect(
      evaluateCatalog(input([evidence(), { ...evidence(), id: "second" }])).evaluations.every(
        (item) => item.outcome === "manual_review_required",
      ),
    ).toBe(true);
  });
  it("aggregates positive, unknown, manual, excluded and error results without hiding any", () => {
    const rules: RuleDefinition[] = [
      definition({ id: "a.positive" }),
      definition({ id: "b.unknown", requiredEvidenceKinds: ["policy"] }),
      definition({ id: "c.manual", checkMode: "manual" }),
      definition({ id: "d.excluded", status: "draft" }),
      {
        ...definition({ id: "e.error" }),
        evaluate: () => {
          throw new Error("private?token=secret");
        },
      },
    ];
    const result = evaluateCatalog(input(), { version: "1.0.0", rules });
    expect(result.evaluationRun.summary).toEqual({
      counts: {
        no_concern_observed: 1,
        potential_concern: 0,
        inconclusive: 1,
        not_applicable: 1,
        manual_review_required: 1,
        technical_error: 1,
      },
      maxTechnicalRisk: "none_detected",
      hasUndetermined: true,
      requiresHumanReview: true,
    });
    expect(result.evaluationRun.appliedRules).toHaveLength(4);
    expect(result.evaluationRun.notApplicableRules).toEqual(["d.excluded@1.0.0"]);
    expect(result.evaluationRun.undeterminedRules).toHaveLength(3);
    expect(JSON.stringify(result)).not.toContain("token=secret");
  });
  it("converts evaluator errors and invented evidence into sanitized technical errors", () => {
    const custom: RuleDefinition = {
      ...definition(),
      evaluate: () => ({
        outcome: "no_concern_observed",
        evidenceIds: ["invented"],
        risk: "none_detected",
        confidence: "high",
        rationale: "Invalid synthetic reference",
        requiresHumanReview: false,
      }),
    };
    expect(
      evaluateCatalog(input(), { version: "1.0.0", rules: [custom] }).evaluations[0],
    ).toMatchObject({ outcome: "technical_error", evidenceIds: [] });
  });
  it("prevents an evaluator from changing the inputs seen by subsequent rules", () => {
    const custom: RuleDefinition = {
      ...definition(),
      evaluate: (items) => {
        const item = items[0];
        if (item) item.data.finalUrl = "http://example.com/";
        throw new Error("Should not reach here");
      },
    };
    const source = input();
    expect(
      evaluateCatalog(source, { version: "1.0.0", rules: [custom] }).evaluations[0]?.outcome,
    ).toBe("technical_error");
    expect(source.evidence[0]?.data.finalUrl).toBe("https://example.com/");
    expect(Object.isFrozen(source.evidence[0])).toBe(false);
  });
  it("records manual review for unsupported applicability even with available evidence", () => {
    const custom = definition({
      scope: { kind: "geographic", basis: "either", countries: ["US"], groups: [] },
    });
    expect(
      evaluateCatalog(input(), { version: "1.0.0", rules: [custom] }).evaluations[0]?.outcome,
    ).toBe("manual_review_required");
  });
  it("keeps coverage warnings visible even when every technical rule passes", () => {
    const data = input();
    const result = evaluateCatalog({
      ...data,
      job: { ...job, request: { ...job.request, targetMarkets: [{ kind: "worldwide" }] } },
    });
    expect(result.evaluationRun.summary).toMatchObject({
      hasUndetermined: false,
      requiresHumanReview: true,
    });
    expect(result.evaluationRun.coverageWarnings).not.toHaveLength(0);
  });
  it("validates input references, uniqueness and explicit timestamps", () => {
    expect(() => evaluateCatalog(input([evidence(), evidence()]))).toThrow("Duplicate");
    expect(() => evaluateCatalog(input([{ ...evidence(), scanJobId: "other" }]))).toThrow();
    expect(() =>
      evaluateCatalog(input([{ ...evidence(), observedAt: "2027-01-01T00:00:00Z" }])),
    ).toThrow();
    expect(() => evaluateCatalog({ ...input(), evaluatedAt: "2026-01-01T00:00:00Z" })).toThrow();
  });
});
