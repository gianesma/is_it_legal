import {
  businessEvidenceIndexSchema,
  businessEvidenceSchema,
  businessIndexCategorySchema,
  BUSINESS_INDEX_PRIORITY,
  htmlEvidenceSchema,
  observedEvidenceSchema,
} from "@site-compliance/shared";
import type {
  BusinessEvidence,
  BusinessEvidenceIndex,
  BusinessIndexCandidate,
  BusinessIndexCategory,
  BusinessIndexCategoryResult,
  BusinessIndexOutcome,
  HtmlEvidence,
  ObservedEvidence,
} from "@site-compliance/shared";
export type {
  BusinessEvidence,
  BusinessEvidenceIndex,
  BusinessIndexCandidate,
  BusinessIndexCategory,
  BusinessIndexCategoryResult,
  BusinessIndexOutcome,
} from "@site-compliance/shared";
import { stableCompare } from "../html/policy.js";

export { evaluateBusinessScanEvidence } from "./evaluate.js";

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
interface Draft extends BusinessIndexCandidate {
  key: string;
  category: BusinessIndexCategory;
}
/** Priority of a collected page over an internal reference over an external one. */
function outcomeOf(record: BusinessEvidence): BusinessIndexOutcome {
  const data = record.data;
  if (data.recordType === "legal_reference")
    return data.relation === "external" ? "external_reference" : "internal_reference";
  if (data.recordType === "registry_reference" && data.linkEvidenceId !== null)
    return data.relation === "external" ? "external_reference" : "internal_reference";
  return "observed_on_page";
}
function categoryOf(record: BusinessEvidence): BusinessIndexCategory {
  switch (record.data.recordType) {
    case "legal_reference":
      return "legal_notice";
    case "organisation_signal":
      return "organisation";
    case "identifier_signal":
      return "identifier";
    case "address_signal":
      return "address";
    case "contact_signal":
      return "contact";
    default:
      return "registry";
  }
}
function draftOf(record: BusinessEvidence): Draft {
  const data = record.data;
  if (data.recordType === "business_page")
    throw new Error("Business page records are headers only");
  const outcome = outcomeOf(record);
  const exclusion = data.exclusion;
  // Closed-vocabulary names only: a matched term, an address component or a classification
  // label. Page text never enters a candidate, and no value of any kind is reconstructed here.
  const matchedTerms =
    data.recordType === "legal_reference" ||
    data.recordType === "organisation_signal" ||
    data.recordType === "registry_reference"
      ? list(data.matchedTerms)
      : data.recordType === "address_signal"
        ? list(data.components)
        : data.recordType === "identifier_signal"
          ? [data.identifierType, ...(data.countryPrefix === null ? [] : [data.countryPrefix])]
          : [data.kind, data.format];
  const sources = list(data.sources);
  const reasons = new Set<string>([
    outcome === "observed_on_page"
      ? "observed_on_collected_page"
      : outcome === "internal_reference"
        ? "internal_reference_only"
        : "external_reference_only",
  ]);
  if (exclusion !== null) reasons.add(`excluded_${exclusion}`);
  if (data.recordType === "identifier_signal") {
    reasons.add(data.formatValid ? "format_valid_shape_only" : "format_shape_not_recognized");
    if (data.countryPrefix !== null) reasons.add("geographic_prefix_observed");
  }
  const linkEvidenceIds =
    data.recordType === "legal_reference"
      ? [data.linkEvidenceId]
      : data.recordType === "registry_reference" && data.linkEvidenceId !== null
        ? [data.linkEvidenceId]
        : [];
  return {
    key: `${outcome}\n${exclusion ?? ""}\n${sorted(matchedTerms).join(",")}\n${sorted(sources).join(",")}`,
    category: categoryOf(record),
    outcome,
    excluded: exclusion !== null,
    evidenceIds: [record.id],
    pageEvidenceIds: [data.pageEvidenceId],
    linkEvidenceIds,
    matchedTerms: sorted(matchedTerms),
    sources: sorted(sources),
    reasons: sorted(reasons),
  };
}
/**
 * Pure, deterministic index of the additive business stream. Priority: signal observed on a
 * collected page, then internal reference, then external reference; every alternative and its
 * sources are kept. An incomplete collection never implies absence: `not_observed` means only
 * "not found in the collected pages". No clock, HTML analysis, network, registry lookup or
 * online validation takes place, and no published catalog reads this index.
 */
