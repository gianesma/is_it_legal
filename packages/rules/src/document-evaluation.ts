import type { HtmlEvidence, ObservedEvidence, SiteEvidenceIndex } from "@site-compliance/shared";
import type { AutomaticDecision } from "./index.js";

type Page = HtmlEvidence & { data: Extract<HtmlEvidence["data"], { recordType: "page" }> };
const isPage = (item: HtmlEvidence): item is Page => item.data.recordType === "page";
const unique = (ids: readonly string[]) => [...new Set(ids)].sort();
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
const limits = new Set([
  "response_too_large",
  "scan_limit_exceeded",
  "page_limit",
  "queue_limit",
  "cancelled",
]);
function completePage(
  page: Page,
  evidence: readonly ObservedEvidence[],
  html: readonly HtmlEvidence[],
) {
  const data = page.data;
  const transport = evidence.find((item) => item.id === data.transportEvidenceId);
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
    transport?.kind === "transport" &&
    transport.collector.id === "http-transport" &&
    transport.collector.version === "1.0.0" &&
    transport.collectionMethod === "automatic" &&
    transport.data.partial === false &&
    transport.data.errorCode === null &&
    data.linksObserved === data.linksRetained &&
    data.formsObserved === data.formsRetained &&
    html.filter((item) => item.data.recordType === "link" && item.data.pageEvidenceId === page.id)
      .length === data.linksRetained &&
    html.filter((item) => item.data.recordType === "form" && item.data.pageEvidenceId === page.id)
      .length === data.formsRetained
  );
}
function coverage(evidence: readonly ObservedEvidence[], html: readonly HtmlEvidence[]) {
  const pages = html.filter(isPage);
  const summaries = html.filter((item) => item.data.recordType === "scan");
  const summary = summaries[0]?.data;
  const complete =
    summaries.length === 1 &&
    summary?.recordType === "scan" &&
    summary.status === "complete" &&
    summary.reason === null &&
    !summary.queueTruncated &&
    summary.pendingUrls === 0 &&
    summary.pagesObserved === pages.length &&
    summary.pagesAttempted === pages.length &&
    pages.length > 0 &&
    pages.every((page) => completePage(page, evidence, html));
  const technical = pages.some(
    (page) => page.data.analysisStatus === "error" && !limits.has(page.data.reason ?? ""),
  );
  const ids = unique([
    ...pages.map((page) => page.id),
    ...summaries.map((item) => item.id),
    ...pages.flatMap((page) =>
      page.data.transportEvidenceId ? [page.data.transportEvidenceId] : [],
    ),
  ]);
  return { pages, complete, technical, ids };
}

export function evaluatePrivacyDiscovery(
  evidence: readonly ObservedEvidence[],
  html: readonly HtmlEvidence[],
  index: SiteEvidenceIndex,
): AutomaticDecision {
  const privacy = index.categories.find((category) => category.category === "privacy");
  const candidate = privacy?.preferred;
  const scope = coverage(evidence, html);
  const refs = unique([
    ...(candidate?.evidenceIds ?? []),
    ...(privacy?.alternatives.flatMap((item) => item.evidenceIds) ?? []),
    ...scope.ids,
  ]);
  if (candidate) {
    if (
      candidate.relation === "internal" &&
      candidate.contentCollected &&
      candidate.analysis === "complete" &&
      candidate.pageEvidenceIds.some((id) =>
        scope.pages.some((page) => page.id === id && completePage(page, evidence, html)),
      )
    )
      return decision(
        "no_concern_observed",
        refs,
        "È stata rilevata una pagina interna analizzata candidata a informativa privacy. Contenuto, correttezza e completezza giuridica non sono stati verificati. La selezione segue l'indice; le alternative restano nelle evidenze referenziate.",
      );
    if (candidate.relation === "external")
      return decision(
        "manual_review_required",
        refs,
        "È stato rilevato un collegamento esterno candidato privacy; il contenuto non è stato raccolto. È necessaria una revisione manuale, senza giudizio di validità.",
      );
    if (
      candidate.pageEvidenceIds.some((id) =>
        scope.pages.some(
          (page) =>
            page.id === id &&
            page.data.analysisStatus === "error" &&
            !limits.has(page.data.reason ?? ""),
        ),
      )
    )
      return decision(
        "technical_error",
        refs,
        "Un errore tecnico ha impedito la raccolta della pagina candidata privacy; non è un esito documentale negativo.",
      );
    if (candidate.analysis === "partial" || candidate.contentCollected)
      return decision(
        "inconclusive",
        refs,
        "Il candidato privacy dispone di contenuto parziale o non analizzabile; le evidenze non sono sufficienti per completare la valutazione.",
      );
    return decision(
      "manual_review_required",
      refs,
      "È stato rilevato un collegamento interno candidato privacy, ma il documento non è stato analizzato o verificato. È necessaria una revisione manuale.",
    );
  }
  if (scope.technical)
    return decision(
      "technical_error",
      refs,
      "Errori tecnici hanno impedito la raccolta documentale; non è possibile concludere che manchi un'informativa candidata.",
    );
  if (!scope.complete)
    return decision(
      "inconclusive",
      refs,
      "Le evidenze disponibili sono mancanti, parziali o troncate: nessun candidato osservato non dimostra l'assenza di un documento.",
    );
  return decision(
    "potential_concern",
    refs,
    "Nessuna informativa privacy candidata è stata rilevata nelle sole pagine analizzate della raccolta limitata completata. Possibile problema di reperibilità da verificare manualmente; non è una valutazione del contenuto o dell'intero sito.",
  );
}

