import { describe, expect, it } from "vitest";
import type {
  DocumentCandidate,
  HtmlEvidenceData,
  ObservedEvidence,
} from "@site-compliance/shared";
import { buildSiteEvidenceIndex } from "./evidence-index.js";

const at = "2026-09-18T09:00:00Z";
function record(id: string, data: HtmlEvidenceData): ObservedEvidence {
  return {
    id,
    scanJobId: "scan",
    kind: "other",
    sourceUrl: "https://example.com/",
    observedAt: at,
    observation: "Synthetic offline observation",
    collectionMethod: "automatic",
    collector: { id: "html-static", version: "1.0.0" },
    data,
  };
}
function page(id: string, url = "https://example.com/"): ObservedEvidence {
  return record(id, {
    recordType: "page",
    transportEvidenceId: `transport:${id}`,
    requestedUrl: url,
    finalUrl: url,
    origin: "https://example.com/",
    statusCode: 200,
    contentType: "text/html",
    charset: "utf-8",
    bytesRead: 100,
    bodySha256: "a".repeat(64),
    title: "Synthetic page",
    titleTruncated: false,
    language: "it",
    analysisStatus: "complete",
    reason: null,
    parseErrors: 0,
    linksObserved: 1,
    linksRetained: 1,
    formsObserved: 0,
    formsRetained: 0,
    resourcesObserved: 0,
    resourcesRetained: 0,
    indicatorsObserved: 0,
    indicatorsRetained: 0,
    truncated: false,
    baseIgnored: false,
  });
}
function transport(pageId: string): ObservedEvidence {
  return {
    ...page("unused"),
    id: `transport:${pageId}`,
    kind: "transport",
    collector: { id: "http-transport", version: "1.0.0" },
    data: { partial: false },
  };
}
function link(
  id: string,
  url = "https://example.com/privacy",
  category: DocumentCandidate = "privacy",
  source = "home",
): ObservedEvidence {
  return record(id, {
    recordType: "link",
    pageEvidenceId: source,
    url,
    relation: new URL(url).origin === "https://example.com" ? "internal" : "external",
    text: "Already classified candidate",
    textTruncated: false,
    rel: "",
    candidate: category,
    matchedTerms: category,
    eligible: true,
    exclusion: null,
  });
}
const home = () => [page("home"), transport("home")];
const collected = () => [
  ...home(),
  link("link"),
  page("privacy", "https://example.com/privacy"),
  transport("privacy"),
];
const category = (input: readonly unknown[], name: DocumentCandidate = "privacy") => {
  const result = buildSiteEvidenceIndex(input).categories.find((item) => item.category === name);
  if (!result) throw new Error("Missing category");
  return result;
};

