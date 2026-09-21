import { describe, expect, it } from "vitest";
import { scanReportSchema, summarizeEvaluations } from "@site-compliance/shared";
import type { ScanReport } from "@site-compliance/shared";
import { scanResourceV1Schema } from "@site-compliance/shared/scan-api-v1";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { localizeLimitations } from "./report-i18n";
import { cardMeta, PRESENTATION_OUTCOMES } from "./report-view";
import {
  buildReportViewModel,
  filterCards,
  OUTCOME_PRIORITY,
  reportDownloadFilename,
  serializeReportPayload,
  targetHostname,
  themeOf,
} from "./report-view";
import type { OutcomeKey } from "./report-view";

const time = "2026-09-20T10:00:00.000Z";

/** The three structured jurisdictions of the real catalog, copied verbatim. */
const JURISDICTIONS = {
  eu: { code: "EU", kind: "supranational" as const, name: "Unione europea (UE27)" },
  gb: { code: "GB", kind: "country" as const, name: "Regno Unito (GB)" },
  global: { code: "GLOBAL", kind: "global" as const, name: "Global technical baseline" },
};
type Jurisdiction = (typeof JURISDICTIONS)[keyof typeof JURISDICTIONS];

type EvaluationInput = ScanReport["evaluations"][number];

function evaluation(
  id: string,
  ruleId: string,
  outcome: OutcomeKey,
  overrides: Record<string, unknown> = {},
): EvaluationInput {
  const needsEvidence = outcome === "potential_concern" || outcome === "no_concern_observed";
  return {
    id,
    scanJobId: "job-1",
    ruleId,
    ruleVersion: "1.0.0",
    jurisdiction: JURISDICTIONS.eu,
    evaluatedAt: time,
    method: "automatic",
    outcome,
    evidenceIds: needsEvidence ? ["ev-1"] : [],
    risk:
      outcome === "potential_concern"
        ? "low"
        : outcome === "no_concern_observed"
          ? "none_detected"
          : null,
    confidence: "high",
    rationale: `Rationale per ${ruleId}`,
    requiresHumanReview:
      outcome === "manual_review_required" ||
      outcome === "inconclusive" ||
      outcome === "technical_error",
    ...overrides,
  } as EvaluationInput;
}

function rule(
  id: string,
  jurisdiction: Jurisdiction = JURISDICTIONS.eu,
  url = "https://example.org/source",
  category = "technical_baseline",
): ScanReport["rules"][number] {
  return {
    id,
    version: "1.0.0",
    title: `Original title ${id}`,
    jurisdiction,
    normativeSources: [
      {
        title: `Fonte di ${id}`,
        url,
        reference: `REF-${id}`,
        retrievedAt: time,
      },
    ],
    validFrom: "2026-01-01",
    checkMode: "automatic",
    requiredEvidenceKinds: ["other"],
    applicabilityNotes: "Note di applicabilità",
    limitations: "Limiti della regola",
    category,
    suggestedCorrection: `Suggested correction ${id}`,
  } as ScanReport["rules"][number];
}

interface Overrides {
  status?: "completed" | "partial";
  coverageWarnings?: string[];
  limitations?: string[];
  findings?: ScanReport["findings"];
}