export function evaluateFormPrivacy(
  evidence: readonly ObservedEvidence[],
  html: readonly HtmlEvidence[],
  index: SiteEvidenceIndex,
): AutomaticDecision {
  const scope = coverage(evidence, html);
  const privacy = index.categories.find((category) => category.category === "privacy");
  const candidates = [
    ...(privacy?.preferred ? [privacy.preferred] : []),
    ...(privacy?.alternatives ?? []),
  ];
  const indexedLinks = new Set(candidates.flatMap((item) => item.linkEvidenceIds));
  const results: AutomaticDecision[] = [];
  for (const form of html) {
    if (form.data.recordType !== "form") continue;
    const data = form.data;
    const page = scope.pages.find((page) => page.id === data.pageEvidenceId);
    const fields = html.filter(
      (item) => item.data.recordType === "field" && item.data.formEvidenceId === form.id,
    );
    const refs = [
      form.id,
      ...fields.map((field) => field.id),
      ...(page
        ? [page.id, ...(page.data.transportEvidenceId ? [page.data.transportEvidenceId] : [])]
        : []),
    ];
    if (page?.data.analysisStatus === "error" && !limits.has(page.data.reason ?? "")) {
      results.push(decision("technical_error", refs, "Errore tecnico nella pagina del modulo."));
      continue;
    }
    if (
      !page ||
      !completePage(page, evidence, html) ||
      data.truncated ||
      data.snippetTruncated ||
      fields.length !== data.fieldsRetained ||
      data.fieldsObserved !== data.fieldsRetained + data.hiddenFields ||
      fields.some((field) => field.data.recordType === "field" && field.data.labelTruncated)
    ) {
      results.push(
        decision(
          "inconclusive",
          refs,
          "Pagina, modulo, campi o testo incompleti: evidenze insufficienti.",
        ),
      );
      continue;
    }
    const types = fields.flatMap((field) =>
      field.data.recordType === "field" ? [field.data.fieldType] : [],
    );
    if (data.hasPassword || types.includes("password") || types.includes("search")) {
      results.push(
        decision(
          "not_applicable",
          refs,
          "Modulo di accesso o ricerca escluso dall'euristica di contatto.",
        ),
      );
      continue;
    }
    const identity = fields.some(
      (field) =>
        field.data.recordType === "field" &&
        (["email", "tel"].includes(field.data.fieldType) ||
          (field.data.fieldType === "text" &&
            [
              "name",
              "first_name",
              "first-name",
              "last_name",
              "last-name",
              "email",
              "phone",
            ].includes(field.data.name ?? ""))),
    );
    const message = fields.some(
      (field) =>
        field.data.recordType === "field" &&
        (field.data.fieldType === "textarea" ||
          (field.data.fieldType === "text" && field.data.name === "message")),
    );
    if (!identity || !message || data.hasFile || !["get", "post"].includes(data.method)) {
      const technicalOnly = types.every((type) =>
        ["checkbox", "radio", "submit", "button", "reset", "number", "range"].includes(type),
      );
      results.push(
        decision(
          technicalOnly ? "not_applicable" : "manual_review_required",
          refs,
          technicalOnly
            ? "Sono osservati soltanto campi tecnici, senza sufficienti segnali di contatto."
            : "Modulo ambiguo: non è possibile identificarlo prudentemente come modulo di contatto.",
        ),
      );
      continue;
    }
    const links = html.filter(
      (item) =>
        indexedLinks.has(item.id) &&
        item.data.recordType === "link" &&
        item.data.pageEvidenceId === page.id,
    );
    if (links.some((link) => link.data.recordType === "link" && link.data.textTruncated)) {
      results.push(
        decision(
          "inconclusive",
          [...refs, ...links.map((link) => link.id)],
          "Testo del riferimento privacy troncato; revisione necessaria.",
        ),
      );
      continue;
    }
    if (links.length) {
      const internal = links.some((link) =>
        candidates.some(
          (candidate) =>
            candidate.relation === "internal" && candidate.linkEvidenceIds.includes(link.id),
        ),
      );
      results.push(
        decision(
          internal ? "no_concern_observed" : "manual_review_required",
          [...refs, ...links.map((link) => link.id)],
          "Possibile modulo di contatto con riferimento candidato privacy sulla stessa pagina. È una prova limitata: associazione funzionale al modulo, accessibilità reale e contenuto non sono verificati; riferimenti esterni richiedono revisione.",
        ),
      );
    } else
      results.push(
        decision(
          "potential_concern",
          refs,
          "Possibile modulo di contatto senza riferimento candidato privacy osservato nella pagina analizzata completamente; possibile problema da verificare manualmente, non assenza certa dell'informazione.",
        ),
      );
  }
  if (!results.length)
    return decision(
      scope.technical ? "technical_error" : scope.complete ? "not_applicable" : "inconclusive",
      scope.ids,
      scope.complete
        ? "Nessun modulo sufficientemente identificato nelle pagine analizzate."
        : "Raccolta mancante o incompleta: non si può determinare la presenza di moduli pertinenti.",
    );
  const priority: AutomaticDecision["outcome"][] = [
    "technical_error",
    "inconclusive",
    "manual_review_required",
    "potential_concern",
    "no_concern_observed",
    "not_applicable",
  ];
  const outcome =
    priority.find((outcome) => results.some((result) => result.outcome === outcome)) ??
    "inconclusive";
  const counts = priority
    .map(
      (outcome) => `${outcome}: ${results.filter((result) => result.outcome === outcome).length}`,
    )
    .join("; ");
  const reasons = [...new Set(results.map((result) => result.rationale))].sort().join(" ");
  return decision(
    outcome,
    [...scope.ids, ...results.flatMap((result) => result.evidenceIds)],
    `${counts}. ${reasons} Valutazione limitata ai moduli osservati. Una checkbox non prova consenso valido; informazione e base giuridica restano distinte.`,
  );
}
