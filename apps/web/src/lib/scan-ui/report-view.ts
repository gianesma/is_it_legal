import { AUDIT_DISCLAIMER } from "@site-compliance/shared";
import type { ScanReport } from "@site-compliance/shared";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import {
  jurisdictionLabel,
  localizeLimitations,
  NOT_OBSERVED_STATIC_NOTE,
  NOT_OBSERVED_STATIC_RULES,
  RULE_PRESENTATION,
} from "./report-i18n";
import type { LocalizedLimitation } from "./report-i18n";
import { CONFIDENCE_LABELS, OUTCOME_LABELS, RISK_LABELS } from "./summary";

/**
 * Pure, testable view-model for the terminal report. It never invents verdicts: no legal
 * score, no compliance percentage, no legal/illegal labels. The original catalog outcomes
 * are preserved verbatim in `outcome` (and in the payload); `presentationOutcome` adds one
 * derived, neutral category — `not_observed_static` — for known rules where
 * `no_concern_observed` means only the ABSENCE of a static signal (banner/CMP, business
 * indicators, contact forms), registered explicitly by id@version, never by free text.
 * The presentation categories are mutually exclusive and every count is derived from the
 * same normalized list of visual rows (`presentationCounts`), so a control never counts
 * twice and the categories always sum to the number of displayed controls. Remediation
 * suggestions exist only for outcomes that require attention; passed checks carry none.
 * Partial collection precedes every positive reading.
 */

export const OUTCOME_KEYS = [
  "no_concern_observed",
  "potential_concern",
  "inconclusive",
  "not_applicable",
  "manual_review_required",
  "technical_error",
] as const;
export type OutcomeKey = (typeof OUTCOME_KEYS)[number];

/** Derived presentation category: the original outcome plus the static-absence bucket. */
export const PRESENTATION_OUTCOMES = [
  "potential_concern",
  "technical_error",
  "manual_review_required",
  "inconclusive",
  "not_observed_static",
  "no_concern_observed",
  "not_applicable",
] as const;
export type PresentationOutcome = (typeof PRESENTATION_OUTCOMES)[number];

/** Deterministic presentation priority: attention first, absence of findings last. */
export const OUTCOME_PRIORITY: readonly PresentationOutcome[] = PRESENTATION_OUTCOMES;

export type ReportFilter = "all" | PresentationOutcome;

export const FILTER_LABELS: Record<ReportFilter, string> = {
  all: "Tutti",
  potential_concern: "Possibili criticità",
  manual_review_required: "Revisione manuale",
  inconclusive: "Inconclusivi",
  technical_error: "Tecnici",
  not_observed_static: "Senza segnali statici",
  no_concern_observed: "Senza rilievi",
  not_applicable: "Non applicabili",
};

/** Outcome labels for the report presentation (never a verdict). */
export const PRESENTATION_OUTCOME_LABELS: Record<PresentationOutcome, string> = {
  potential_concern: "Possibile aspetto di attenzione",
  technical_error: "Controllo non riuscito",
  manual_review_required: "Richiede verifica umana",
  inconclusive: "Esito non determinato",
  not_observed_static: "Nessun segnale statico osservato",
  no_concern_observed: "Nessun problema tecnico osservato",
  not_applicable: "Controllo non applicabile",
};

export const THEME_KEYS = [
  "transport",
  "privacy",
  "cookies",
  "business",
  "forms",
  "other",
] as const;
export type ThemeKey = (typeof THEME_KEYS)[number];

export const THEME_LABELS: Record<ThemeKey, string> = {
  transport: "Trasporto e HTTPS",
  privacy: "Privacy",
  cookies: "Cookie e consenso",
  business: "Dati aziendali",
  forms: "Moduli",
  other: "Altri controlli",
};

/** Deterministic theme assignment from the stable rule identifier, never from free text. */
export function themeOf(ruleId: string): ThemeKey {
  if (ruleId.startsWith("transport.")) return "transport";
  if (ruleId.startsWith("document.") || ruleId.startsWith("privacy.")) return "privacy";
  if (ruleId.startsWith("consent.")) return "cookies";
  if (ruleId.startsWith("business.")) return "business";
  if (ruleId.startsWith("contact-form.")) return "forms";
  return "other";
}

