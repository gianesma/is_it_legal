import {
  consentCollectionEvidenceSchema,
  consentEvidenceSchema,
  htmlEvidenceSchema,
} from "@site-compliance/shared";
import type {
  ConsentEvidence,
  ConsentEvidenceData,
  HtmlEvidence,
  ObservedEvidence,
  SiteEvidenceIndex,
} from "@site-compliance/shared";
import type { AutomaticDecision } from "./index.js";

type Page = HtmlEvidence & { data: Extract<HtmlEvidence["data"], { recordType: "page" }> };
type Scan = HtmlEvidence & { data: Extract<HtmlEvidence["data"], { recordType: "scan" }> };
type Consent<K extends ConsentEvidenceData["recordType"]> = ConsentEvidence & {
  data: Extract<ConsentEvidenceData, { recordType: K }>;
};

const unique = (ids: readonly string[]) => [...new Set(ids)].sort();
/** Prudent defaults aligned with the locked documentary baselines: risk only on a real verdict,
 * low confidence unless a positive observation was actually verified, human review otherwise. */
const decision = (
  outcome: AutomaticDecision["outcome"],
  ids: readonly string[],
  rationale: string,
): AutomaticDecision => ({
  outcome,
  evidenceIds: unique(ids),
  rationale,
  risk:
    outcome === "no_concern_observed"
      ? "none_detected"
      : outcome === "potential_concern"
        ? "low"
        : null,
  confidence: ["no_concern_observed", "not_applicable"].includes(outcome) ? "medium" : "low",
  requiresHumanReview: outcome !== "not_applicable",
});

/** Truncation declared by explicit collection limits is incompleteness, not an unexpected error. */
const partialReasons = new Set([
  "response_too_large",
  "scan_limit_exceeded",
  "page_limit",
  "queue_limit",
  "cancelled",
]);

/**
 * Consent completeness is evidence-level: the consent stream carries its own truncation and the
 * locked page status already attests a consistent body. Unlike the documentary baseline, no
 * transport record is required, so the pure parser corpus stays evaluable offline.
 */
function completePage(page: Page): boolean {
  const data = page.data;
  return (
    data.analysisStatus === "complete" &&
    data.reason === null &&
    !data.truncated &&
    !data.titleTruncated &&
    !data.baseIgnored &&
    data.parseErrors === 0 &&
    data.contentType === "text/html" &&
    data.bytesRead > 0 &&
    data.bodySha256 !== null &&
    data.statusCode !== null &&
    data.statusCode >= 200 &&
    data.statusCode < 300 &&
    data.origin !== null &&
    data.finalUrl !== null &&
    new URL(data.origin).origin === new URL(data.finalUrl).origin &&
    data.linksObserved === data.linksRetained &&
    data.formsObserved === data.formsRetained
  );
}

interface ConsentCoverage {
  /** Locked HTML validation plus consent references; every record is individually parsed. */
  valid: boolean;
  automatic: boolean;
  pages: Page[];
  summaries: Consent<"consent_page">[];
  candidates: Consent<"cookie_policy_candidate">[];
  containers: Consent<"consent_container">[];
  standalone: Consent<"consent_action">[];
  hints: Consent<"cmp_hint">[];
  technical: boolean;
  complete: boolean;
  ids: string[];
}