function report(
  rules: ScanReport["rules"][number][],
  evaluations: EvaluationInput[],
  overrides: Overrides = {},
): ScanResourceV1 {
  const status = overrides.status ?? "completed";
  const coverageWarnings = overrides.coverageWarnings ?? [];
  const findings = overrides.findings ?? [];
  const evidence = evaluations.some((item) => item.evidenceIds.length > 0)
    ? [
        {
          id: "ev-1",
          scanJobId: "job-1",
          kind: "other" as const,
          sourceUrl: "https://example.com/",
          observedAt: time,
          observation: "Osservazione di prova",
          data: {},
          collectionMethod: "automatic" as const,
          collector: { id: "test", version: "1.0.0" },
        },
      ]
    : [];
  const keyed = (items: EvaluationInput[]) =>
    items.map((item) => `${item.ruleId}@${item.ruleVersion}`);
  const applicable = evaluations.filter((item) => item.outcome !== "not_applicable");
  const parsed = scanReportSchema.parse({
    schemaVersion: "1.1.0",
    job: {
      id: "job-1",
      request: {
        url: "https://detexify.kirelabs.org/#/",
        operatorCountry: "IT",
        targetMarkets: [{ kind: "worldwide" }],
      },
      status,
      createdAt: "2026-09-20T09:00:00.000Z",
      startedAt: "2026-09-20T09:01:00.000Z",
      finishedAt: time,
    },
    generatedAt: time,
    evidence,
    rules,
    evaluations,
    findings,
    limitations: overrides.limitations ?? ["Raccolta limitata al markup statico."],
    disclaimer:
      "Audit informativo: non costituisce consulenza legale né certificazione di conformità.",
    evaluationRun: {
      catalogVersion: "1.4.0",
      engineVersion: "1.0.0",
      jurisdictionRegistryVersion: "1.0.0",
      evaluatedAt: time,
      applicability: evaluations.map((item) => ({
        ruleId: item.ruleId,
        ruleVersion: item.ruleVersion,
        status:
          item.outcome === "not_applicable" ? ("not_applicable" as const) : ("applicable" as const),
        reason: "global" as const,
        rationale: "Applicabile",
      })),
      consideredRules: keyed(evaluations),
      appliedRules: keyed(applicable),
      notApplicableRules: keyed(evaluations.filter((item) => item.outcome === "not_applicable")),
      undeterminedRules: keyed(
        evaluations.filter((item) =>
          ["inconclusive", "manual_review_required", "technical_error"].includes(item.outcome),
        ),
      ),
      evidenceIds: [...new Set(evaluations.flatMap((item) => item.evidenceIds))],
      coverageWarnings,
      summary: summarizeEvaluations(evaluations as never, coverageWarnings),
    },
  } satisfies ScanReport);
  return scanResourceV1Schema.parse({
    apiVersion: "v1",
    id: "job-1",
    url: "https://detexify.kirelabs.org/#/",
    operatorCountry: "IT",
    targetMarkets: [{ kind: "worldwide" }],
    catalogVersion: "1.4.0",
    createdAt: "2026-09-20T09:00:00.000Z",
    updatedAt: time,
    attempt: 1,
    status,
    phase: "completed",
    report: parsed,
  });
}

/** Detexify-equivalent shape: partial, 5 potential, 4 manual, 2 not applicable, 10 no-concern
 * (6 of which are static-absence rules, 4 genuine technical positives). */
