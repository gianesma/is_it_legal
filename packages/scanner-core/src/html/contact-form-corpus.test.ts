import { describe, expect, it } from "vitest";
import { contactFormCollectionEvidenceSchema } from "@site-compliance/shared";
import type { ContactFormEvidenceData } from "@site-compliance/shared";
import { SecureHttpUrl } from "../transport/contracts.js";
import { parseHtmlDocument } from "./parser.js";
import { sha256 } from "./policy.js";
import {
  CONTACT_FORM_CORPUS_ORIGIN,
  CONTACT_FORM_CORPUS_TIME,
  CONTACT_FORM_PRIVATE_MARKERS,
  contactFormCorpus,
} from "./fixtures/contact-form-corpus.js";
import type { ContactFormScenario } from "./fixtures/contact-form-corpus.js";

const page = (scenario: ContactFormScenario, pageId = "page") => {
  const url = `${CONTACT_FORM_CORPUS_ORIGIN}${scenario.path ?? "/"}`;
  const bytes = Buffer.from(
    `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${
      scenario.documentTitle ?? "Pagina dimostrativa"
    }</title></head><body>${scenario.body}</body></html>`,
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
      observedAt: CONTACT_FORM_CORPUS_TIME,
      scanOrigin: CONTACT_FORM_CORPUS_ORIGIN,
    },
  );
};
const dataOf = (records: readonly { data: ContactFormEvidenceData }[], recordType: string) =>
  records.filter((record) => record.data.recordType === recordType).map((record) => record.data);
/** The observed stream, reduced to exactly the fields the corpus declares. */
const observed = (scenario: ContactFormScenario) => {
  const parsed = page(scenario);
  const summary = dataOf(parsed.contactForm, "contact_form_page")[0];
  const locked = parsed.page.data;
  if (!summary || summary.recordType !== "contact_form_page" || locked.recordType !== "page")
    throw new Error("missing contact form page summary");
  return {
    forms: dataOf(parsed.contactForm, "contact_form").map((item) => {
      if (item.recordType !== "contact_form") throw new Error("unreachable");
      return {
        classification: item.classification,
        exclusion: item.exclusion,
        method: item.method,
        actionRelation: item.actionRelation,
        fieldsObserved: item.fieldsObserved,
        fieldsRetained: item.fieldsRetained,
        requiredFields: item.requiredFields,
        autocompleteFields: item.autocompleteFields,
        antiAutomation: item.antiAutomation,
        matchedTerms: item.matchedTerms,
        sources: item.sources,
        truncated: item.truncated,
      };
    }),
    fields: dataOf(parsed.contactForm, "contact_field").map((item) => {
      if (item.recordType !== "contact_field") throw new Error("unreachable");
      return {
        category: item.category,
        required: item.required,
        hasAutocomplete: item.hasAutocomplete,
        labelAssociation: item.labelAssociation,
        ariaAssociation: item.ariaAssociation,
        sources: item.sources,
      };
    }),
    checkboxes: dataOf(parsed.contactForm, "contact_checkbox").map((item) => {
      if (item.recordType !== "contact_checkbox") throw new Error("unreachable");
      return {
        element: item.element,
        required: item.required,
        checkedStatically: item.checkedStatically,
        purpose: item.purpose,
        matchedPurposes: item.matchedPurposes,
        combinedPurposes: item.combinedPurposes,
        sources: item.sources,
      };
    }),
    policyReferences: dataOf(parsed.contactForm, "contact_policy_reference").map((item) => {
      if (item.recordType !== "contact_policy_reference") throw new Error("unreachable");
      return {
        url: item.url,
        relation: item.relation,
        kind: item.kind,
        location: item.location,
        matchedTerms: item.matchedTerms,
        sources: item.sources,
      };
    }),
    summary: {
      formsObserved: summary.formsObserved,
      formsRetained: summary.formsRetained,
      fieldsObserved: summary.fieldsObserved,
      fieldsRetained: summary.fieldsRetained,
      checkboxesObserved: summary.checkboxesObserved,
      checkboxesRetained: summary.checkboxesRetained,
      policyReferencesObserved: summary.policyReferencesObserved,
      policyReferencesRetained: summary.policyReferencesRetained,
      sources: summary.sources,
      truncated: summary.truncated,
      coverage: summary.coverage,
    },
    pageTruncated: locked.truncated,
    analysisStatus: locked.analysisStatus,
  };
};

