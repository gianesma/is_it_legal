import type { ScanResourceV1, ScanStatusV1 } from "@site-compliance/shared/scan-api-v1";
import { jurisdictionLabel } from "./report-i18n";

export const SCAN_STATUS_LABELS: Record<string, string> = {
  queued: "In coda",
  running: "In corso",
  completed: "Completata",
  partial: "Completata con limitazioni",
  failed: "Non completata",
};

export const SCAN_PHASE_LABELS: Record<string, string> = {
  waiting: "In attesa di elaborazione",
  validating_target: "Verifica della destinazione",
  collecting_evidence: "Raccolta delle osservazioni",
  evaluating: "Valutazione dei controlli",
  finalizing: "Finalizzazione del report",
  completed: "Completata",
};

export const OUTCOME_LABELS: Record<string, string> = {
  no_concern_observed: "Nessun rilievo osservato",
  potential_concern: "Possibile aspetto di attenzione",
  inconclusive: "Esito non determinato",
  not_applicable: "Controllo non applicabile",
  manual_review_required: "Richiede verifica umana",
  technical_error: "Controllo non riuscito",
};

export const RISK_LABELS: Record<string, string> = {
  none_detected: "Nessun rischio tecnico rilevato",
  low: "Rischio tecnico basso",
  medium: "Rischio tecnico medio",
  high: "Rischio tecnico alto",
  critical_review_required: "Verifica critica richiesta",
};

export const CONFIDENCE_LABELS: Record<string, string> = {
  low: "Bassa",
  medium: "Media",
  high: "Alta",
};

export interface RuleRowView {
  title: string;
  jurisdiction: string;
  outcome: string;
  risk: string | null;
  confidence: string;
  requiresHumanReview: boolean;
  suggestions: string[];
}

export interface FindingView {
  title: string;
  interpretation: string;
  suggestions: string[];
  questions: string[];
}

export interface ScanSummaryView {
  counts: Record<string, number>;
  maxRisk: string | null;
  hasUndetermined: boolean;
  requiresHumanReview: boolean;
  limitations: string[];
  rules: RuleRowView[];
  findings: FindingView[];
}

/**
 * The polling end condition, shared by both reads: the status projection a visitor polls and the
 * complete resource an entitled caller receives carry the same lifecycle status.
 */
export function isTerminalScan(resource: { status: ScanStatusV1["status"] }): boolean {
  return (
    resource.status === "completed" || resource.status === "partial" || resource.status === "failed"
  );
}

/** Prudent, neutral projection for the UI. No raw evidence, artifacts or internal identifiers. */
export function summarizeScanResource(resource: ScanResourceV1): ScanSummaryView | null {
  if (resource.status !== "completed" && resource.status !== "partial") return null;
  const report = resource.report;
  const rules = new Map(report.rules.map((rule) => [rule.id, rule]));
  const suggestionsByEvaluation = new Map(
    report.findings.map((finding) => [finding.evaluationId, finding.suggestedCorrections]),
  );
  const rows: RuleRowView[] = report.evaluations.map((evaluation) => {
    const rule = rules.get(evaluation.ruleId);
    const suggestions = new Set<string>(suggestionsByEvaluation.get(evaluation.id) ?? []);
    if (rule?.suggestedCorrection) suggestions.add(rule.suggestedCorrection);
    // Static consent coverage is never a clearance: a banner/CMP absent from static markup
    // says nothing about JavaScript, traffic or real cookies, so the row must not read as
    // "all clear". The catalog outcome itself is unchanged; only the presentation is prudent.
    const staticAbsenceOnly =
      evaluation.ruleId.startsWith("consent.") &&
      evaluation.ruleId.endsWith("consent-interface-review") &&
      evaluation.outcome === "no_concern_observed";
    if (staticAbsenceOnly)
      suggestions.add(
        "Copertura limitata al markup statico: JavaScript, traffico di rete e cookie reali non sono stati osservati. L'assenza statica di un banner non prova l'assenza di cookie non essenziali; è necessaria una verifica dinamica prima di ogni conclusione.",
      );
    // The business baseline is presence-only and never a legal verification: a positive row
    // must not read as "verified company data" and an empty row must not read as "private site".
    const businessStaticOnly =
      evaluation.ruleId.startsWith("business.") && evaluation.outcome === "no_concern_observed";
    if (businessStaticOnly)
      suggestions.add(
        "Copertura limitata al markup statico: completezza, autenticità, titolarità e natura commerciale non sono verificate e nessun registro è consultato. È necessaria una revisione legale prima di ogni conclusione.",
      );
    // A contact-form row must never read as a clearance: a checkbox, a privacy link or a POST
    // declaration observed in static markup proves no consent, no compliance and no security.
    const contactFormStaticOnly =
      evaluation.ruleId.startsWith("contact-form.") && evaluation.outcome === "no_concern_observed";
    if (contactFormStaticOnly)
      suggestions.add(
        "Copertura limitata al markup statico: nessun invio è stato eseguito. Una checkbox, un link alla privacy o un POST osservati non provano consenso valido, conformità o sicurezza; l'assenza statica di scelte marketing non prova un'assenza reale. È necessaria una revisione manuale prima di ogni conclusione.",
      );
    return {
      title: rule?.title ?? evaluation.ruleId,
      // Same presentation mapping as the report view-model: the structured jurisdiction field
      // is the only source, so a GB rule never reads as the EU.
      jurisdiction: jurisdictionLabel(evaluation.jurisdiction),
      outcome:
        businessStaticOnly || contactFormStaticOnly
          ? "Nessun rilievo osservato staticamente"
          : staticAbsenceOnly
            ? "Nessun banner/CMP osservato staticamente"
            : (OUTCOME_LABELS[evaluation.outcome] ?? evaluation.outcome),
      risk: evaluation.risk !== null ? (RISK_LABELS[evaluation.risk] ?? evaluation.risk) : null,
      confidence: CONFIDENCE_LABELS[evaluation.confidence] ?? evaluation.confidence,
      requiresHumanReview: evaluation.requiresHumanReview,
      suggestions: [...suggestions],
    };
  });
  const findings: FindingView[] = report.findings.map((finding) => ({
    title: finding.title,
    interpretation: finding.interpretation,
    suggestions: finding.suggestedCorrections,
    questions: finding.humanReviewQuestions,
  }));
  const summary = report.evaluationRun?.summary;
  const fallbackCounts: Record<string, number> = {};
  for (const item of report.evaluations)
    fallbackCounts[item.outcome] = (fallbackCounts[item.outcome] ?? 0) + 1;
  return {
    counts: summary ? { ...summary.counts } : fallbackCounts,
    maxRisk: summary?.maxTechnicalRisk
      ? (RISK_LABELS[summary.maxTechnicalRisk] ?? summary.maxTechnicalRisk)
      : null,
    hasUndetermined: summary ? summary.hasUndetermined : false,
    requiresHumanReview: summary
      ? summary.requiresHumanReview
      : rows.some((row) => row.requiresHumanReview),
    limitations: report.limitations,
    rules: rows,
    findings,
  };
}