describe("pure multipage evidence selection", () => {
  it("returns every category as not_observed for empty input", () => {
    const result = buildSiteEvidenceIndex([]);
    expect(result.categories.map((item) => item.category)).toEqual([
      "privacy",
      "cookie",
      "legal",
      "terms",
      "contact",
    ]);
    expect(
      result.categories.every(
        (item) =>
          item.status === "not_observed" && item.preferred === null && !item.alternatives.length,
      ),
    ).toBe(true);
  });
  it("selects a collected and analyzed internal candidate with all provenance", () => {
    expect(category(collected())).toMatchObject({
      status: "observed",
      preferred: {
        url: "https://example.com/privacy",
        contentCollected: true,
        analysis: "complete",
        linkEvidenceIds: ["link"],
        sourcePageEvidenceIds: ["home"],
        pageEvidenceIds: ["privacy"],
        evidenceIds: ["home", "link", "privacy", "transport:home", "transport:privacy"],
      },
      alternatives: [],
    });
  });
  it("prefers collected content over an internal link and preserves the alternative", () => {
    const result = category([...collected(), link("alternative", "https://example.com/cookie")]);
    expect(result.preferred?.url).toBe("https://example.com/privacy");
    expect(result.alternatives[0]).toMatchObject({
      url: "https://example.com/cookie",
      contentCollected: false,
    });
  });
  it("prefers an internal reference over an external reference", () => {
    const result = category([
      ...home(),
      link("external", "https://aaa.example/privacy"),
      link("internal"),
    ]);
    expect(result.status).toBe("referenced_only");
    expect(result.preferred?.relation).toBe("internal");
    expect(result.alternatives[0]?.relation).toBe("external");
  });
  it("reports an external-only candidate as referenced_only", () => {
    expect(
      category([...home(), link("external", "https://outside.example/privacy")]),
    ).toMatchObject({
      status: "referenced_only",
      preferred: { contentCollected: false, relation: "external", analysis: "not_observed" },
    });
  });
  it("deduplicates a URL discovered on multiple pages and retains every source", () => {
    const result = category([
      ...collected(),
      page("contacts", "https://example.com/contact"),
      transport("contacts"),
      link("second", "https://EXAMPLE.com:443/privacy#section", "privacy", "contacts"),
    ]);
    expect(result.alternatives).toEqual([]);
    expect(result.preferred?.linkEvidenceIds).toEqual(["link", "second"]);
    expect(result.preferred?.evidenceIds).toEqual([
      "contacts",
      "home",
      "link",
      "privacy",
      "second",
      "transport:contacts",
      "transport:home",
      "transport:privacy",
    ]);
  });
  it("keeps categories independent, including the same URL in different categories", () => {
    const result = buildSiteEvidenceIndex([
      ...home(),
      link("p"),
      link("c", "https://example.com/privacy", "cookie"),
      link("l", "https://example.com/legal", "legal"),
      link("t", "https://example.com/terms", "terms"),
      link("contact", "https://example.com/contact", "contact"),
    ]);
    expect(result.categories.every((item) => item.status === "referenced_only")).toBe(true);
    expect(result.categories[0]?.preferred?.linkEvidenceIds).toEqual(["p"]);
    expect(result.categories[1]?.preferred?.linkEvidenceIds).toEqual(["c"]);
  });
  it("breaks ties by normalized safe URL, preserving slash-distinct alternatives", () => {
    const result = category([
      ...home(),
      link("z", "https://example.com/privacy/"),
      link("b", "https://example.com/terms"),
      link("a"),
    ]);
    expect([result.preferred, ...result.alternatives].map((item) => item?.url)).toEqual([
      "https://example.com/privacy",
      "https://example.com/privacy/",
      "https://example.com/terms",
    ]);
  });
  it("retains query-redacted candidates separately, uses IDs for ties and never assumes collection", () => {
    const result = category([
      ...home(),
      link("b", "https://example.com/privacy?token=secret"),
      link("a", "https://example.com/privacy?redacted"),
      page("query", "https://example.com/privacy?redacted"),
      transport("query"),
    ]);
    expect(result.preferred).toMatchObject({
      url: "https://example.com/privacy?redacted",
      linkEvidenceIds: ["a"],
      contentCollected: false,
    });
    expect(result.alternatives[0]?.linkEvidenceIds).toEqual(["b"]);
    expect(result.preferred?.reasons).toContain("redacted_query_identity_ambiguous");
    expect(JSON.stringify(result)).not.toContain("secret");
  });
  it("is independent of input ordering and does not mutate inputs", () => {
    const input = [...collected(), link("other", "https://other.example/privacy"), link("second")];
    const before = structuredClone(input);
    for (const item of input) {
      Object.freeze(item.data);
      Object.freeze(item);
    }
    Object.freeze(input);
    const expected = buildSiteEvidenceIndex(input);
    expect(buildSiteEvidenceIndex([...input].reverse())).toEqual(expected);
    for (let offset = 1; offset < input.length; offset++)
      expect(buildSiteEvidenceIndex([...input.slice(offset), ...input.slice(0, offset)])).toEqual(
        expected,
      );
    expect(input).toEqual(before);
  });
  it("keeps missing-source links but neither invents references nor promotes content", () => {
    const result = category([
      link("link"),
      page("privacy", "https://example.com/privacy"),
      transport("privacy"),
    ]);
    expect(result).toMatchObject({
      status: "referenced_only",
      preferred: { contentCollected: false, sourcePageEvidenceIds: [] },
    });
    expect(result.preferred?.evidenceIds).not.toContain("home");
    expect(result.preferred?.reasons).toContain("source_page_unavailable");
  });
  it("requires available transport evidence before confirming collection", () => {
    const result = category(collected().filter((item) => item.id !== "transport:privacy"));
    expect(result.status).toBe("referenced_only");
    expect(result.preferred?.reasons).toContain("transport_evidence_unavailable");
  });
  it("retains partial analysis but prefers complete analysis at the same tier", () => {
    const partial = page("partial", "https://example.com/cookie");
    partial.data = {
      ...partial.data,
      analysisStatus: "partial",
      reason: "html_recovered",
      parseErrors: 1,
    };
    const result = category([
      ...collected(),
      partial,
      transport("partial"),
      link("partial-link", "https://example.com/cookie"),
    ]);
    expect(result.preferred?.analysis).toBe("complete");
    expect(result.alternatives[0]).toMatchObject({ contentCollected: true, analysis: "partial" });
  });
  it("distinguishes collected but unparsed content from analyzed content", () => {
    const input = collected();
    const target = input.find((item) => item.id === "privacy");
    if (!target) throw new Error("fixture");
    target.data = {
      ...target.data,
      analysisStatus: "not_analyzable",
      reason: "unsupported_charset",
    };
    expect(category(input)).toMatchObject({
      status: "referenced_only",
      preferred: { contentCollected: true, analysis: "not_observed" },
    });
  });
  it("does not turn parser-limit failure into observed analysis", () => {
    const input = collected();
    const target = input.find((item) => item.id === "privacy");
    if (!target) throw new Error("fixture");
    target.data = {
      ...target.data,
      analysisStatus: "partial",
      reason: "parser_limit",
      truncated: true,
    };
    expect(category(input).status).toBe("referenced_only");
  });
  it("ignores invalid/incomplete URLs and payloads with visible limitations", () => {
    const bad = link("bad");
    bad.data = { ...bad.data, url: "https://user:secret@example.com/" };
    const incomplete = link("incomplete");
    delete incomplete.data.url;
    const result = buildSiteEvidenceIndex([...home(), bad, incomplete, null]);
    expect(result.ignoredEvidenceCount).toBe(3);
    expect(result.categories.every((item) => item.status === "not_observed")).toBe(true);
    expect(result.limitations.length).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toContain("secret");
  });
  it("rejects cross-scan input and ignores ambiguous duplicate IDs", () => {
    expect(() => buildSiteEvidenceIndex([link("a"), { ...link("b"), scanJobId: "other" }])).toThrow(
      "single scan",
    );
    const result = buildSiteEvidenceIndex([
      ...home(),
      link("duplicate"),
      link("duplicate", "https://example.com/terms"),
    ]);
    expect(result.ignoredEvidenceCount).toBe(2);
    expect(result.limitations).toContain("duplicate_evidence_ids_ignored");
  });
  it("does not reclassify raw text or infer candidates from page titles", () => {
    const unclassified = link("unclassified");
    unclassified.data = { ...unclassified.data, candidate: null, text: "Privacy policy" };
    expect(
      category([...collected().filter((item) => item.id !== "link"), unclassified]).status,
    ).toBe("not_observed");
  });
});
