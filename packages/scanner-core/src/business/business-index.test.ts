import { describe, expect, it } from "vitest";
import type { BusinessEvidenceIndex, ObservedEvidence } from "@site-compliance/shared";
import { buildBusinessEvidenceIndex } from "./index.js";
import { parseHtmlDocument } from "../html/parser.js";
import { sha256 } from "../html/policy.js";
import { SecureHttpUrl } from "../transport/contracts.js";
import { BUSINESS_CORPUS_ORIGIN, businessCorpus } from "../html/fixtures/business-corpus.js";

const TIME = "2026-09-21T09:00:00Z";
function parse(pageId: string, page: { path?: string; title?: string; body: string }) {
  const url = `${BUSINESS_CORPUS_ORIGIN}${page.path ?? "/"}`;
  const bytes = Buffer.from(
    `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${
      page.title ?? "Pagina dimostrativa"
    }</title></head><body>${page.body}</body></html>`,
  );
  return parseHtmlDocument(
    {
      finalUrl: SecureHttpUrl.parse(url),
      statusCode: 200,
      contentType: "text/html",
      charset: "utf-8",
      bytesRead: bytes.length,
      bodySha256: sha256(bytes),
      body: bytes,
    },
    {
      scanJobId: "scan",
      pageId,
      // The pure parser is exercised alone: the transport record is added by the collector.
      transportEvidenceId: null,
      requestedUrl: url,
      observedAt: TIME,
      scanOrigin: BUSINESS_CORPUS_ORIGIN,
    },
  );
}
const combined = (...results: ReturnType<typeof parse>[]) =>
  results.flatMap((result) => [...result.evidence, ...result.consent, ...result.business]);
const scenario = (id: string) => {
  const found = businessCorpus.find((item) => item.id === id);
  if (!found) throw new Error(`missing corpus scenario ${id}`);
  return found;
};
/** The notice carries the signals and no link of its own; the home page only links to it. */
const notice = () =>
  parse("notice", {
    path: "/legal-notice",
    title: "Legal notice",
    body: `<footer>
      <p>Acme Industriale S.r.l. — Sede legale: Via Roma 12, 20121 Milano (MI), Italia</p>
      <p>P. IVA IT00743110157</p>
      <p>Email: info@acme.example — Tel. +39 02 1234567</p>
    </footer>`,
  });
const home = () =>
  parse("home", {
    body: `<footer>
      <a href="/legal-notice">Note legali</a>
      <a href="https://legal.example/impressum">Impressum</a>
    </footer>`,
  });
const category = (index: BusinessEvidenceIndex, name: string) => {
  const entry = index.categories.find((item) => item.category === name);
  if (!entry) throw new Error(`missing category ${name}`);
  return entry;
};