function detexifyFixture(): ScanResourceV1 {
  const rows: {
    ruleId: string;
    outcome: OutcomeKey;
    jurisdiction: Jurisdiction;
  }[] = [
    {
      ruleId: "transport.final-https",
      outcome: "no_concern_observed",
      jurisdiction: JURISDICTIONS.global,
    },
    {
      ruleId: "transport.tls-connection",
      outcome: "no_concern_observed",
      jurisdiction: JURISDICTIONS.global,
    },
    {
      ruleId: "transport.hsts-presence",
      outcome: "no_concern_observed",
      jurisdiction: JURISDICTIONS.global,
    },
    {
      ruleId: "transport.no-downgrade",
      outcome: "not_applicable",
      jurisdiction: JURISDICTIONS.global,
    },
    {
      ruleId: "business.eu.corporate-indicators-review",
      outcome: "no_concern_observed",
      jurisdiction: JURISDICTIONS.eu,
    },
    {
      ruleId: "business.eu.corporate-info-findability",
      outcome: "no_concern_observed",
      jurisdiction: JURISDICTIONS.eu,
    },
    {
      ruleId: "business.gb.corporate-indicators-review",
      outcome: "no_concern_observed",
      jurisdiction: JURISDICTIONS.gb,
    },
    {
      ruleId: "business.gb.corporate-info-findability",
      outcome: "no_concern_observed",
      jurisdiction: JURISDICTIONS.gb,
    },
    {
      ruleId: "consent.eu.consent-interface-review",
      outcome: "no_concern_observed",
      jurisdiction: JURISDICTIONS.eu,
    },
    {
      ruleId: "consent.eu.cookie-policy-findability",
      outcome: "potential_concern",
      jurisdiction: JURISDICTIONS.eu,
    },
    {
      ruleId: "consent.gb.consent-interface-review",
      outcome: "no_concern_observed",
      jurisdiction: JURISDICTIONS.gb,
    },
    {
      ruleId: "consent.gb.cookie-policy-findability",
      outcome: "no_concern_observed",
      jurisdiction: JURISDICTIONS.gb,
    },
    {
      ruleId: "contact-form.eu.marketing-review",
      outcome: "manual_review_required",
      jurisdiction: JURISDICTIONS.eu,
    },
    {
      ruleId: "contact-form.eu.privacy-findability",
      outcome: "manual_review_required",
      jurisdiction: JURISDICTIONS.eu,
    },
    {
      ruleId: "contact-form.gb.marketing-review",
      outcome: "manual_review_required",
      jurisdiction: JURISDICTIONS.gb,
    },
    {
      ruleId: "contact-form.gb.privacy-findability",
      outcome: "manual_review_required",
      jurisdiction: JURISDICTIONS.gb,
    },
    {
      ruleId: "contact-form.send-configuration",
      outcome: "not_applicable",
      jurisdiction: JURISDICTIONS.global,
    },
    {
      ruleId: "document.eu.contact-privacy-access",
      outcome: "potential_concern",
      jurisdiction: JURISDICTIONS.eu,
    },
    {
      ruleId: "document.eu.privacy-discovery",
      outcome: "potential_concern",
      jurisdiction: JURISDICTIONS.eu,
    },
    {
      ruleId: "document.gb.contact-privacy-access",
      outcome: "potential_concern",
      jurisdiction: JURISDICTIONS.gb,
    },
    {
      ruleId: "document.gb.privacy-discovery",
      outcome: "potential_concern",
      jurisdiction: JURISDICTIONS.gb,
    },
  ];
  return report(
    rows.map((row) => rule(row.ruleId, row.jurisdiction)),
    rows.map((row, index) =>
      evaluation(`e-${index}`, row.ruleId, row.outcome, { jurisdiction: row.jurisdiction }),
    ),
    {
      status: "partial",
      limitations: [
        "Static HTML only: no JavaScript, CSS, subresources, cookies or form submissions; no legal assessment.",
        "Candidates are keyword observations, not verified documents. Same-origin bounded traversal is not full-site coverage.",
        "Consent containers and controls are static markup hints, not runtime behaviour: a banner or a choice observed here proves neither valid consent nor a violation, and a static absence proves nothing.",
        "Contact-form records are static markup observations: no form is submitted and no JavaScript is executed, a checkbox or link observed is never a valid consent, POST or same-origin never proves security, CAPTCHA never proves compliance, an observed classification is an apparent purpose and never a verdict, and an incomplete collection never proves the absence of a form or of a marketing choice.",
        "Contact-form records are static markup observations: no form is submitted and no JavaScript is executed, a statically checked control or a nearby privacy link is never a valid consent, an observed classification is an apparent purpose and never a verdict, and an incomplete collection never proves the absence of a form.",
        "Inline scripts are never inspected and the transport retains no cookie header, so CMP hints come from external resource URLs only and no Set-Cookie presence or count is collected.",
        "Queries are never followed. Paths/text are minimized; redaction cannot guarantee removal of every personal name or identifying hostname.",
        "Business signals are presence-only static observations: a legal notice, identifier, address or contact observed here proves neither company identity, ownership nor authenticity, no registry lookup or online validation is performed, and an incomplete collection never implies absence.",
        "Transport, documentary, static consent, static business and static contact-form baselines only: legal obligations, consent validity, legal basis, document adequacy, security and site-wide compliance are not determined.",
        "Worldwide expands supported scopes only; other jurisdictions require manual review.",
        "robots.txt evaluated before the homepage with the implemented RFC 9309 subset only; robots.txt is neither authentication nor proof of authorization.",
      ],
    },
  );
}

describe("report hostname presentation", () => {
  it("shows the real hostname only, without scheme, port, credentials, path, query or fragment", () => {
    expect(targetHostname("https://detexify.kirelabs.org/#/")).toBe("detexify.kirelabs.org");
    expect(targetHostname("https://user:secret@www.example.com:8443/path?q=1#f")).toBe(
      "www.example.com",
    );
    expect(targetHostname("http://[2001:db8::1]:8080/x")).toBe("2001:db8::1");
    expect(targetHostname("https://xn--bcher-kva.example/")).toBe("xn--bcher-kva.example");
    expect(targetHostname("not a url")).toBeNull();
  });
});

