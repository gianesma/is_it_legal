import {
  documentCandidateSchema,
  htmlEvidenceSchema,
  observedEvidenceSchema,
  publicHttpUrlSchema,
} from "@site-compliance/shared";
import type {
  HtmlEvidence,
  ObservedEvidence,
  SiteDocumentCandidate,
  SiteEvidenceCategory,
  SiteEvidenceIndex,
} from "@site-compliance/shared";
export type {
  SiteDocumentCandidate,
  SiteEvidenceCategory,
  SiteEvidenceIndex,
} from "@site-compliance/shared";
import { redactHtmlUrl, stableCompare } from "./policy.js";

const sorted = (values: Iterable<string>) => [...new Set(values)].sort(stableCompare);
function safeUrl(value: string): string | undefined {
  const result = publicHttpUrlSchema.safeParse(value);
  return result.success ? redactHtmlUrl(result.data) : undefined;
}
function isPage(
  item: HtmlEvidence | undefined,
): item is HtmlEvidence & { data: Extract<HtmlEvidence["data"], { recordType: "page" }> } {
  return item?.data.recordType === "page";
}
function tier(candidate: SiteDocumentCandidate): number {
  return candidate.relation === "external" ? 2 : candidate.analysis !== "not_observed" ? 0 : 1;
}

