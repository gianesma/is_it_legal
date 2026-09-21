import {
  CONTACT_FORM_INDEX_PRIORITY,
  contactFormEvidenceIndexSchema,
  contactFormEvidenceSchema,
  contactFormIndexCategorySchema,
  htmlEvidenceSchema,
  observedEvidenceSchema,
} from "@site-compliance/shared";
import type {
  ContactEvidenceIndex,
  ContactFormClassification,
  ContactFormEvidence,
  ContactFormIndexCandidate,
  ContactFormIndexCategory,
  ContactFormIndexCategoryResult,
  ContactFormIndexOutcome,
  ContactFormPageIndex,
  HtmlEvidence,
  ObservedEvidence,
} from "@site-compliance/shared";
export type {
  ContactEvidenceIndex,
  ContactFormEvidence,
  ContactFormIndexCandidate,
  ContactFormIndexCategory,
  ContactFormIndexCategoryResult,
  ContactFormIndexOutcome,
  ContactFormPageIndex,
} from "@site-compliance/shared";
import { stableCompare } from "../html/policy.js";

export { evaluateContactFormScanEvidence } from "./evaluate.js";

const sorted = (values: Iterable<string>) => [...new Set(values)].sort(stableCompare);
const list = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
const collectedPages = (values: Iterable<HtmlEvidence>) =>
  [...values].filter(
    (
      item,
    ): item is HtmlEvidence & {
      data: Extract<HtmlEvidence["data"], { recordType: "page" }>;
    } => item.data.recordType === "page",
  );
/** The negative classes are reported, never hidden: an apparent false positive is itself an observation. */
const classificationCategory: Record<ContactFormClassification, ContactFormIndexCategory> = {
  contact: "contact",
  support: "support",
  excluded: "excluded",
};
/** Reasons derived from the field and checkbox records that belong to one observed form. */
interface FormDetail {
  reasons: Set<string>;
  evidenceIds: Set<string>;
}
interface Draft extends ContactFormIndexCandidate {
  key: string;
  category: ContactFormIndexCategory;
}
/**
 * One form yields its classification candidate and, when generic anti-automation hints were seen,
 * an independent one: the two answer different questions and are never merged into a single claim.
 * Field and checkbox observations are folded into their form's candidate as closed-vocabulary
 * reasons and evidence references, so no observation of this stream is dropped by the index.
 */
function draftOf(record: ContactFormEvidence, details: Map<string, FormDetail>): Draft[] {
  const data = record.data;
  if (data.recordType === "contact_policy_reference") {
    const outcome: ContactFormIndexOutcome =
      data.location === "form" ? "observed_in_form" : "observed_on_collected_page";
    const matchedTerms = list(data.matchedTerms);
    const sources = list(data.sources);
    const reasons = new Set<string>([outcome, "reference_target_not_followed"]);
    if (data.location === "page") reasons.add("observed_on_page_not_inside_form");
    return [
      {
        key: `${outcome}\n${data.kind}\n${sorted(matchedTerms).join(",")}\n${sorted(sources).join(",")}`,
        category: data.kind === "privacy_policy" ? "privacy_reference" : "terms_reference",
        outcome,
        excluded: false,
        evidenceIds: [record.id],
        pageEvidenceIds: [data.pageEvidenceId],
        formEvidenceIds: [],
        linkEvidenceIds: [data.linkEvidenceId],
        matchedTerms: sorted(matchedTerms),
        sources: sorted(sources),
        reasons: sorted(reasons),
      },
    ];
  }
  if (data.recordType !== "contact_form") return [];
  const detail = details.get(data.formEvidenceId);
  const outcome: ContactFormIndexOutcome = "observed_on_collected_page";
  const reasons = new Set<string>([
    "static_markup_observation_only",
    `classified_${data.classification}`,
    `method_${data.method}_declared`,
    `action_${data.actionRelation}`,
  ]);
  // The apparent reason of an exclusion is kept, flagged, and is never a verdict about the form.
  if (data.exclusion !== null) reasons.add(`excluded_apparently_${data.exclusion}`);
  if (data.truncated) reasons.add("form_records_truncated");
  for (const reason of detail?.reasons ?? []) reasons.add(reason);
  const matchedTerms = list(data.matchedTerms);
  const sources = list(data.sources);
  const drafts: Draft[] = [
    {
      key: `${outcome}\n${data.classification}\n${sorted(matchedTerms).join(",")}\n${sorted(sources).join(",")}`,
      category: classificationCategory[data.classification],
      outcome,
      excluded: data.classification === "excluded",
      evidenceIds: [record.id, ...(detail?.evidenceIds ?? [])],
      pageEvidenceIds: [data.pageEvidenceId],
      formEvidenceIds: [data.formEvidenceId],
      linkEvidenceIds: [],
      matchedTerms: sorted(matchedTerms),
      sources: sorted(sources),
      reasons: sorted(reasons),
    },
  ];
  if (data.antiAutomation)
    drafts.push({
      key: `anti\n${sorted(list(data.antiAutomation)).join(",")}`,
      category: "anti_automation",
      outcome,
      excluded: false,
      evidenceIds: [record.id],
      pageEvidenceIds: [data.pageEvidenceId],
      formEvidenceIds: [data.formEvidenceId],
      linkEvidenceIds: [],
      matchedTerms: sorted(list(data.antiAutomation)),
      sources: sorted(sources),
      reasons: sorted([
        "generic_category_only_no_vendor_key_or_url",
        "static_markup_observation_only",
      ]),
    });
  return drafts;
}