describe("static contact-form stream over the fourteen-case offline corpus", () => {
  it.each(contactFormCorpus)("$id — $title", (scenario) => {
    expect(observed(scenario)).toEqual(scenario.expected);
  });
  it("keeps the locked records free of the additive stream", () => {
    const parsed = page(contactFormCorpus[0] as ContactFormScenario);
    // The published records are unchanged and never gain a field of this stream: the collector
    // concatenates the two streams, it does not widen one with the other.
    expect(JSON.stringify([...parsed.evidence, ...parsed.consent, ...parsed.business])).not.toMatch(
      /contact_(?:form|field|checkbox|policy_reference)|html-contact-form/,
    );
    expect(parsed.contactForm.length).toBeGreaterThan(0);
  });
  it("uses its own evidence ids and validates the whole collection", () => {
    const parsed = page(contactFormCorpus[0] as ContactFormScenario);
    const ids = parsed.contactForm.map((record) => record.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id.startsWith("page:contact")).toBe(true);
    const lockedIds = new Set([
      ...parsed.evidence.map((record) => record.id),
      ...parsed.consent.map((record) => record.id),
      ...parsed.business.map((record) => record.id),
    ]);
    for (const id of ids) expect(lockedIds.has(id)).toBe(false);
    // The collection schema of the locked, consent, business and contact-form streams together.
    expect(
      contactFormCollectionEvidenceSchema.safeParse([
        ...parsed.evidence,
        ...parsed.consent,
        ...parsed.business,
        ...parsed.contactForm,
      ]).success,
    ).toBe(true);
    // A record of this stream may not point at a form record that does not exist.
    const broken = parsed.contactForm.map((record) =>
      record.data.recordType === "contact_form"
        ? { ...record, data: { ...record.data, formEvidenceId: "page:form:unobserved" } }
        : record,
    );
    expect(
      contactFormCollectionEvidenceSchema.safeParse([
        ...parsed.evidence,
        ...parsed.consent,
        ...parsed.business,
        ...broken,
      ]).success,
    ).toBe(false);
  });
  it("never retains a value, a name, a token or a full action", () => {
    const serialized = contactFormCorpus
      .map((scenario) => {
        const records = page(scenario).contactForm;
        return JSON.stringify([
          ...records.map((record) => record.data),
          // Every retained field of the record, not only its data: the outer envelope is where a
          // leaked label, value or action would otherwise survive unnoticed.
          ...records.map((record) => ({
            sourceUrl: record.sourceUrl,
            observation: record.observation,
          })),
        ]);
      })
      .join("\n");
    for (const marker of CONTACT_FORM_PRIVATE_MARKERS) expect(serialized).not.toContain(marker);
    // Free text of the form, hidden-field names and resource URLs are absent by construction.
    expect(serialized).not.toContain("csrf_token");
    expect(serialized).not.toContain("g-recaptcha");
    expect(serialized).not.toContain("forms.example.net");
    expect(serialized).not.toContain("curriculum");
    expect(serialized).not.toContain("ragione_sociale");
    // Only the redacted page URL of the stream itself is retained, never a form action.
    expect(serialized).toContain(CONTACT_FORM_CORPUS_ORIGIN);
  });
  it("is deterministic when the same page is parsed twice", () => {
    for (const scenario of contactFormCorpus) {
      const first = JSON.stringify(page(scenario).contactForm);
      expect(JSON.stringify(page(scenario).contactForm)).toBe(first);
    }
  });
});