function coverage(evidence: readonly ObservedEvidence[]): ConsentCoverage {
  const valid = consentCollectionEvidenceSchema.safeParse(evidence).success;
  const pages: Page[] = [];
  const scans: Scan[] = [];
  const transportIds = new Set<string>();
  let automatic = true;
  for (const item of evidence) {
    if (item.collector.id !== "html-static") continue;
    if (item.collectionMethod !== "automatic") {
      automatic = false;
      continue;
    }
    const parsed = htmlEvidenceSchema.safeParse(item);
    if (!parsed.success) continue;
    const data = parsed.data;
    if (data.data.recordType === "page") {
      pages.push(data as Page);
      if (data.data.transportEvidenceId) transportIds.add(data.data.transportEvidenceId);
    } else if (data.data.recordType === "scan") scans.push(data as Scan);
  }
  let scanComplete = scans.length === 0;
  if (scans.length === 1) {
    const data = scans[0]?.data;
    scanComplete =
      data !== undefined &&
      data.status === "complete" &&
      data.reason === null &&
      !data.queueTruncated &&
      data.pendingUrls === 0 &&
      data.pagesObserved === pages.length &&
      data.pagesAttempted === pages.length;
  }
  const consent: ConsentEvidence[] = [];
  for (const item of evidence) {
    if (item.collector.id !== "html-consent") continue;
    const parsed = consentEvidenceSchema.safeParse(item);
    if (parsed.success) consent.push(parsed.data);
  }
  const of = <K extends ConsentEvidenceData["recordType"]>(recordType: K) =>
    consent.filter((item): item is Consent<K> => item.data.recordType === recordType);
  const summaries = of("consent_page");
  const technical = pages.some(
    (page) => page.data.analysisStatus === "error" && !partialReasons.has(page.data.reason ?? ""),
  );
  const complete =
    valid &&
    automatic &&
    pages.length > 0 &&
    scanComplete &&
    pages.every(completePage) &&
    summaries.length === pages.length &&
    pages.every(
      (page) => summaries.filter((summary) => summary.data.pageEvidenceId === page.id).length === 1,
    ) &&
    summaries.every((summary) => !summary.data.truncated);
  const ids = unique([
    ...pages.map((page) => page.id),
    ...scans.map((scan) => scan.id),
    ...summaries.map((summary) => summary.id),
    ...transportIds,
  ]);
  return {
    valid,
    automatic,
    pages,
    summaries,
    candidates: of("cookie_policy_candidate"),
    containers: of("consent_container"),
    standalone: of("consent_action").filter((item) => item.data.containerEvidenceId === null),
    hints: of("cmp_hint"),
    technical,
    complete,
    ids,
  };
}

/**
 * Technical findability of a Cookie Policy candidate. The index and priority are the locked ones;
 * only the additive stream is read here. A positive outcome verifies findability, never content.
 */
export function evaluateCookiePolicyFindability(
  evidence: readonly ObservedEvidence[],
  index: SiteEvidenceIndex,
): AutomaticDecision {
  const scope = coverage(evidence);
  if (!scope.valid || !scope.automatic)
    return decision(
      "inconclusive",
      [],
      "Le evidenze del flusso di consenso o i loro riferimenti sono incoerenti, incompleti o di provenienza non automatica; revisione necessaria.",
    );
  const cookie = index.categories.find((category) => category.category === "cookie");
  const preferred = cookie?.preferred;
  const refs = [...scope.ids, ...scope.candidates.map((candidate) => candidate.id)];
  if (scope.candidates.length) {
    const analyzed =
      preferred !== null &&
      preferred !== undefined &&
      preferred.relation === "internal" &&
      preferred.contentCollected &&
      preferred.analysis === "complete" &&
      preferred.pageEvidenceIds.some((id) =>
        scope.pages.some((page) => page.id === id && completePage(page)),
      );
    if (analyzed)
      return decision(
        "no_concern_observed",
        [...refs, ...(preferred ? preferred.evidenceIds : [])],
        "Una pagina interna analizzata candidata a Cookie Policy è stata rilevata: reperibilità tecnica verificata. Contenuto, correttezza e completezza giuridica non sono stati verificati; la selezione segue l'indice e le alternative restano nelle evidenze.",
      );
    if (preferred?.relation === "external")
      return decision(
        "manual_review_required",
        refs,
        "È stato rilevato un collegamento esterno candidato Cookie Policy; il contenuto non è stato raccolto. Revisione manuale necessaria, senza giudizio di validità.",
      );
    if (
      preferred?.pageEvidenceIds.some((id) =>
        scope.pages.some(
          (page) =>
            page.id === id &&
            page.data.analysisStatus === "error" &&
            !partialReasons.has(page.data.reason ?? ""),
        ),
      )
    )
      return decision(
        "technical_error",
        refs,
        "Un errore tecnico ha impedito la raccolta della pagina candidata Cookie Policy; non è un esito negativo sulla reperibilità.",
      );
    if (preferred && (preferred.analysis === "partial" || preferred.contentCollected))
      return decision(
        "inconclusive",
        refs,
        "Il candidato Cookie Policy dispone di contenuto parziale o non analizzabile: evidenze insufficienti per completare la valutazione.",
      );
    return decision(
      "manual_review_required",
      refs,
      "È stato rilevato un collegamento candidato Cookie Policy, ma il documento non è stato analizzato o verificato. Revisione manuale necessaria.",
    );
  }
  if (scope.technical)
    return decision(
      "technical_error",
      scope.ids,
      "Errori tecnici hanno impedito la raccolta statica: non è possibile concludere che manchi una Cookie Policy candidata.",
    );
  if (!scope.complete)
    return decision(
      "inconclusive",
      scope.ids,
      "Raccolta incompleta o troncata: evidenze insufficienti. Nessun candidato osservato non dimostra l'assenza di una Cookie Policy.",
    );
  return decision(
    "potential_concern",
    scope.ids,
    "Nessun candidato Cookie Policy è stato rilevato nelle sole pagine analizzate della raccolta limitata completata. Possibile problema di reperibilità da verificare manualmente: l'assenza statica non prova un'assenza reale, perché JavaScript, CSS, traffico e Set-Cookie non sono osservati.",
  );
}