describe("report view-model (Detexify regression)", () => {
  const model = () => buildReportViewModel(detexifyFixture());

  it("keeps the original catalog counts and outcomes untouched", () => {
    const value = model();
    expect(value?.counts).toEqual({
      potential_concern: 5,
      technical_error: 0,
      manual_review_required: 4,
      inconclusive: 0,
      no_concern_observed: 10,
      not_applicable: 2,
    });
    expect(
      value?.orderedCards.filter((card) => card.outcome === "no_concern_observed"),
    ).toHaveLength(10);
    // The full original hostname appears, safe and complete.
    expect(value?.hostname).toBe("detexify.kirelabs.org");
  });

  it("shows no false green: static-absence rules become a neutral derived category", () => {
    const value = model();
    const staticCards = value?.orderedCards.filter(
      (card) => card.presentationOutcome === "not_observed_static",
    );
    expect(staticCards?.map((card) => card.ruleId)).toEqual([
      "business.eu.corporate-indicators-review",
      "business.eu.corporate-info-findability",
      "business.gb.corporate-indicators-review",
      "business.gb.corporate-info-findability",
      "consent.eu.consent-interface-review",
      "consent.gb.consent-interface-review",
    ]);
    expect(value?.presentationCounts.not_observed_static).toBe(6);
    for (const card of staticCards ?? []) {
      expect(card.outcomeLabel).toBe("Nessun segnale statico osservato");
      expect(card.originalOutcomeLabel).toBe("Nessun rilievo osservato");
      expect(card.note).toContain("verifica dinamica o manuale");
      expect(card.suggestions).toHaveLength(0);
    }
  });

  it("keeps the visual categories mutually exclusive and complete", () => {
    const value = model();
    if (!value) throw new Error("Missing view-model");
    // The invariant: the exclusive visual categories sum to the displayed controls.
    const sum = PRESENTATION_OUTCOMES.reduce(
      (total, key) => total + value.presentationCounts[key],
      0,
    );
    expect(sum).toBe(value.orderedCards.length);
    expect(value.orderedCards).toHaveLength(21);
    expect(value.presentationCounts).toEqual({
      potential_concern: 5,
      technical_error: 0,
      manual_review_required: 4,
      inconclusive: 0,
      not_observed_static: 6,
      no_concern_observed: 4,
      not_applicable: 2,
    });
    // "Senza rilievi" drops from 10 catalog outcomes to the 4 never-reclassified checks,
    // while the raw catalog counts stay byte-identical for the technical detail.
    expect(value.counts.no_concern_observed).toBe(10);
    expect(value.presentationCounts.no_concern_observed).toBe(4);
    expect(filterCards(value.orderedCards, "all")).toHaveLength(sum);
    // Every filter segment, KPI block and row set reads the same derived list.
    for (const key of PRESENTATION_OUTCOMES)
      expect(filterCards(value.orderedCards, key)).toHaveLength(value.presentationCounts[key]);
  });

  it("holds the same exclusive invariant without static absences and with unknown rules", () => {
    const withoutAbsences = report(
      [
        rule("transport.final-https", JURISDICTIONS.global),
        rule("mystery.unknown-rule"),
        rule("mystery.unknown-rule-eu"),
      ],
      [
        evaluation("e-1", "transport.final-https", "no_concern_observed", {
          jurisdiction: JURISDICTIONS.global,
        }),
        // An unregistered rule keeps its original catalog outcome: it is never reclassified.
        evaluation("e-2", "mystery.unknown-rule", "no_concern_observed"),
        evaluation("e-3", "mystery.unknown-rule-eu", "no_concern_observed"),
      ],
    );
    const value = buildReportViewModel(withoutAbsences);
    if (!value) throw new Error("Missing view-model");
    expect(value.presentationCounts.not_observed_static).toBe(0);
    expect(value.presentationCounts.no_concern_observed).toBe(3);
    expect(
      PRESENTATION_OUTCOMES.reduce((total, key) => total + value.presentationCounts[key], 0),
    ).toBe(value.orderedCards.length);
  });

  it("keeps an empty report at zero without inventing a category", () => {
    const empty = report([], []);
    const value = buildReportViewModel(empty);
    if (!value) throw new Error("Missing view-model");
    expect(value.orderedCards).toEqual([]);
    expect(
      PRESENTATION_OUTCOMES.reduce((total, key) => total + value.presentationCounts[key], 0),
    ).toBe(0);
    expect(filterCards(value.orderedCards, "all")).toEqual([]);
    expect(filterCards(value.orderedCards, "not_observed_static")).toEqual([]);
  });

  it("keeps genuine technical positives green without any remediation suggestion", () => {
    const value = model();
    for (const ruleId of [
      "transport.final-https",
      "transport.tls-connection",
      "transport.hsts-presence",
    ]) {
      const card = value?.orderedCards.find((item) => item.ruleId === ruleId);
      expect(card?.presentationOutcome).toBe("no_concern_observed");
      expect(card?.outcomeLabel).toBe("Nessun problema tecnico osservato");
      expect(card?.suggestions).toHaveLength(0);
    }
    // No HTTPS/TLS remediation from passed checks leaks into the suggestions section.
    const suggestions = value?.suggestions.join(" ") ?? "";
    expect(suggestions).not.toContain("Pubblica la destinazione finale su HTTPS");
    expect(suggestions).not.toContain("handshake TLS");
    expect(suggestions).not.toContain("Mantieni ogni destinazione dei redirect");
  });

  it("keeps remediation only for attention outcomes, localized in Italian", () => {
    const value = model();
    const attentionCard = value?.orderedCards.find(
      (card) => card.ruleId === "document.eu.privacy-discovery",
    );
    expect(attentionCard?.suggestions).toEqual([
      "Collega l'informativa privacy in modo raggiungibile dalle pagine principali del sito.",
    ]);
    // All known rule titles are Italian, never the catalog English titles.
    const known = value?.orderedCards.find((card) => card.ruleId === "transport.final-https");
    expect(known?.title).toBe("La destinazione finale usa HTTPS");
    expect(known?.explanation).toContain("Osservazione tecnica");
    for (const card of value?.orderedCards ?? [])
      expect(card.title).not.toContain("Original title");
  });

  it("considers partial collection before any positive result", () => {
    const value = model();
    expect(value?.coverage.partialEvidence).toBe(true);
    expect(value?.overall.level).toBe("attention"); // problems still lead
    expect(value?.overall.message).toContain("revisione qualificata");
  });

  it("uses the static-only overall level when only absences were observed", () => {
    const onlyAbsences = report(
      [
        rule("business.eu.corporate-indicators-review"),
        rule("consent.eu.consent-interface-review"),
      ],
      [
        evaluation("e-1", "business.eu.corporate-indicators-review", "no_concern_observed"),
        evaluation("e-2", "consent.eu.consent-interface-review", "no_concern_observed"),
      ],
    );
    const value = buildReportViewModel(onlyAbsences);
    expect(value?.overall.level).toBe("static_only");
    expect(value?.overall.message).toContain("non permette conclusioni né conferme");
  });

  it("localizes and deduplicates the known limitations by semantic key", () => {
    const value = model();
    const contactForm = value?.limitations.filter((item) => item.key === "contact_form_static");
    expect(contactForm).toHaveLength(1); // two source strings, one semantic entry
    expect(value?.unknownLimitations).toEqual([]);
    const texts = value?.limitations.map((item) => item.text).join(" ");
    expect(texts).not.toMatch(/no JavaScript|never proves|Worldwide expands/i);
    expect(texts).toContain("Worldwide estende solo gli ambiti supportati");
    expect(texts).toContain("robots.txt viene valutato prima della homepage");
  });

  it("falls back safely for unknown limitations and unknown rules", () => {
    const unknownLimitation = "A brand-new engine limitation never seen before.";
    const fixture = report(
      [rule("mystery.unknown-rule")],
      [evaluation("e-1", "mystery.unknown-rule", "potential_concern")],
      { limitations: [unknownLimitation, unknownLimitation] },
    );
    const value = buildReportViewModel(fixture);
    // Exact deduplication, original text, never a guessed translation.
    expect(value?.unknownLimitations).toEqual([unknownLimitation]);
    const card = value?.orderedCards[0];
    expect(card?.title).toBe("Original title mystery.unknown-rule");
    expect(card?.suggestions).toEqual(["Suggested correction mystery.unknown-rule"]);
  });

  it("filters client-side without touching counts, keeping the static bucket separate", () => {
    const value = model();
    const cards = value?.orderedCards ?? [];
    expect(filterCards(cards, "all")).toHaveLength(21);
    expect(filterCards(cards, "no_concern_observed").map((card) => card.ruleId)).toEqual([
      "consent.gb.cookie-policy-findability",
      "transport.final-https",
      "transport.hsts-presence",
      "transport.tls-connection",
    ]);
    expect(filterCards(cards, "not_observed_static")).toHaveLength(6);
    expect(filterCards(cards, "not_applicable")).toHaveLength(2);
    expect(value?.counts.no_concern_observed).toBe(10);
    expect(OUTCOME_PRIORITY.indexOf("not_observed_static")).toBeLessThan(
      OUTCOME_PRIORITY.indexOf("no_concern_observed"),
    );
  });

  it("labels every jurisdiction from the structured field, never as the EU by default", () => {
    const value = model();
    const of = (ruleId: string) =>
      value?.orderedCards.find((card) => card.ruleId === ruleId)?.jurisdiction;
    // The reported anomaly: GB rules rendered as "Unione europea".
    expect(of("document.gb.contact-privacy-access")).toBe("Regno Unito");
    expect(of("document.gb.privacy-discovery")).toBe("Regno Unito");
    expect(of("consent.gb.consent-interface-review")).toBe("Regno Unito");
    expect(of("document.eu.contact-privacy-access")).toBe("Unione europea");
    expect(of("transport.final-https")).toBe("Baseline tecnica globale");
    // The catalog names are canonicalized, never echoed with their code suffix.
    for (const card of value?.orderedCards ?? [])
      expect(card.jurisdiction).not.toMatch(/\(UE27\)|\(GB\)|Global technical baseline/);
  });

  it("orders the derived category after inconclusive and before true positives", () => {
    const value = model();
    if (!value) throw new Error("Missing view-model");
    const order = value.orderedCards.map((card) => card.presentationOutcome);
    const firstStatic = order.indexOf("not_observed_static");
    const firstPositive = order.indexOf("no_concern_observed");
    expect(firstStatic).toBeGreaterThan(-1);
    expect(firstStatic).toBeLessThan(firstPositive);
  });
});

