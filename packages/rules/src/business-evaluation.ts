import {
  businessCollectionEvidenceSchema,
  businessEvidenceSchema,
  htmlEvidenceSchema,
} from "@site-compliance/shared";
import type {
  BusinessEvidence,
  BusinessEvidenceData,
  BusinessEvidenceIndex,
  HtmlEvidence,
  ObservedEvidence,
} from "@site-compliance/shared";
import { JURISDICTION_GROUPS } from "./applicability.js";
import type { AutomaticDecision, EvaluationContext } from "./index.js";

type Page = HtmlEvidence & { data: Extract<HtmlEvidence["data"], { recordType: "page" }> };
type Scan = HtmlEvidence & { data: Extract<HtmlEvidence["data"], { recordType: "scan" }> };
type Business<K extends BusinessEvidenceData["recordType"]> = BusinessEvidence & {
  data: Extract<BusinessEvidenceData, { recordType: K }>;
};

const unique = (ids: readonly string[]) => [...new Set(ids)].sort();
/** Prudent defaults aligned with the locked baselines: risk only on a real verdict, low
 * confidence unless a positive observation was actually verified, human review otherwise. */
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

/** Same evidence-level completeness as the consent baseline: the business stream carries its own
 * truncation and the locked page status already attests a consistent body. */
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

interface BusinessCoverage {
  valid: boolean;
  automatic: boolean;
  pages: Page[];
  summaries: Business<"business_page">[];
  technical: boolean;
  complete: boolean;
  ids: string[];
}

function coverage(evidence: readonly ObservedEvidence[]): BusinessCoverage {
  const valid = businessCollectionEvidenceSchema.safeParse(evidence).success;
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
  const summaries: Business<"business_page">[] = [];
  for (const item of evidence) {
    if (item.collector.id !== "html-business") continue;
    const parsed = businessEvidenceSchema.safeParse(item);
    if (parsed.success && parsed.data.data.recordType === "business_page")
      summaries.push(parsed.data as Business<"business_page">);
  }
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
  return { valid, automatic, pages, summaries, technical, complete, ids };
}

/** The declared seat is the only prudent pertinence signal: a target market or worldwide alone
 * does not establish establishment, legal form or commercial nature of the scanned site. */
function seatInScope(request: EvaluationContext["request"], region: "EU" | "GB"): boolean {
  return region === "EU"
    ? JURISDICTION_GROUPS.EU.includes(request.operatorCountry)
    : request.operatorCountry === "GB";
}

/** Business records referenced by the index that exist in the evidence of this scan. */
function indexEvidenceIds(index: BusinessEvidenceIndex): string[] {
  return index.categories
    .flatMap((category) => [
      ...(category.preferred ? [category.preferred] : []),
      ...category.alternatives,
    ])
    .flatMap((candidate) => candidate.evidenceIds);
}

const STRONG_CATEGORIES: readonly string[] = ["organisation", "identifier", "address", "registry"];
const nonExcludedCandidates = (index: BusinessEvidenceIndex) =>
  index.categories
    .flatMap((category) => [
      ...(category.preferred ? [category.preferred] : []),
      ...category.alternatives,
    ])
    .filter((candidate) => !candidate.excluded);
const strongObserved = (index: BusinessEvidenceIndex, pageId: string) =>
  index.categories
    .filter(
      (category) =>
        STRONG_CATEGORIES.includes(category.category) &&
        category.status === "observed" &&
        category.preferred !== null &&
        !category.preferred.excluded &&
        category.preferred.pageEvidenceIds.includes(pageId),
    )
    .map((category) => category.category);

/**
 * Technical findability of a page with corporate information. A positive outcome verifies
 * findability only: completeness, authenticity, ownership and registry data stay unverified,
 * and no single VAT ID, address, email or registry reference proves anything by itself.
 */