function containerActions(container: Consent<"consent_container">): Set<string> {
  return new Set(
    container.data.actions
      .split(",")
      .map((action) => action.trim())
      .filter(Boolean),
  );
}

/**
 * Necessity of manual review for the static consent interface. A banner with complete choices is
 * always reviewed, never certified; nothing observed is never read as absence of non-essential
 * cookies. Aggregated over sets only, so no outcome depends on evidence order.
 */
export function evaluateConsentInterfaceReview(
  evidence: readonly ObservedEvidence[],
): AutomaticDecision {
  const scope = coverage(evidence);
  if (!scope.valid || !scope.automatic)
    return decision(
      "inconclusive",
      [],
      "Le evidenze del flusso di consenso o i loro riferimenti sono incoerenti, incompleti o di provenienza non automatica; revisione necessaria.",
    );
  const refs = [
    ...scope.ids,
    ...scope.containers.map((container) => container.id),
    ...scope.standalone.map((action) => action.id),
    ...scope.hints.map((hint) => hint.id),
  ];
  if (scope.technical)
    return decision(
      "technical_error",
      scope.ids,
      "Errori tecnici hanno impedito la raccolta statica: l'interfaccia di consenso non è osservabile in modo affidabile.",
    );
  if (!scope.complete)
    return decision(
      "inconclusive",
      refs,
      "Raccolta incompleta o troncata: evidenze insufficienti per valutare l'interfaccia di consenso statica.",
    );
  const withChoices = scope.containers.some((container) => {
    const actions = containerActions(container);
    return actions.has("accept") && (actions.has("reject") || actions.has("preferences"));
  });
  if (withChoices)
    return decision(
      "manual_review_required",
      refs,
      "Interfaccia statica con accettazione e alternativa (rifiuto o preferenze) osservata: sempre revisione manuale. Il markup statico non dimostra un consenso valido né un'interfaccia conforme, e nessun esito positivo è derivabile da questa osservazione.",
    );
  const withAnyAction = scope.containers.some((container) => containerActions(container).size > 0);
  if (withAnyAction)
    return decision(
      "manual_review_required",
      refs,
      "Interfaccia statica osservata con sola accettazione: nessun controllo alternativo (rifiuto o preferenze) è stato rilevato nel markup. Revisione manuale con verifica dell'equivalenza delle scelte, non deducibile staticamente.",
    );
  if (scope.containers.length)
    return decision(
      "manual_review_required",
      refs,
      "Contenitore con segnali di consenso osservato, ma le azioni non sono classificabili con il vocabolario conservativo: revisione manuale.",
    );
  if (scope.standalone.length)
    return decision(
      "manual_review_required",
      refs,
      "Controllo di consenso isolato osservato (es. impostazioni o preferenze) senza un contenitore: revisione manuale del comportamento reale.",
    );
  if (scope.hints.length)
    return decision(
      "manual_review_required",
      refs,
      "Indicatore CMP generico osservato senza interfaccia statica rilevata: revisione manuale; il componente può essere caricato via JavaScript, che non è osservato.",
    );
  return decision(
    "no_concern_observed",
    scope.ids,
    "Nessun banner o indicatore CMP statico osservato nelle pagine analizzate completamente. Nessuna violazione è dedotta e nessuna assenza di cookie non essenziali è conclusa: JavaScript, CSS, traffico di rete e Set-Cookie non sono osservati.",
  );
}
