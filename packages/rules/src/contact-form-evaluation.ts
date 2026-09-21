import {
  contactFormCollectionEvidenceSchema,
  contactFormEvidenceSchema,
  htmlEvidenceSchema,
} from "@site-compliance/shared";
import type {
  ContactEvidenceIndex,
  ContactFormEvidence,
  ContactFormEvidenceData,
  HtmlEvidence,
  ObservedEvidence,
} from "@site-compliance/shared";
import { JURISDICTION_GROUPS } from "./applicability.js";
import type { AutomaticDecision, EvaluationContext } from "./index.js";

type Page = HtmlEvidence & { data: Extract<HtmlEvidence["data"], { recordType: "page" }> };
type Scan = HtmlEvidence & { data: Extract<HtmlEvidence["data"], { recordType: "scan" }> };
type Contact<K extends ContactFormEvidenceData["recordType"]> = ContactFormEvidence & {
  data: Extract<ContactFormEvidenceData, { recordType: K }>;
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

/** Same evidence-level completeness as the consent and business baselines: the contact-form stream
 * carries its own truncation and the locked page status already attests a consistent body. */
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

interface ContactCoverage {
  valid: boolean;
  automatic: boolean;
  pages: Page[];
  summaries: Contact<"contact_form_page">[];
  technical: boolean;
  complete: boolean;
  ids: string[];
}

function coverage(evidence: readonly ObservedEvidence[]): ContactCoverage {
  const valid = contactFormCollectionEvidenceSchema.safeParse(evidence).success;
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
  const summaries: Contact<"contact_form_page">[] = [];
  for (const item of evidence) {
    if (item.collector.id !== "html-contact-form") continue;
    const parsed = contactFormEvidenceSchema.safeParse(item);
    if (parsed.success && parsed.data.data.recordType === "contact_form_page")
      summaries.push(parsed.data as Contact<"contact_form_page">);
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

/** Contact-form records referenced by the index that exist in the evidence of this scan. */
function indexEvidenceIds(index: ContactEvidenceIndex): string[] {
  return index.categories
    .flatMap((category) => [
      ...(category.preferred ? [category.preferred] : []),
      ...category.alternatives,
    ])
    .flatMap((candidate) => candidate.evidenceIds);
}

/**
 * Pages and form records of the evaluated forms: only forms classified `contact` or `support`.
 * Excluded or ambiguous observations never become contact forms automatically, and a candidate
 * that only carries apparent false positives is never evaluated.
 */
function evaluatedForms(index: ContactEvidenceIndex, evidence: readonly ObservedEvidence[]) {
  const candidates = index.categories
    .filter((category) => ["contact", "support"].includes(category.category))
    .flatMap((category) => [
      ...(category.preferred ? [category.preferred] : []),
      ...category.alternatives,
    ])
    .filter((candidate) => !candidate.excluded);
  const formEvidenceIds = new Set(candidates.flatMap((candidate) => candidate.formEvidenceIds));
  const pageEvidenceIds = new Set(candidates.flatMap((candidate) => candidate.pageEvidenceIds));
  const forms: Contact<"contact_form">[] = [];
  for (const item of evidence) {
    if (item.collector.id !== "html-contact-form") continue;
    const parsed = contactFormEvidenceSchema.safeParse(item);
    if (
      parsed.success &&
      parsed.data.data.recordType === "contact_form" &&
      formEvidenceIds.has(parsed.data.data.formEvidenceId) &&
      (parsed.data.data.classification === "contact" ||
        parsed.data.data.classification === "support")
    )
      forms.push(parsed.data as Contact<"contact_form">);
  }
  return { candidates, formEvidenceIds, pageEvidenceIds, forms };
}

/**
 * Technical findability of a privacy notice next to a contact or support form. A positive outcome
 * verifies the static presence of a privacy reference inside the form or on the same collected
 * page only: content and adequacy of the referenced document are never verified, a privacy
 * acknowledgement checkbox is not a consent and never replaces the notice, and no consent is
 * required for the mere sending of a request because the legal basis is not statically
 * determinable. Excluded or ambiguous observations never become contact forms automatically.
 */
export function evaluateContactPrivacyFindability(
  evidence: readonly ObservedEvidence[],
  context: EvaluationContext,
  index: ContactEvidenceIndex,
  region: "EU" | "GB",
): AutomaticDecision {
  const scope = coverage(evidence);
  if (!scope.valid || !scope.automatic)
    return decision(
      "inconclusive",
      [],
      "Le evidenze del flusso contact-form o i loro riferimenti sono incoerenti, incompleti o di provenienza non automatica; revisione necessaria.",
    );
  if (!seatInScope(context.request, region))
    return decision(
      "manual_review_required",
      scope.ids,
      "La sede dichiarata non rientra nell'ambito UE/GB: il solo mercato destinatario o worldwide non dimostra stabilimento o natura del sito. Revisione legale necessaria; la baseline non è applicata come certezza.",
    );
  const refs = [...scope.ids, ...indexEvidenceIds(index)];
  if (scope.technical)
    return decision(
      "technical_error",
      scope.ids,
      "Errori tecnici hanno impedito la raccolta statica: la reperibilità dell'informativa presso i moduli non è osservabile in modo affidabile.",
    );
  if (!scope.complete)
    return decision(
      "inconclusive",
      refs,
      "Raccolta incompleta o troncata: evidenze insufficienti. Nessun riferimento osservato non dimostra l'assenza dell'informativa privacy.",
    );
  const forms = evaluatedForms(index, evidence);
  if (!forms.candidates.length)
    return decision(
      "no_concern_observed",
      scope.ids,
      "Nessun modulo classificato contact o support nelle pagine analizzate completamente: il controllo non ha un oggetto. L'assenza statica non prova un'assenza reale e i moduli esclusi o ambigui non diventano moduli di contatto automaticamente.",
    );
  const privacy = index.categories
    .filter((category) => category.category === "privacy_reference")
    .flatMap((category) => [
      ...(category.preferred ? [category.preferred] : []),
      ...category.alternatives,
    ]);
  const overlaps = (pages: readonly string[]) => pages.some((id) => forms.pageEvidenceIds.has(id));
  const inForm = privacy.filter((candidate) => candidate.outcome === "observed_in_form");
  if (inForm.some((candidate) => overlaps(candidate.pageEvidenceIds)))
    return decision(
      "no_concern_observed",
      refs,
      "Riferimento a un'informativa privacy osservato dentro il modulo di contatto o supporto nelle pagine analizzate: riscontro tecnico di reperibilità. Contenuto e adeguatezza del documento non sono verificati, una checkbox di presa visione non è un consenso e non sostituisce l'informativa.",
    );
  const onPage = privacy.filter((candidate) => candidate.outcome === "observed_on_collected_page");
  if (onPage.some((candidate) => overlaps(candidate.pageEvidenceIds)))
    return decision(
      "no_concern_observed",
      refs,
      "Riferimento a un'informativa privacy osservato nella stessa pagina raccolta del modulo di contatto o supporto, ma non dentro il modulo: riscontro tecnico di reperibilità. Contenuto e adeguatezza del documento non sono verificati e l'associazione funzionale al modulo resta da verificare.",
    );
  if (privacy.length)
    return decision(
      "manual_review_required",
      refs,
      "Un riferimento a un'informativa privacy è stato osservato altrove nelle pagine raccolte, ma non nel modulo di contatto o supporto né nella sua pagina: revisione manuale necessaria, senza giudizio di adeguatezza.",
    );
  return decision(
    "potential_concern",
    refs,
    "Nessun riferimento a un'informativa privacy è stato osservato presso i moduli contact o support nelle pagine analizzate completamente. Possibile problema di reperibilità da verificare manualmente: l'assenza statica non prova un'assenza reale.",
  );
}

interface MarketingObservations {
  checkedOrRequired: Contact<"contact_checkbox">[];
  combined: Contact<"contact_checkbox">[];
  separate: Contact<"contact_checkbox">[];
  ambiguous: Contact<"contact_checkbox">[];
}

/** Apparent marketing choices of the evaluated forms, aggregated over sets so no outcome depends
 * on evidence order. A privacy acknowledgement checkbox is never a consent and never a marketing
 * choice: only controls with an observed marketing purpose are considered here. */
function marketingObservations(
  evidence: readonly ObservedEvidence[],
  formEvidenceIds: Set<string>,
): MarketingObservations {
  const checkedOrRequired: Contact<"contact_checkbox">[] = [];
  const combined: Contact<"contact_checkbox">[] = [];
  const separate: Contact<"contact_checkbox">[] = [];
  const ambiguous: Contact<"contact_checkbox">[] = [];
  for (const item of evidence) {
    if (item.collector.id !== "html-contact-form") continue;
    const parsed = contactFormEvidenceSchema.safeParse(item);
    if (!parsed.success || parsed.data.data.recordType !== "contact_checkbox") continue;
    const data = parsed.data.data;
    if (!formEvidenceIds.has(data.formEvidenceId)) continue;
    const purposes = data.matchedPurposes
      .split(",")
      .map((purpose) => purpose.trim())
      .filter(Boolean);
    if (!purposes.includes("marketing") && data.purpose === "ambiguous") {
      ambiguous.push(parsed.data as Contact<"contact_checkbox">);
      continue;
    }
    if (!purposes.includes("marketing")) continue;
    const record = parsed.data as Contact<"contact_checkbox">;
    if (data.checkedStatically || data.required) checkedOrRequired.push(record);
    else if (purposes.length > 1) combined.push(record);
    else separate.push(record);
  }
  return { checkedOrRequired, combined, separate, ambiguous };
}

/**
 * Static review of apparent marketing choices in contact or support forms. A separate,
 * non-pre-selected marketing checkbox is always manual review and never a proof of valid consent;
 * a statically checked or required marketing control, or one apparently combined with a privacy
 * or terms wording, is a prudent potential concern; an ambiguous control is manual review; the
 * static absence of a marketing checkbox never proves the absence of marketing. No consent is
 * required for the mere sending of a request: the legal basis is not statically determinable.
 */
export function evaluateContactMarketingReview(
  evidence: readonly ObservedEvidence[],
  context: EvaluationContext,
  index: ContactEvidenceIndex,
  region: "EU" | "GB",
): AutomaticDecision {
  const scope = coverage(evidence);
  if (!scope.valid || !scope.automatic)
    return decision(
      "inconclusive",
      [],
      "Le evidenze del flusso contact-form o i loro riferimenti sono incoerenti, incompleti o di provenienza non automatica; revisione necessaria.",
    );
  if (!seatInScope(context.request, region))
    return decision(
      "manual_review_required",
      scope.ids,
      "La sede dichiarata non rientra nell'ambito UE/GB: il solo mercato destinatario o worldwide non dimostra stabilimento o natura del sito. Revisione legale necessaria; la baseline non è applicata come certezza.",
    );
  if (scope.technical)
    return decision(
      "technical_error",
      scope.ids,
      "Errori tecnici hanno impedito la raccolta statica: le scelte marketing non sono osservabili in modo affidabile.",
    );
  if (!scope.complete)
    return decision(
      "inconclusive",
      [...scope.ids, ...indexEvidenceIds(index)],
      "Raccolta incompleta o troncata: evidenze insufficienti per revisionare le scelte marketing osservate.",
    );
  const forms = evaluatedForms(index, evidence);
  const observations = marketingObservations(evidence, forms.formEvidenceIds);
  const ids = [
    ...scope.ids,
    ...observations.checkedOrRequired.map((item) => item.id),
    ...observations.combined.map((item) => item.id),
    ...observations.separate.map((item) => item.id),
    ...observations.ambiguous.map((item) => item.id),
  ];
  if (observations.checkedOrRequired.length || observations.combined.length)
    return decision(
      "potential_concern",
      ids,
      "Una scelta marketing osservata è staticamente preselezionata, obbligatoria o apparentemente accorpata alla presa visione della privacy o ai termini in un unico controllo. Possibile problema da verificare manualmente: il markup statico non dimostra un consenso valido, né una violazione, e nessun consenso è richiesto per il semplice invio di una richiesta perché la base giuridica non è determinabile staticamente.",
    );
  if (observations.separate.length || observations.ambiguous.length)
    return decision(
      "manual_review_required",
      ids,
      "Una scelta marketing separata e non preselezionata, o una checkbox ambigua, è stata osservata: sempre revisione manuale, mai prova di un consenso valido. Il markup statico non osserva il comportamento reale del controllo.",
    );
  return decision(
    "no_concern_observed",
    scope.ids,
    "Nessuna scelta marketing è stata osservata nei moduli contact o support delle pagine analizzate completamente. L'assenza statica di una checkbox marketing non prova l'assenza di marketing e una checkbox di presa visione della privacy osservata non è un consenso.",
  );
}

const PERSONAL_FIELD_CATEGORIES: readonly string[] = ["name", "email", "phone", "message"];

/**
 * Global technical baseline on the static send configuration of contact or support forms. A GET
 * declaration with personal field categories is a prudent technical concern (values would be
 * serialized into the request target); an external action or a file field is manual review;
 * POST or same-origin alone never proves security. Technical observation only: no legal
 * applicability is inferred and the real submission is never observed.
 */
export function evaluateContactSendConfiguration(
  evidence: readonly ObservedEvidence[],
  _context: EvaluationContext,
  index: ContactEvidenceIndex,
): AutomaticDecision {
  const scope = coverage(evidence);
  if (!scope.valid || !scope.automatic)
    return decision(
      "inconclusive",
      [],
      "Le evidenze del flusso contact-form o i loro riferimenti sono incoerenti, incompleti o di provenienza non automatica; revisione necessaria.",
    );
  if (scope.technical)
    return decision(
      "technical_error",
      scope.ids,
      "Errori tecnici hanno impedito la raccolta statica: la configurazione di invio non è osservabile in modo affidabile.",
    );
  if (!scope.complete)
    return decision(
      "inconclusive",
      [...scope.ids, ...indexEvidenceIds(index)],
      "Raccolta incompleta o troncata: evidenze insufficienti per osservare la configurazione di invio.",
    );
  const forms = evaluatedForms(index, evidence);
  const formIds = new Set(forms.forms.map((form) => form.data.formEvidenceId));
  const personalFieldsByForm = new Map<string, Set<string>>();
  const fileFields = new Set<string>();
  for (const item of evidence) {
    if (item.collector.id !== "html-contact-form") continue;
    const parsed = contactFormEvidenceSchema.safeParse(item);
    if (!parsed.success || parsed.data.data.recordType !== "contact_field") continue;
    const data = parsed.data.data;
    if (!formIds.has(data.formEvidenceId)) continue;
    if (data.category === "file") fileFields.add(item.id);
    if (PERSONAL_FIELD_CATEGORIES.includes(data.category)) {
      const set = personalFieldsByForm.get(data.formEvidenceId) ?? new Set<string>();
      set.add(item.id);
      personalFieldsByForm.set(data.formEvidenceId, set);
    }
  }
  const external = forms.forms.filter((form) => form.data.actionRelation === "external");
  const getWithPersonal = forms.forms.filter(
    (form) =>
      form.data.method === "get" &&
      (personalFieldsByForm.get(form.data.formEvidenceId)?.size ?? 0) > 0,
  );
  const ids = [
    ...scope.ids,
    ...forms.forms.map((form) => form.id),
    ...fileFields,
    ...[...personalFieldsByForm.values()].flatMap((set) => [...set]),
  ];
  if (getWithPersonal.length)
    return decision(
      "potential_concern",
      ids,
      "Un modulo contact o support dichiara staticamente il metodo GET con categorie di campi personali osservate: rilievo tecnico prudente, perché la presentazione GET serializza i valori nell'URL. Nessuna conclusione legale e nessuna osservazione dell'invio reale.",
    );
  if (external.length || fileFields.size)
    return decision(
      "manual_review_required",
      ids,
      "Un modulo contact o support dichiara un'action esterna o un campo file: revisione manuale necessaria. La destinazione e il contenuto non sono seguiti né verificati.",
    );
  if (!forms.candidates.length)
    return decision(
      "no_concern_observed",
      scope.ids,
      "Nessun modulo classificato contact o support nelle pagine analizzate completamente: il controllo non ha un oggetto. L'assenza statica non prova un'assenza reale.",
    );
  return decision(
    "no_concern_observed",
    ids,
    "Nessuna configurazione di invio con rilievi osservata staticamente nei moduli contact o support: POST e same-origin non provano sicurezza e l'invio reale non è mai osservato.",
  );
}