export function evaluateCorporateInfoFindability(
  evidence: readonly ObservedEvidence[],
  context: EvaluationContext,
  index: BusinessEvidenceIndex,
  region: "EU" | "GB",
): AutomaticDecision {
  const scope = coverage(evidence);
  if (!scope.valid || !scope.automatic)
    return decision(
      "inconclusive",
      [],
      "Le evidenze del flusso aziendale o i loro riferimenti sono incoerenti, incompleti o di provenienza non automatica; revisione necessaria.",
    );
  if (!seatInScope(context.request, region))
    return decision(
      "manual_review_required",
      scope.ids,
      "La sede dichiarata non rientra nell'ambito UE/GB: il solo mercato destinatario o worldwide non dimostra stabilimento, forma giuridica o natura commerciale del sito. Revisione legale necessaria; la baseline non è applicata come certezza.",
    );
  const refs = [...scope.ids, ...indexEvidenceIds(index)];
  if (scope.technical)
    return decision(
      "technical_error",
      scope.ids,
      "Errori tecnici hanno impedito la raccolta statica: le informazioni aziendali non sono osservabili in modo affidabile.",
    );
  if (!scope.complete)
    return decision(
      "inconclusive",
      refs,
      "Raccolta incompleta o troncata: evidenze insufficienti. Nessun segnale osservato non dimostra l'assenza di informazioni aziendali.",
    );
  const legal = index.categories.find((category) => category.category === "legal_notice");
  const legalPages = scope.summaries
    .filter((summary) => summary.data.pageRole === "legal_notice")
    .map((summary) => summary.data.pageEvidenceId)
    .filter((id) => scope.pages.some((page) => page.id === id && completePage(page)));
  if (legalPages.some((pageId) => strongObserved(index, pageId).length >= 2))
    return decision(
      "no_concern_observed",
      refs,
      "Una pagina interna analizzata con più categorie aziendali coerenti è stata rilevata: reperibilità tecnica verificata. Completezza, autenticità e titolarità non sono state verificate, nessun registro è stato consultato e nessun singolo dato prova conformità.",
    );
  if (legal?.preferred && !legal.preferred.excluded)
    return decision(
      "manual_review_required",
      refs,
      "È stato rilevato un riferimento a una pagina di note legali o informazioni aziendali, ma il documento non è stato analizzato o verificato. Revisione manuale necessaria.",
    );
  const candidates = nonExcludedCandidates(index);
  if (
    !candidates.length &&
    index.categories.some((category) => category.alternatives.length || category.preferred)
  )
    return decision(
      "manual_review_required",
      refs,
      "Sono stati osservati soltanto segnali esclusi (segnaposto, copyright o riferimenti d'ordine): non contano come prova e richiedono revisione manuale.",
    );
  const strongPresent = STRONG_CATEGORIES.some((categoryName) => {
    const category = index.categories.find((item) => item.category === categoryName);
    return (
      category !== undefined &&
      category.status === "observed" &&
      category.preferred !== null &&
      !category.preferred.excluded
    );
  });
  if (strongPresent)
    return decision(
      "potential_concern",
      refs,
      "Segnali aziendali rilevanti (organizzazione, identificativi, indirizzo o registro) sono stati osservati senza una pagina informativa reperibile nelle pagine analizzate. Possibile problema da verificare manualmente: l'assenza statica non prova un'assenza reale.",
    );
  if (candidates.length)
    return decision(
      "manual_review_required",
      refs,
      "Sono stati osservati solo segnali deboli o distribuiti senza una pagina informativa: revisione manuale necessaria.",
    );
  return decision(
    "no_concern_observed",
    scope.ids,
    "Nessuna pagina informativa aziendale e nessun segnale rilevante osservato nelle pagine analizzate completamente. Non è dedotta natura privata o non commerciale del sito e nessun campo specifico è dichiarato sempre obbligatorio: tipo di operatore, forma societaria e attività restano sconosciuti.",
  );
}

/**
 * Necessity of manual review of observed corporate indicators. Presence, category, format and
 * redacted provenance are never a legal verification: no registry lookup or authenticity check
 * is performed, and placeholder or excluded wording never counts as proof.
 */
export function evaluateCorporateIndicatorsReview(
  evidence: readonly ObservedEvidence[],
  context: EvaluationContext,
  index: BusinessEvidenceIndex,
  region: "EU" | "GB",
): AutomaticDecision {
  const scope = coverage(evidence);
  if (!scope.valid || !scope.automatic)
    return decision(
      "inconclusive",
      [],
      "Le evidenze del flusso aziendale o i loro riferimenti sono incoerenti, incompleti o di provenienza non automatica; revisione necessaria.",
    );
  if (!seatInScope(context.request, region))
    return decision(
      "manual_review_required",
      scope.ids,
      "La sede dichiarata non rientra nell'ambito UE/GB: il solo mercato destinatario o worldwide non dimostra stabilimento, forma giuridica o natura commerciale del sito. Revisione legale necessaria; la baseline non è applicata come certezza.",
    );
  const refs = [...scope.ids, ...indexEvidenceIds(index)];
  if (scope.technical)
    return decision(
      "technical_error",
      scope.ids,
      "Errori tecnici hanno impedito la raccolta statica: gli indicatori aziendali non sono osservabili in modo affidabile.",
    );
  if (!scope.complete)
    return decision(
      "inconclusive",
      refs,
      "Raccolta incompleta o troncata: evidenze insufficienti per valutare gli indicatori aziendali osservati.",
    );
  const candidates = nonExcludedCandidates(index);
  if (candidates.length)
    return decision(
      "manual_review_required",
      refs,
      "Indicatori aziendali osservati richiedono revisione manuale: nessun singolo VAT ID, indirizzo, email o riferimento a registro prova conformità, e lookup o autenticità dei registri restano fuori ambito.",
    );
  if (index.categories.some((category) => category.alternatives.length || category.preferred))
    return decision(
      "manual_review_required",
      refs,
      "Sono stati osservati soltanto segnali esclusi (segnaposto, copyright o riferimenti d'ordine): non contano come prova e richiedono revisione manuale.",
    );
  return decision(
    "no_concern_observed",
    scope.ids,
    "Nessun indicatore aziendale osservato nelle pagine analizzate completamente. Non è dedotta natura privata o non commerciale del sito e l'assenza statica non prova un'assenza reale.",
  );
}