describe("pure business evidence index", () => {
  it("prefers a page observation over an internal reference over an external one", () => {
    const index = buildBusinessEvidenceIndex(combined(home(), notice()));
    const legal = category(index, "legal_notice");
    expect(legal.preferred?.outcome).toBe("internal_reference");
    expect(legal.preferred?.sources).toEqual(["href_path", "text"]);
    expect(legal.status).toBe("referenced_only");
    // The external reference is kept as an alternative, with its own sources and reasons.
    expect(legal.alternatives.map((candidate) => candidate.outcome)).toEqual([
      "external_reference",
    ]);
    expect(legal.alternatives[0]?.sources).toEqual(["href_path", "text"]);
    expect(legal.alternatives[0]?.reasons).toContain("external_reference_only");
    // Signals spread over several pages are grouped per category, never per page.
    expect(category(index, "organisation").preferred?.outcome).toBe("observed_on_page");
    expect(category(index, "identifier").status).toBe("observed");
    expect(category(index, "identifier").preferred?.evidenceIds).toHaveLength(1);
    expect(category(index, "identifier").preferred?.pageEvidenceIds).toEqual(["notice"]);
    expect(category(index, "address").status).toBe("observed");
    expect(category(index, "contact").status).toBe("observed");
    // Nothing was collected for the registry, which is still no absence claim.
    expect(category(index, "registry").status).toBe("not_observed");
    expect(category(index, "registry").preferred).toBeNull();
    expect(index.coverageIncomplete).toBe(false);
    expect(index.limitations).toEqual([
      "absence_not_implied_by_incomplete_collection",
      "not_observed_in_collected_pages",
      "presence_only_observation_no_registry_lookup_or_online_validation",
    ]);
    expect(index.ignoredEvidenceCount).toBe(0);
  });
  it("is independent of evidence order", () => {
    const evidence = combined(home(), notice());
    const expected = JSON.stringify(buildBusinessEvidenceIndex(evidence));
    expect(JSON.stringify(buildBusinessEvidenceIndex([...evidence].reverse()))).toBe(expected);
    expect(
      JSON.stringify(buildBusinessEvidenceIndex([...evidence].sort(() => 0.5 - Math.random()))),
    ).toBe(expected);
  });
  it("declares a truncated collection instead of an absence", () => {
    const truncated = parse("notice", {
      path: "/legal-notice",
      title: "Legal notice",
      body: scenario("truncated-collection").body,
    });
    const index = buildBusinessEvidenceIndex(combined(truncated));
    expect(index.coverageIncomplete).toBe(true);
    expect(index.limitations).toContain("page_or_signal_collection_incomplete");
    expect(index.limitations).toContain("absence_not_implied_by_incomplete_collection");
    // 25 identifiers were observed and 20 retained: identical observations collapse into one
    // candidate that keeps every retained record, and the counters are reported, never hidden.
    expect(category(index, "identifier").preferred?.evidenceIds).toHaveLength(20);
    const summary = truncated.business.find((record) => record.data.recordType === "business_page");
    if (!summary || summary.data.recordType !== "business_page")
      throw new Error("missing business page summary");
    expect(summary.data.truncated).toBe(true);
    expect(summary.data.identifierSignalsObserved).toBe(25);
    expect(summary.data.identifierSignalsRetained).toBe(20);
  });
  it("ignores every other collector, and reports invalid or repeated records", () => {
    const result = notice();
    // Locked and consent records only: nothing is indexed, and nothing is counted as ignored.
    const index = buildBusinessEvidenceIndex([...result.evidence, ...result.consent]);
    for (const entry of index.categories) {
      expect(entry.status).toBe("not_observed");
      expect(entry.preferred).toBeNull();
    }
    expect(index.ignoredEvidenceCount).toBe(0);
    expect(index.coverageIncomplete).toBe(false);
    const homeResult = home();
    const reference = homeResult.business.find(
      (record) => record.data.recordType === "legal_reference",
    );
    if (!reference) throw new Error("missing legal reference");
    // Valid generic evidence, invalid business record: counted and declared, never indexed.
    // The id must be its own, or the record would be dropped as a repeated one first.
    const broken: ObservedEvidence = {
      ...reference,
      id: `${reference.id}:broken`,
      data: { recordType: "legal_reference", relation: "elsewhere" },
    };
    const invalid = buildBusinessEvidenceIndex([...combined(homeResult), broken]);
    expect(invalid.ignoredEvidenceCount).toBe(1);
    expect(invalid.limitations).toContain("invalid_business_evidence_ignored");
    const duplicated = buildBusinessEvidenceIndex([...combined(homeResult), reference]);
    expect(duplicated.ignoredEvidenceCount).toBe(2);
    expect(duplicated.limitations).toContain("duplicate_evidence_ids_ignored");
  });
  it("refuses to index evidence from more than one scan", () => {
    const foreign = notice().business.map((record) => ({ ...record, scanJobId: "other-scan" }));
    expect(foreign.length).toBeGreaterThan(0);
    expect(() => buildBusinessEvidenceIndex([...combined(notice()), ...foreign])).toThrowError(
      "Business evidence index requires a single scan",
    );
  });
});