/**
 * Pure, deterministic index of the additive contact-form stream. Priority of a reference observed
 * inside a form over one observed elsewhere on the collected page; every alternative keeps its own
 * sources and reasons. `not_observed` never means absence: it means "not found in the collected
 * pages", and an incomplete collection is declared rather than read as a result. No clock, network,
 * form submission, JavaScript execution or vendor lookup takes place, and no published catalog reads
 * this index.
 */
export function buildContactFormEvidenceIndex(input: readonly unknown[]): ContactEvidenceIndex {
  const limitations = new Set<string>();
  let ignoredEvidenceCount = 0;
  const validated: ObservedEvidence[] = [];
  for (const item of input) {
    const parsed = observedEvidenceSchema.safeParse(item);
    if (parsed.success) validated.push(parsed.data);
    else {
      ignoredEvidenceCount++;
      limitations.add("invalid_evidence_ignored");
    }
  }
  if (new Set(validated.map((item) => item.scanJobId)).size > 1)
    throw new Error("Contact form evidence index requires a single scan");
  const counts = new Map<string, number>();
  for (const item of validated) counts.set(item.id, (counts.get(item.id) ?? 0) + 1);
  const html = new Map<string, HtmlEvidence>();
  const records: ContactFormEvidence[] = [];
  for (const item of validated) {
    if (counts.get(item.id) !== 1) {
      ignoredEvidenceCount++;
      limitations.add("duplicate_evidence_ids_ignored");
      continue;
    }
    if (item.collector.id === "html-static") {
      const parsed = htmlEvidenceSchema.safeParse(item);
      if (parsed.success) html.set(item.id, parsed.data);
      else {
        ignoredEvidenceCount++;
        limitations.add("invalid_html_evidence_ignored");
      }
      continue;
    }
    if (item.collector.id !== "html-contact-form") continue;
    const parsed = contactFormEvidenceSchema.safeParse(item);
    if (parsed.success) records.push(parsed.data);
    else {
      ignoredEvidenceCount++;
      limitations.add("invalid_contact_form_evidence_ignored");
    }
  }
  // Closed-vocabulary reasons only: a field category, an association name or an apparent purpose.
  // No field name, label text, value, message body or action is ever reconstructed here.
  const details = new Map<string, FormDetail>();
  const addDetail = (formEvidenceId: string, reason: string, evidenceId: string) => {
    const detail = details.get(formEvidenceId) ?? {
      reasons: new Set<string>(),
      evidenceIds: new Set<string>(),
    };
    detail.reasons.add(reason);
    detail.evidenceIds.add(evidenceId);
    details.set(formEvidenceId, detail);
  };
  for (const record of records) {
    const data = record.data;
    if (data.recordType === "contact_field") {
      addDetail(data.formEvidenceId, `field_${data.category}_observed`, record.id);
      addDetail(
        data.formEvidenceId,
        `label_association_${data.labelAssociation}_observed`,
        record.id,
      );
      if (data.ariaAssociation !== "none")
        addDetail(data.formEvidenceId, "aria_name_association_observed", record.id);
      if (data.required) addDetail(data.formEvidenceId, "required_field_observed", record.id);
      if (data.hasAutocomplete)
        addDetail(data.formEvidenceId, "autocomplete_hint_observed", record.id);
    }
    if (data.recordType === "contact_checkbox") {
      addDetail(data.formEvidenceId, `${data.element}_${data.purpose}_observed`, record.id);
      if (data.checkedStatically)
        addDetail(data.formEvidenceId, "static_checked_attribute_observed", record.id);
      if (data.combinedPurposes)
        addDetail(data.formEvidenceId, "combined_purposes_in_single_control_observed", record.id);
      if (data.required)
        addDetail(data.formEvidenceId, `${data.element}_required_observed`, record.id);
    }
  }
  const pages = collectedPages(html.values());
  const collection = [...html.values()].filter((item) => item.data.recordType === "scan");
  const summaries = records.filter((record) => record.data.recordType === "contact_form_page");
  const pageIndex = new Map<string, ContactFormPageIndex>();
  for (const page of pages)
    pageIndex.set(page.id, {
      pageEvidenceId: page.id,
      formsObserved: 0,
      formsRetained: 0,
      fieldsObserved: 0,
      fieldsRetained: 0,
      checkboxesObserved: 0,
      checkboxesRetained: 0,
      policyReferencesObserved: 0,
      policyReferencesRetained: 0,
      truncated: false,
      // A collected page without a summary of this stream is never read as a complete collection.
      coverage: "unknown",
    });
  for (const summary of summaries) {
    if (summary.data.recordType !== "contact_form_page") continue;
    const data = summary.data;
    // A summary of a page that was not collected cannot describe this collection: it is reported
    // as ignored, never silently turned into a page of this index.
    if (!pageIndex.has(data.pageEvidenceId)) {
      ignoredEvidenceCount++;
      limitations.add("page_summary_without_collected_page_ignored");
      continue;
    }
    pageIndex.set(data.pageEvidenceId, {
      pageEvidenceId: data.pageEvidenceId,
      formsObserved: data.formsObserved,
      formsRetained: data.formsRetained,
      fieldsObserved: data.fieldsObserved,
      fieldsRetained: data.fieldsRetained,
      checkboxesObserved: data.checkboxesObserved,
      checkboxesRetained: data.checkboxesRetained,
      policyReferencesObserved: data.policyReferencesObserved,
      policyReferencesRetained: data.policyReferencesRetained,
      truncated: data.truncated,
      coverage: data.coverage,
    });
  }
  const pageSummaries = [...pageIndex.values()].sort((a, b) =>
    stableCompare(a.pageEvidenceId, b.pageEvidenceId),
  );
  const coverageIncomplete =
    pages.length === 0 ||
    pageSummaries.some((page) => page.coverage !== "complete") ||
    pages.some((page) => page.data.analysisStatus !== "complete") ||
    collection.some((item) => item.data.recordType === "scan" && item.data.status === "partial");
  if (coverageIncomplete) limitations.add("page_or_signal_collection_incomplete");
  const drafts = new Map<string, Draft>();
  for (const record of records)
    for (const draft of draftOf(record, details)) {
      const existing = drafts.get(draft.key);
      if (!existing) {
        drafts.set(draft.key, draft);
        continue;
      }
      existing.evidenceIds.push(...draft.evidenceIds);
      existing.pageEvidenceIds.push(...draft.pageEvidenceIds);
      existing.formEvidenceIds.push(...draft.formEvidenceIds);
      existing.linkEvidenceIds.push(...draft.linkEvidenceIds);
      existing.matchedTerms.push(...draft.matchedTerms);
      existing.sources.push(...draft.sources);
      existing.reasons.push(...draft.reasons);
    }
  const categories = contactFormIndexCategorySchema.options.map(
    (category): ContactFormIndexCategoryResult => {
      const candidates = [...drafts.values()]
        .filter((draft) => draft.category === category)
        .map((draft): ContactFormIndexCandidate => {
          const reasons = new Set(draft.reasons);
          if (draft.excluded) reasons.add("apparent_false_positive_or_ambiguous_observation");
          return {
            outcome: draft.outcome,
            excluded: draft.excluded,
            evidenceIds: sorted(draft.evidenceIds),
            pageEvidenceIds: sorted(draft.pageEvidenceIds),
            formEvidenceIds: sorted(draft.formEvidenceIds),
            linkEvidenceIds: sorted(draft.linkEvidenceIds),
            matchedTerms: sorted(draft.matchedTerms),
            sources: sorted(draft.sources),
            reasons: sorted(reasons),
          };
        })
        .sort(
          (a, b) =>
            CONTACT_FORM_INDEX_PRIORITY.indexOf(a.outcome) -
              CONTACT_FORM_INDEX_PRIORITY.indexOf(b.outcome) ||
            Number(a.excluded) - Number(b.excluded) ||
            stableCompare(a.evidenceIds[0] ?? "", b.evidenceIds[0] ?? ""),
        );
      // The preferred candidate is the best-ranked observation of its category; for the excluded
      // category it is an apparent false positive, reported as such and never as a contact form.
      const preferred =
        candidates.find((candidate) => !candidate.excluded) ?? candidates[0] ?? null;
      if (!candidates.length) limitations.add("not_observed_in_collected_pages");
      if (preferred?.excluded) limitations.add("excluded_observations_are_apparent_reasons_only");
      if (category === "anti_automation" && candidates.length)
        limitations.add("anti_automation_categories_are_generic_only");
      return {
        category,
        // `observed` reports that the category was found in the collected pages; it never asserts
        // that anything was absent elsewhere, and `excluded` still marks the apparent positives.
        status: candidates.length ? "observed" : "not_observed",
        preferred,
        alternatives: candidates.filter((candidate) => candidate !== preferred),
      };
    },
  );
  limitations.add("absence_not_implied_by_incomplete_collection");
  limitations.add("static_markup_only_no_form_submission_and_no_javascript");
  limitations.add("observed_checkbox_label_or_link_is_not_valid_consent");
  limitations.add("classification_is_an_apparent_purpose_not_a_verdict");
  return contactFormEvidenceIndexSchema.parse({
    categories,
    pages: pageSummaries,
    coverageIncomplete,
    limitations: sorted(limitations),
    ignoredEvidenceCount,
  });
}