/**
 * The real request hostname, safely parsed: no scheme, no unnecessary port, no credentials,
 * no path/query/fragment. IDN and IPv6 come back as plain ASCII text rendered as text nodes,
 * never as HTML.
 */
export function targetHostname(url: string): string | null {
  try {
    const hostname = new URL(url).hostname.replace(/^\[|\]$/g, "");
    return hostname || null;
  } catch {
    return null;
  }
}

export interface RuleCardVM {
  evaluationId: string;
  ruleId: string;
  /** The original catalog outcome, unchanged from the payload. */
  outcome: OutcomeKey;
  /** Derived presentation category (not_observed_static only for registered static-absence rules). */
  presentationOutcome: PresentationOutcome;
  outcomeLabel: string;
  /** Original catalog outcome label, only when it differs from the presentation category. */
  originalOutcomeLabel: string | null;
  title: string;
  explanation: string | null;
  /** Italian label of the structured jurisdiction from the evaluation, never inferred from the id. */
  jurisdiction: string;
  risk: string | null;
  riskLabel: string | null;
  confidence: string;
  confidenceLabel: string;
  requiresHumanReview: boolean;
  applicability: { status: string; reason: string } | null;
  rationale: string;
  suggestions: string[];
  /** Manual-step note (static-absence cards), never a remediation. */
  note: string | null;
  sources: { label: string; url: string }[];
}

export interface ThemeGroupVM {
  key: ThemeKey;
  label: string;
  cards: RuleCardVM[];
}

export interface ReportViewModel {
  hostname: string | null;
  finishedAt: string | null;
  status: "completed" | "partial";
  catalogVersion: string | null;
  overall: {
    level: "attention" | "error" | "review" | "no_concern" | "static_only";
    message: string;
  };
  maxPriority: PresentationOutcome | null;
  maxRisk: string | null;
  requiresHumanReview: boolean;
  coverage: { partialEvidence: boolean; warnings: string[] };
  /** Original catalog counts, unchanged: raw data for technical detail, never presentation. */
  counts: Record<OutcomeKey, number>;
  /**
   * Exclusive presentation counts, all derived from the same normalized row list used by the
   * filters: the sum always equals `orderedCards.length` and no row is counted twice.
   */
  presentationCounts: Record<PresentationOutcome, number>;
  /** Every card in the deterministic global presentation order. */
  orderedCards: RuleCardVM[];
  attention: RuleCardVM[];
  themes: ThemeGroupVM[];
  suggestions: string[];
  limitations: LocalizedLimitation[];
  unknownLimitations: string[];
  technical: {
    engineVersion: string;
    jurisdictionRegistryVersion: string;
    evaluatedAt: string;
    evidenceCount: number;
    consideredRules: number;
    appliedRules: number;
    notApplicableRules: number;
    undeterminedRules: number;
  };
  disclaimer: string;
}

export const OVERALL_LEVEL_LABELS: Record<ReportViewModel["overall"]["level"], string> = {
  attention: "Richiede attenzione",
  error: "Controlli incompleti",
  review: "Verifica umana necessaria",
  no_concern: "Nessun rilievo osservato",
  static_only: "Osservazione statica limitata",
};

const OVERALL_MESSAGES: Record<ReportViewModel["overall"]["level"], string> = {
  attention:
    "Sono stati osservati aspetti che richiedono attenzione: nessuna conclusione automatica, è necessaria una revisione qualificata.",
  error:
    "Alcuni controlli non sono stati completati per un errore tecnico: il quadro osservato è incompleto.",
  review: "Alcuni aspetti richiedono una verifica umana prima di ogni conclusione.",
  no_concern:
    "Nessun problema tecnico osservato nei controlli applicati: il quadro non sostituisce una valutazione qualificata e non esclude rischi fuori dall'ambito osservato.",
  static_only:
    "Per diversi controlli non è stato osservato alcun segnale statico: il quadro si limita al markup statico e non permette conclusioni né conferme.",
};