export function buildBusinessEvidenceIndex(input: readonly unknown[]): BusinessEvidenceIndex {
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
    throw new Error("Business evidence index requires a single scan");
  const counts = new Map<string, number>();
  for (const item of validated) counts.set(item.id, (counts.get(item.id) ?? 0) + 1);
  const html = new Map<string, HtmlEvidence>();
  const records: BusinessEvidence[] = [];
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
    if (item.collector.id !== "html-business") continue;
    const parsed = businessEvidenceSchema.safeParse(item);
    if (parsed.success) records.push(parsed.data);
    else {
      ignoredEvidenceCount++;
      limitations.add("invalid_business_evidence_ignored");
    }
  }
  const pages = collectedPages(html.values());
  const collection = [...html.values()].filter((item) => item.data.recordType === "scan");
  const summaries = records.filter((record) => record.data.recordType === "business_page");
  const coverageIncomplete =
    pages.length === 0 ||
    summaries.some(
      (record) => record.data.recordType === "business_page" && record.data.truncated,
    ) ||
    pages.some((page) => page.data.analysisStatus !== "complete") ||
    collection.some((item) => item.data.recordType === "scan" && item.data.status === "partial");
  for (const record of records)
    if (record.data.recordType !== "business_page" && record.data.exclusion !== null)
      limitations.add(`excluded_${record.data.exclusion}`);
  const drafts = new Map<string, Draft>();
  for (const record of records) {
    if (record.data.recordType === "business_page") continue;
    const draft = draftOf(record);
    const existing = drafts.get(draft.key);
    if (!existing) {
      drafts.set(draft.key, draft);
      continue;
    }
    existing.evidenceIds.push(...draft.evidenceIds);
    existing.pageEvidenceIds.push(...draft.pageEvidenceIds);
    existing.linkEvidenceIds.push(...draft.linkEvidenceIds);
    existing.matchedTerms.push(...draft.matchedTerms);
    existing.sources.push(...draft.sources);
    existing.reasons.push(...draft.reasons);
  }
  const categories = businessIndexCategorySchema.options.map(
    (category): BusinessIndexCategoryResult => {
      const candidates = [...drafts.values()]
        .filter((draft) => draft.category === category)
        .map((draft) => ({
          outcome: draft.outcome,
          excluded: draft.excluded,
          evidenceIds: sorted(draft.evidenceIds),
          pageEvidenceIds: sorted(draft.pageEvidenceIds),
          linkEvidenceIds: sorted(draft.linkEvidenceIds),
          matchedTerms: sorted(draft.matchedTerms),
          sources: sorted(draft.sources),
          reasons: sorted([
            ...draft.reasons,
            "selection_order_observed_page_then_internal_then_external",
          ]),
        }))
        .sort(
          (a, b) =>
            BUSINESS_INDEX_PRIORITY.indexOf(a.outcome) -
              BUSINESS_INDEX_PRIORITY.indexOf(b.outcome) ||
            Number(a.excluded) - Number(b.excluded) ||
            stableCompare(a.evidenceIds[0] ?? "", b.evidenceIds[0] ?? ""),
        );
      // The preferred candidate is the best observation of its category; when every observation
      // carries an exclusion it is still reported, flagged, and the category stays not_observed.
      const preferred =
        candidates.find((candidate) => !candidate.excluded) ?? candidates[0] ?? null;
      if (candidates.length && candidates.every((candidate) => candidate.excluded))
        limitations.add("excluded_signals_are_presence_only");
      if (!candidates.length) limitations.add("not_observed_in_collected_pages");
      if (coverageIncomplete) limitations.add("page_or_signal_collection_incomplete");
      return {
        category,
        status:
          preferred === null || preferred.excluded
            ? "not_observed"
            : preferred.outcome === "observed_on_page"
              ? "observed"
              : "referenced_only",
        preferred,
        alternatives: candidates.filter((candidate) => candidate !== preferred),
      };
    },
  );
  limitations.add("absence_not_implied_by_incomplete_collection");
  limitations.add("presence_only_observation_no_registry_lookup_or_online_validation");
  return businessEvidenceIndexSchema.parse({
    categories,
    coverageIncomplete,
    limitations: sorted(limitations),
    ignoredEvidenceCount,
  });
}