describe("report jurisdiction presentation", () => {
  it("tells two identical rules apart by jurisdiction alone", () => {
    const pair = report(
      [
        rule("document.eu.privacy-discovery", JURISDICTIONS.eu),
        rule("document.gb.privacy-discovery", JURISDICTIONS.gb),
      ],
      [
        evaluation("e-1", "document.eu.privacy-discovery", "potential_concern", {
          jurisdiction: JURISDICTIONS.eu,
        }),
        evaluation("e-2", "document.gb.privacy-discovery", "potential_concern", {
          jurisdiction: JURISDICTIONS.gb,
        }),
      ],
    );
    const value = buildReportViewModel(pair);
    if (!value) throw new Error("Missing view-model");
    const eu = value.orderedCards.find((card) => card.ruleId === "document.eu.privacy-discovery");
    const gb = value.orderedCards.find((card) => card.ruleId === "document.gb.privacy-discovery");
    if (!eu || !gb) throw new Error("Missing jurisdiction pair");
    // Same rule in the same version: identical title, explanation and outcome label.
    expect(gb.title).toBe(eu.title);
    expect(gb.outcomeLabel).toBe(eu.outcomeLabel);
    expect(gb.presentationOutcome).toBe(eu.presentationOutcome);
    // Only the structured jurisdiction differs, in the card and in the rendered metadata.
    expect(eu.jurisdiction).toBe("Unione europea");
    expect(gb.jurisdiction).toBe("Regno Unito");
    expect(cardMeta(eu)).toContain("Unione europea");
    expect(cardMeta(gb)).toContain("Regno Unito");
    expect(cardMeta(gb)).not.toContain("Unione europea");
    // Ordering stays deterministic inside one category, by stable rule identifier.
    expect(value.orderedCards.map((card) => card.ruleId)).toEqual([
      "document.eu.privacy-discovery",
      "document.gb.privacy-discovery",
    ]);
    expect(filterCards(value.orderedCards, "potential_concern")).toHaveLength(2);
    expect(value.orderedCards.filter((card) => card.jurisdiction === "Regno Unito")).toHaveLength(
      1,
    );
  });

  it("never infers the jurisdiction from the rule identifier", () => {
    const mismatched = report(
      [rule("document.gb.privacy-discovery", JURISDICTIONS.global)],
      [
        evaluation("e-1", "document.gb.privacy-discovery", "potential_concern", {
          jurisdiction: JURISDICTIONS.global,
        }),
      ],
    );
    const value = buildReportViewModel(mismatched);
    expect(value?.orderedCards[0]?.jurisdiction).toBe("Baseline tecnica globale");
  });

  it("degrades prudently for an unknown or missing jurisdiction", () => {
    const unknown = report(
      [rule("mystery.rule", { code: "US", kind: "country", name: "Stati Uniti" })],
      [
        evaluation("e-1", "mystery.rule", "potential_concern", {
          jurisdiction: { code: "US", kind: "country", name: "Stati Uniti" },
        }),
      ],
    );
    const unnamed = report(
      [rule("mystery.rule-2", { code: "XX", kind: "country", name: "   " })],
      [
        evaluation("e-1", "mystery.rule-2", "potential_concern", {
          jurisdiction: { code: "XX", kind: "country", name: "   " },
        }),
      ],
    );
    const us = buildReportViewModel(unknown)?.orderedCards[0]?.jurisdiction;
    const neutral = buildReportViewModel(unnamed)?.orderedCards[0]?.jurisdiction;
    // The original catalog name survives verbatim; nothing is guessed or presented as the EU.
    expect(us).toBe("Stati Uniti");
    expect(neutral).toBe("Giurisdizione non specificata");
    for (const label of [us, neutral]) expect(label).not.toBe("Unione europea");
  });
});