function uniqueStrings(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function safeSources(rule: ScanReport["rules"][number]): RuleCardVM["sources"] {
  // Only HTTPS source links survive; everything else is reduced to text-only or dropped.
  const sources: RuleCardVM["sources"] = [];
  for (const source of rule.normativeSources) {
    let url: URL;
    try {
      url = new URL(source.url);
    } catch {
      continue;
    }
    if (url.protocol !== "https:") continue;
    sources.push({ label: source.title, url: source.url });
  }
  return sources;
}

function priorityOf(outcome: PresentationOutcome): number {
  return OUTCOME_PRIORITY.indexOf(outcome);
}

/** Remediation exists only for outcomes that demand attention; passed checks carry none. */
const SUGGESTION_OUTCOMES: ReadonlySet<OutcomeKey> = new Set([
  "potential_concern",
  "technical_error",
  "manual_review_required",
  "inconclusive",
]);

/** Categories that always lead the "what needs attention" section, in presentation terms. */
const ATTENTION_OUTCOMES: ReadonlySet<PresentationOutcome> = new Set([
  "potential_concern",
  "technical_error",
  "manual_review_required",
  "inconclusive",
]);

export function buildReportViewModel(resource: ScanResourceV1): ReportViewModel | null {
  if (resource.status !== "completed" && resource.status !== "partial") return null;
  const report = resource.report;
  const rules = new Map(report.rules.map((rule) => [rule.id, rule]));
  const applicability = new Map(
    report.evaluationRun?.applicability.map((item) => [item.ruleId, item]),
  );

  const cards: RuleCardVM[] = report.evaluations.map((evaluation) => {
    const rule = rules.get(evaluation.ruleId);
    const registryKey = `${evaluation.ruleId}@${evaluation.ruleVersion}`;
    const presentation = RULE_PRESENTATION.get(registryKey);
    const staticAbsence =
      evaluation.outcome === "no_concern_observed" && NOT_OBSERVED_STATIC_RULES.has(registryKey);
    const presentationOutcome: PresentationOutcome = staticAbsence
      ? "not_observed_static"
      : evaluation.outcome;
    const suggestions =
      SUGGESTION_OUTCOMES.has(evaluation.outcome) && !staticAbsence
        ? presentation
          ? [presentation.suggestion]
          : rule?.suggestedCorrection
            ? [rule.suggestedCorrection]
            : []
        : [];
    const decision = applicability.get(evaluation.ruleId) ?? null;
    return {
      evaluationId: evaluation.id,
      ruleId: evaluation.ruleId,
      outcome: evaluation.outcome,
      presentationOutcome,
      outcomeLabel: PRESENTATION_OUTCOME_LABELS[presentationOutcome],
      originalOutcomeLabel: staticAbsence
        ? (OUTCOME_LABELS[evaluation.outcome] ?? evaluation.outcome)
        : null,
      title: presentation?.title ?? rule?.title ?? evaluation.ruleId,
      explanation: presentation?.explanation ?? null,
      jurisdiction: jurisdictionLabel(evaluation.jurisdiction),
      risk: evaluation.risk,
      riskLabel:
        evaluation.risk !== null ? (RISK_LABELS[evaluation.risk] ?? evaluation.risk) : null,
      confidence: evaluation.confidence,
      confidenceLabel: CONFIDENCE_LABELS[evaluation.confidence] ?? evaluation.confidence,
      requiresHumanReview: evaluation.requiresHumanReview,
      applicability: decision ? { status: decision.status, reason: decision.reason } : null,
      rationale: evaluation.rationale,
      suggestions,
      note: staticAbsence ? NOT_OBSERVED_STATIC_NOTE : null,
      sources: rule ? safeSources(rule) : [],
    };
  });

  cards.sort(
    (a, b) =>
      priorityOf(a.presentationOutcome) - priorityOf(b.presentationOutcome) ||
      (a.ruleId < b.ruleId ? -1 : a.ruleId > b.ruleId ? 1 : 0) ||
      (a.jurisdiction < b.jurisdiction ? -1 : a.jurisdiction > b.jurisdiction ? 1 : 0) ||
      (a.title < b.title ? -1 : a.title > b.title ? 1 : 0),
  );

  const run = report.evaluationRun;
  const counts = {} as Record<OutcomeKey, number>;
  for (const key of OUTCOME_KEYS)
    counts[key] = run?.summary.counts[key] ?? cards.filter((card) => card.outcome === key).length;

  // Single derivation for every visual category: the same normalized row list the filters
  // and the rows use. A reclassified check leaves its raw catalog outcome here and appears
  // only once, so the exclusive categories always sum to the displayed controls — no
  // subtraction compensates for a double count, and an empty report still sums to zero.
  const presentationCounts = {} as Record<PresentationOutcome, number>;
  for (const key of PRESENTATION_OUTCOMES) presentationCounts[key] = 0;
  for (const card of cards) presentationCounts[card.presentationOutcome] += 1;

  const maxPriority = OUTCOME_PRIORITY.find((key) => presentationCounts[key] > 0) ?? null;
  const coverageWarnings = run?.coverageWarnings ?? [];
  const partialEvidence = resource.status === "partial" || coverageWarnings.length > 0;

  let level: ReportViewModel["overall"]["level"];
  if (presentationCounts.potential_concern > 0) level = "attention";
  else if (presentationCounts.technical_error > 0) level = "error";
  else if (
    presentationCounts.manual_review_required > 0 ||
    presentationCounts.inconclusive > 0 ||
    partialEvidence
  )
    level = "review";
  else if (presentationCounts.no_concern_observed > 0) level = "no_concern";
  else level = "static_only";

  const themes: ThemeGroupVM[] = [];
  for (const key of THEME_KEYS) {
    const groupCards = cards.filter((card) => themeOf(card.ruleId) === key);
    if (groupCards.length > 0) themes.push({ key, label: THEME_LABELS[key], cards: groupCards });
  }

  const localizedLimitations = localizeLimitations(report.limitations);

  return {
    hostname: targetHostname(report.job.request.url),
    finishedAt: report.job.finishedAt ?? null,
    status: resource.status,
    catalogVersion: run?.catalogVersion ?? resource.catalogVersion,
    overall: { level, message: OVERALL_MESSAGES[level] },
    maxPriority,
    maxRisk: run?.summary.maxTechnicalRisk
      ? (RISK_LABELS[run.summary.maxTechnicalRisk] ?? run.summary.maxTechnicalRisk)
      : null,
    requiresHumanReview:
      run?.summary.requiresHumanReview ?? cards.some((card) => card.requiresHumanReview),
    coverage: { partialEvidence, warnings: coverageWarnings },
    counts,
    presentationCounts,
    orderedCards: cards,
    attention: cards.filter((card) => ATTENTION_OUTCOMES.has(card.presentationOutcome)),
    themes,
    suggestions: uniqueStrings(
      cards.filter((card) => card.suggestions.length > 0).flatMap((card) => card.suggestions),
    ),
    limitations: localizedLimitations.known,
    unknownLimitations: localizedLimitations.unknown,
    technical: {
      engineVersion: run?.engineVersion ?? "—",
      jurisdictionRegistryVersion: run?.jurisdictionRegistryVersion ?? "—",
      evaluatedAt: run?.evaluatedAt ?? "—",
      evidenceCount: run?.evidenceIds.length ?? 0,
      consideredRules: run?.consideredRules.length ?? 0,
      appliedRules: run?.appliedRules.length ?? 0,
      notApplicableRules: run?.notApplicableRules.length ?? 0,
      undeterminedRules: run?.undeterminedRules.length ?? 0,
    },
    disclaimer: AUDIT_DISCLAIMER,
  };
}

/** Safe download filename: the scan id is opaque and validated upstream. */
export function reportDownloadFilename(scanId: string): string {
  const safe = scanId.replace(/[^A-Za-z0-9_.-]/g, "");
  return `site-compliance-report-${safe || "scan"}.json`;
}

/** The payload is exactly the public, already-redacted API resource — nothing else. */
export function serializeReportPayload(resource: ScanResourceV1): string {
  return JSON.stringify(resource, null, 2);
}

export function filterCards(cards: readonly RuleCardVM[], filter: ReportFilter): RuleCardVM[] {
  if (filter === "all") return [...cards];
  return cards.filter((card) => card.presentationOutcome === filter);
}

/**
 * Compact row metadata: the stable rule identifier, the structured jurisdiction label, the
 * technical risk, the confidence and the human-review flag. It is part of the view-model so
 * the rendered metadata can be asserted directly.
 */
export function cardMeta(card: RuleCardVM): string {
  return [
    card.ruleId,
    card.jurisdiction,
    card.riskLabel ?? null,
    `confidenza ${card.confidenceLabel.toLowerCase()}`,
    card.requiresHumanReview ? "verifica umana" : null,
  ]
    .filter(Boolean)
    .join(" · ");
}
