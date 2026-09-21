import { scanReportSchema, summarizeEvaluations } from "@site-compliance/shared";
import type { ScanReport } from "@site-compliance/shared";
import { scanResourceV1Schema } from "@site-compliance/shared/scan-api-v1";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";

/**
 * Public, redacted fixture for the development-only report preview. It is a synthetic scan
 * resource shaped like the real Detexify run (partial, 5 potential concerns, 4 manual
 * reviews, 2 not applicable, 10 no-concern rows of which 6 are static absences), built
 * through the exact public schemas so the presentation pipeline is exercised end to end.
 * No real site data, no cookies, no credentials, no internal identifiers — nothing here
 * ever leaves the preview route.
 */

const time = "2026-09-21T20:38:00.000Z";
const target = "https://detexify.kirelabs.org/#/";

/** The three structured jurisdictions of the real catalog, copied verbatim. */
const JURISDICTIONS = {
  eu: { code: "EU", kind: "supranational" as const, name: "Unione europea (UE27)" },
  gb: { code: "GB", kind: "country" as const, name: "Regno Unito (GB)" },
  global: { code: "GLOBAL", kind: "global" as const, name: "Global technical baseline" },
};
type Region = keyof typeof JURISDICTIONS;

/** Every row declares its jurisdiction explicitly, exactly as the catalog does. */
type Row = {
  ruleId: string;
  outcome: ScanReport["evaluations"][number]["outcome"];
  region: Region;
};

const ROWS: readonly Row[] = [
  { ruleId: "transport.final-https", outcome: "no_concern_observed", region: "global" },
  { ruleId: "transport.tls-connection", outcome: "no_concern_observed", region: "global" },
  { ruleId: "transport.hsts-presence", outcome: "no_concern_observed", region: "global" },
  { ruleId: "transport.no-downgrade", outcome: "not_applicable", region: "global" },
  {
    ruleId: "business.eu.corporate-indicators-review",
    outcome: "no_concern_observed",
    region: "eu",
  },
  {
    ruleId: "business.eu.corporate-info-findability",
    outcome: "no_concern_observed",
    region: "eu",
  },
  {
    ruleId: "business.gb.corporate-indicators-review",
    outcome: "no_concern_observed",
    region: "gb",
  },
  {
    ruleId: "business.gb.corporate-info-findability",
    outcome: "no_concern_observed",
    region: "gb",
  },
  { ruleId: "consent.eu.consent-interface-review", outcome: "no_concern_observed", region: "eu" },
  { ruleId: "consent.eu.cookie-policy-findability", outcome: "potential_concern", region: "eu" },
  { ruleId: "consent.gb.consent-interface-review", outcome: "no_concern_observed", region: "gb" },
  { ruleId: "consent.gb.cookie-policy-findability", outcome: "no_concern_observed", region: "gb" },
  { ruleId: "contact-form.eu.marketing-review", outcome: "manual_review_required", region: "eu" },
  {
    ruleId: "contact-form.eu.privacy-findability",
    outcome: "manual_review_required",
    region: "eu",
  },
  { ruleId: "contact-form.gb.marketing-review", outcome: "manual_review_required", region: "gb" },
  {
    ruleId: "contact-form.gb.privacy-findability",
    outcome: "manual_review_required",
    region: "gb",
  },
  { ruleId: "contact-form.send-configuration", outcome: "not_applicable", region: "global" },
  { ruleId: "document.eu.contact-privacy-access", outcome: "potential_concern", region: "eu" },
  { ruleId: "document.eu.privacy-discovery", outcome: "potential_concern", region: "eu" },
  { ruleId: "document.gb.contact-privacy-access", outcome: "potential_concern", region: "gb" },
  { ruleId: "document.gb.privacy-discovery", outcome: "potential_concern", region: "gb" },
];

const LIMITATIONS = [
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
];

export function buildPreviewResource(): ScanResourceV1 {
  const evaluations = ROWS.map((row, index) => {
    const needsEvidence =
      row.outcome === "potential_concern" || row.outcome === "no_concern_observed";
    return {
      id: `preview-e-${index}`,
      scanJobId: "preview-job",
      ruleId: row.ruleId,
      ruleVersion: "1.0.0",
      jurisdiction: JURISDICTIONS[row.region],
      evaluatedAt: time,
      method: "automatic" as const,
      outcome: row.outcome,
      evidenceIds: needsEvidence ? ["preview-ev-1"] : [],
      risk:
        row.outcome === "potential_concern"
          ? ("low" as const)
          : row.outcome === "no_concern_observed"
            ? ("none_detected" as const)
            : null,
      confidence: "high" as const,
      rationale:
        row.outcome === "no_concern_observed"
          ? "Nessun segnale statico aggiuntivo osservato nelle pagine raccolte."
          : "Osservazione statica raccolta durante la scansione; nessun verdetto.",
      requiresHumanReview: ["manual_review_required", "inconclusive", "technical_error"].includes(
        row.outcome,
      ),
    };
  });
  const rules = ROWS.map((row) => ({
    id: row.ruleId,
    version: "1.0.0",
    title: `Preview rule ${row.ruleId}`,
    jurisdiction: JURISDICTIONS[row.region],
    normativeSources: [
      {
        title: "Preview source",
        url: "https://www.rfc-editor.org/rfc/rfc9110.html",
        reference: "RFC 9110",
        retrievedAt: time,
      },
    ],
    validFrom: "2026-01-01",
    checkMode: "automatic" as const,
    requiredEvidenceKinds: ["other" as const],
    applicabilityNotes: "Nota di applicabilità",
    limitations: "Limiti della regola",
    suggestedCorrection: "Preview correction",
  }));
  const keyed = (items: typeof evaluations) =>
    items.map((item) => `${item.ruleId}@${item.ruleVersion}`);
  const applicable = evaluations.filter((item) => item.outcome !== "not_applicable");
  const parsed = scanReportSchema.parse({
    schemaVersion: "1.1.0",
    job: {
      id: "preview-job",
      request: {
        url: target,
        operatorCountry: "IT",
        targetMarkets: [{ kind: "worldwide" }],
      },
      status: "partial",
      createdAt: "2026-09-21T20:37:52.000Z",
      startedAt: "2026-09-21T20:38:00.000Z",
      finishedAt: time,
    },
    generatedAt: time,
    evidence: [
      {
        id: "preview-ev-1",
        scanJobId: "preview-job",
        kind: "other" as const,
        sourceUrl: target,
        observedAt: time,
        observation: "Osservazione di anteprima",
        data: {},
        collectionMethod: "automatic" as const,
        collector: { id: "preview", version: "1.0.0" },
      },
    ],
    rules,
    evaluations,
    findings: [],
    limitations: LIMITATIONS,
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
      evidenceIds: ["preview-ev-1"],
      coverageWarnings: [],
      summary: summarizeEvaluations(evaluations as never, []),
    },
  } satisfies ScanReport);
  return scanResourceV1Schema.parse({
    apiVersion: "v1",
    id: "preview-job",
    url: target,
    operatorCountry: "IT",
    targetMarkets: [{ kind: "worldwide" }],
    catalogVersion: "1.4.0",
    createdAt: "2026-09-21T20:37:52.000Z",
    updatedAt: time,
    attempt: 1,
    status: "partial",
    phase: "completed",
    report: parsed,
  });
}