describe("report download and payload invariants", () => {
  it("builds a safe download filename and serializes only the original public payload", () => {
    expect(reportDownloadFilename("job_1-ABC")).toBe("site-compliance-report-job_1-ABC.json");
    expect(reportDownloadFilename("job/../evil")).toBe("site-compliance-report-job..evil.json");
    const resource = detexifyFixture();
    const serialized = serializeReportPayload(resource);
    expect(serialized).toBe(JSON.stringify(resource, null, 2));
    // The download is never rewritten or localized: original strings stay in it.
    expect(serialized).toContain("Original title transport.final-https");
    expect(serialized).not.toContain("La destinazione finale usa HTTPS");
    for (const forbidden of [
      "ownershipToken",
      "ownership_token",
      "leaseExpiresAt",
      "idempotencyKey",
    ])
      expect(serialized).not.toContain(forbidden);
  });

  it("never invents verdicts: generated copy carries no score, percentage or legal label", () => {
    const value = buildReportViewModel(detexifyFixture());
    const copy = [
      value?.overall.message,
      ...(value?.orderedCards.map((card) => card.outcomeLabel) ?? []),
    ].join(" ");
    expect(copy).not.toMatch(/certificat|punteggio|%|conformità del/i);
    expect(copy).not.toMatch(/\blegale\/illegale\b/i);
    expect(value?.disclaimer).toBe(
      "Audit informativo: non costituisce consulenza legale né certificazione di conformità.",
    );
  });

  it("assigns themes deterministically from the rule identifier", () => {
    expect(themeOf("transport.https-verify")).toBe("transport");
    expect(themeOf("document.eu.privacy-discovery")).toBe("privacy");
    expect(themeOf("consent.eu.consent-interface-review")).toBe("cookies");
    expect(themeOf("business.eu.corporate-indicators-review")).toBe("business");
    expect(themeOf("contact-form.eu.marketing-review")).toBe("forms");
    expect(themeOf("something.else")).toBe("other");
  });
});

describe("limitation localization helper", () => {
  it("deduplicates the two contact-form source strings into one semantic key", () => {
    const { known, unknown } = localizeLimitations([
      "Contact-form records are static markup observations: no form is submitted and no JavaScript is executed, a checkbox or link observed is never a valid consent, POST or same-origin never proves security, CAPTCHA never proves compliance, an observed classification is an apparent purpose and never a verdict, and an incomplete collection never proves the absence of a form or of a marketing choice.",
      "Contact-form records are static markup observations: no form is submitted and no JavaScript is executed, a statically checked control or a nearby privacy link is never a valid consent, an observed classification is an apparent purpose and never a verdict, and an incomplete collection never proves the absence of a form.",
      "Unknown limitation in english.",
      "Unknown limitation in english.",
    ]);
    expect(known.filter((item) => item.key === "contact_form_static")).toHaveLength(1);
    expect(unknown).toEqual(["Unknown limitation in english."]);
  });
});