/** Index existing collector observations only. No clock, HTML analysis, network or rule evaluation. */
export function buildSiteEvidenceIndex(input: readonly unknown[]): SiteEvidenceIndex {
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
    throw new Error("Evidence index requires a single scan");
  const counts = new Map<string, number>();
  for (const item of validated) counts.set(item.id, (counts.get(item.id) ?? 0) + 1);
  const all = new Map<string, ObservedEvidence>();
  const html = new Map<string, HtmlEvidence>();
  for (const item of validated) {
    if (counts.get(item.id) !== 1) {
      ignoredEvidenceCount++;
      limitations.add("duplicate_evidence_ids_ignored");
      continue;
    }
    all.set(item.id, item);
    if (item.collector.id !== "html-static") continue;
    const parsed = htmlEvidenceSchema.safeParse(item);
    if (!parsed.success) {
      ignoredEvidenceCount++;
      limitations.add("invalid_html_evidence_ignored");
      continue;
    }
    html.set(item.id, parsed.data);
  }
  const pages = [...html.values()].filter(isPage);
  const categories = documentCandidateSchema.options.map((category): SiteEvidenceCategory => {
    const groups = new Map<string, SiteDocumentCandidate>();
    const links = [...html.values()]
      .filter((item) => item.data.recordType === "link" && item.data.candidate === category)
      .sort((a, b) => stableCompare(a.id, b.id));
    for (const link of links) {
      if (link.data.recordType !== "link") continue;
      const linkedUrl = safeUrl(link.data.url);
      if (!linkedUrl) {
        ignoredEvidenceCount++;
        limitations.add("invalid_candidate_url_ignored");
        continue;
      }
      const reasons = new Set<string>();
      const source = html.get(link.data.pageEvidenceId);
      const sourcePage = isPage(source) ? source : undefined;
      if (!sourcePage) reasons.add("source_page_unavailable");
      const hasQuery = new URL(linkedUrl).search !== "";
      if (hasQuery) reasons.add("redacted_query_identity_ambiguous");
      const matchedPages = hasQuery
        ? []
        : pages.filter((page) =>
            [page.data.requestedUrl, page.data.finalUrl].some(
              (url) => url !== null && !new URL(url).search && safeUrl(url) === linkedUrl,
            ),
          );
      const ids = new Set([link.id]);
      const pageIds: string[] = [];
      let contentCollected = false;
      let analysis: SiteDocumentCandidate["analysis"] = "not_observed";
      const expectedOrigin = sourcePage?.data.origin
        ? new URL(sourcePage.data.origin).origin
        : undefined;
      const relation =
        expectedOrigin && expectedOrigin !== new URL(linkedUrl).origin
          ? "external"
          : link.data.relation;
      if (relation !== link.data.relation) reasons.add("inconsistent_origin_reference");
      const addTransport = (page: NonNullable<typeof sourcePage>) => {
        const transportId = page.data.transportEvidenceId;
        const transport = transportId ? all.get(transportId) : undefined;
        if (transport?.kind === "transport") {
          ids.add(transport.id);
          return true;
        }
        return false;
      };
      if (sourcePage) {
        ids.add(sourcePage.id);
        addTransport(sourcePage);
      }
      for (const page of matchedPages) {
        ids.add(page.id);
        pageIds.push(page.id);
        const transportPresent = addTransport(page);
        if (!transportPresent) reasons.add("transport_evidence_unavailable");
        const data = page.data;
        const sameOrigin =
          data.finalUrl !== null &&
          expectedOrigin !== undefined &&
          new URL(data.finalUrl).origin === expectedOrigin &&
          data.origin !== null &&
          new URL(data.origin).origin === expectedOrigin;
        const collected =
          sourcePage !== undefined &&
          relation === "internal" &&
          transportPresent &&
          sameOrigin &&
          data.bodySha256 !== null &&
          data.bytesRead > 0;
        contentCollected ||= collected;
        if (
          !collected ||
          data.contentType !== "text/html" ||
          data.statusCode === null ||
          data.statusCode < 200 ||
          data.statusCode >= 300
        )
          continue;
        if (
          data.analysisStatus === "complete" &&
          data.reason === null &&
          !data.truncated &&
          data.parseErrors === 0
        )
          analysis = "complete";
        else if (
          analysis !== "complete" &&
          data.analysisStatus === "partial" &&
          ["html_recovered", "collection_truncated", "unsafe_base_ignored"].includes(
            data.reason ?? "",
          )
        )
          analysis = "partial";
      }
      reasons.add(
        analysis === "complete"
          ? "internal_page_analyzed"
          : analysis === "partial"
            ? "internal_page_partially_analyzed"
            : relation === "internal"
              ? "internal_reference_only"
              : "external_reference_only",
      );
      if (contentCollected && analysis === "not_observed")
        reasons.add("collected_content_not_analyzed");
      // Query values were erased by collection: equal display URLs are NOT identity evidence.
      const key = hasQuery ? `${linkedUrl}\n${link.id}` : linkedUrl;
      const existing = groups.get(key);
      const candidate: SiteDocumentCandidate = {
        url: linkedUrl,
        relation,
        contentCollected,
        analysis,
        linkEvidenceIds: [link.id],
        sourcePageEvidenceIds: sourcePage ? [sourcePage.id] : [],
        pageEvidenceIds: pageIds,
        evidenceIds: [...ids],
        reasons: [...reasons],
      };
      if (!existing) groups.set(key, candidate);
      else {
        if (existing.relation !== relation) {
          existing.relation = "external";
          existing.contentCollected = false;
          existing.analysis = "not_observed";
          existing.reasons.push("conflicting_link_relations");
        } else if (!existing.reasons.includes("conflicting_link_relations")) {
          existing.contentCollected ||= contentCollected;
          if (
            analysis === "complete" ||
            (analysis === "partial" && existing.analysis === "not_observed")
          )
            existing.analysis = analysis;
        }
        existing.linkEvidenceIds.push(...candidate.linkEvidenceIds);
        existing.sourcePageEvidenceIds.push(...candidate.sourcePageEvidenceIds);
        existing.pageEvidenceIds.push(...candidate.pageEvidenceIds);
        existing.evidenceIds.push(...candidate.evidenceIds);
        existing.reasons.push(...candidate.reasons);
      }
    }
    const candidates = [...groups.values()]
      .map((candidate) => ({
        ...candidate,
        linkEvidenceIds: sorted(candidate.linkEvidenceIds),
        sourcePageEvidenceIds: sorted(candidate.sourcePageEvidenceIds),
        pageEvidenceIds: sorted(candidate.pageEvidenceIds),
        evidenceIds: sorted(candidate.evidenceIds),
        reasons: sorted([
          ...candidate.reasons,
          "selection_order_analysis_then_internal_then_url_then_evidence_id",
        ]),
      }))
      .sort(
        (a, b) =>
          tier(a) - tier(b) ||
          (a.analysis === "complete" ? 0 : 1) - (b.analysis === "complete" ? 0 : 1) ||
          stableCompare(a.url, b.url) ||
          stableCompare(a.linkEvidenceIds[0] ?? "", b.linkEvidenceIds[0] ?? ""),
      );
    const preferred = candidates[0] ?? null;
    return {
      category,
      status: !preferred
        ? "not_observed"
        : preferred.analysis !== "not_observed"
          ? "observed"
          : "referenced_only",
      preferred,
      alternatives: candidates.slice(1),
    };
  });
  return { categories, limitations: sorted(limitations), ignoredEvidenceCount };
}
