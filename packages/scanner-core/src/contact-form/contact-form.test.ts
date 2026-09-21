import { describe, expect, it } from "vitest";
import type { ContactEvidenceIndex, ObservedEvidence, ScanReport } from "@site-compliance/shared";
import { evaluateScanEvidence } from "../index.js";
import { evaluateConsentScanEvidence } from "../consent/index.js";
import { evaluateBusinessScanEvidence } from "../business/index.js";
import { buildContactFormEvidenceIndex, evaluateContactFormScanEvidence } from "./index.js";
import { parseHtmlDocument } from "../html/parser.js";
import { sha256 } from "../html/policy.js";
import { SecureHttpUrl } from "../transport/contracts.js";
import {
  CONTACT_FORM_CORPUS_ORIGIN,
  CONTACT_FORM_CORPUS_TIME,
  contactFormCorpus,
} from "../html/fixtures/contact-form-corpus.js";

const TIME = CONTACT_FORM_CORPUS_TIME;
function parse(body: string, pageId: string, path = "/") {
  const url = `${CONTACT_FORM_CORPUS_ORIGIN}${path}`;
  const bytes = Buffer.from(
    `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>Pagina</title></head><body>${body}</body></html>`,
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
      scanOrigin: CONTACT_FORM_CORPUS_ORIGIN,
    },
  );
}
const combined = (...results: ReturnType<typeof parse>[]) =>
  results.flatMap((result) => [
    ...result.evidence,
    ...result.consent,
    ...result.business,
    ...result.contactForm,
  ]);
const scenario = (id: string) => {
  const found = contactFormCorpus.find((item) => item.id === id);
  if (!found) throw new Error(`missing corpus scenario ${id}`);
  return found;
};
const contatti = () =>
  parse(scenario("contact-with-privacy-reference").body, "contatti", "/contatti");
const modulo = () => parse(scenario("contact-without-reference").body, "modulo", "/modulo");
const supporto = () => parse(scenario("captcha-and-support").body, "supporto", "/assistenza");
const ricerca = () => parse(scenario("search-form-excluded").body, "ricerca", "/ricerca");
const accesso = () => parse(scenario("login-form-excluded").body, "accesso", "/accedi");
const troncata = () => parse(scenario("truncated-collection").body, "troncata", "/contatti");
/**
 * A contact form without a reference of its own, and a page reference that is neither inside the
 * form nor adjacent to it, so the weaker observation of the page is exercised on its own.
 */
const home = () =>
  parse(
    `<main>
      <form id="contatti" method="post" action="/contatti">
        <input name="email" type="email" required>
        <textarea name="message" required></textarea>
        <button type="submit">Invia</button>
      </form>
    </main>
    <section><a href="/privacy-policy">Privacy Policy</a></section>`,
    "home",
    "/",
  );
const category = (index: ContactEvidenceIndex, name: string) => {
  const entry = index.categories.find((item) => item.category === name);
  if (!entry) throw new Error(`missing category ${name}`);
  return entry;
};

describe("pure contact form evidence index", () => {
  it("prefers a reference observed inside the form over one observed on the page", () => {
    const index = buildContactFormEvidenceIndex(combined(contatti(), home()));
    const privacy = category(index, "privacy_reference");
    expect(privacy.status).toBe("observed");
    expect(privacy.preferred?.outcome).toBe("observed_in_form");
    expect(privacy.preferred?.matchedTerms).toEqual(["privacy", "privacy policy"]);
    expect(privacy.preferred?.sources).toEqual(["href_path", "text"]);
    expect(privacy.preferred?.pageEvidenceIds).toEqual(["contatti"]);
    expect(privacy.preferred?.linkEvidenceIds).toHaveLength(1);
    // The weaker observation is kept as an alternative, with its own sources and reason.
    expect(privacy.alternatives.map((candidate) => candidate.outcome)).toEqual([
      "observed_on_collected_page",
    ]);
    expect(privacy.alternatives[0]?.reasons).toContain("observed_on_page_not_inside_form");
    expect(privacy.alternatives[0]?.pageEvidenceIds).toEqual(["home"]);
    expect(privacy.alternatives[0]?.linkEvidenceIds).toHaveLength(1);
    // Nothing was observed for the negative categories, which is still no absence claim.
    expect(category(index, "terms_reference").status).toBe("not_observed");
    expect(category(index, "terms_reference").preferred).toBeNull();
    expect(category(index, "excluded").status).toBe("not_observed");
    expect(index.coverageIncomplete).toBe(false);
    expect(index.pages.map((page) => page.pageEvidenceId)).toEqual(["contatti", "home"]);
    expect(index.limitations).toEqual([
      "absence_not_implied_by_incomplete_collection",
      "classification_is_an_apparent_purpose_not_a_verdict",
      "not_observed_in_collected_pages",
      "observed_checkbox_label_or_link_is_not_valid_consent",
      "static_markup_only_no_form_submission_and_no_javascript",
    ]);
    expect(index.ignoredEvidenceCount).toBe(0);
  });
  it("keeps every form observation of a page reachable from its own candidate", () => {
    const index = buildContactFormEvidenceIndex(combined(contatti()));
    const contact = category(index, "contact");
    const preferred = contact.preferred;
    if (!preferred) throw new Error("missing preferred contact candidate");
    // The form, its two data fields and its one control, each observed exactly once.
    expect(preferred.evidenceIds).toHaveLength(4);
    expect(preferred.pageEvidenceIds).toEqual(["contatti"]);
    expect(preferred.formEvidenceIds).toEqual(["contatti:form:0"]);
    expect(preferred.reasons).toEqual([
      "action_same_origin",
      "autocomplete_hint_observed",
      "checkbox_privacy_acknowledgement_observed",
      "checkbox_required_observed",
      "classified_contact",
      "field_email_observed",
      "field_message_observed",
      "label_association_explicit_observed",
      "method_post_declared",
      "required_field_observed",
      "static_markup_observation_only",
    ]);
    // No field name, label text, value or message body can appear in a candidate.
    expect(JSON.stringify(preferred)).not.toMatch(/email"|messaggio|Ho letto|@/);
  });
  it("reports the negative classes and the generic anti-automation hint as observations", () => {
    const index = buildContactFormEvidenceIndex(combined(supporto(), ricerca(), accesso()));
    const support = category(index, "support");
    expect(support.status).toBe("observed");
    expect(support.preferred?.matchedTerms).toEqual(["apri un ticket", "assistenza", "supporto"]);
    expect(category(index, "contact").status).toBe("not_observed");
    const excluded = category(index, "excluded");
    expect(excluded.status).toBe("observed");
    expect(excluded.preferred?.excluded).toBe(true);
    expect(excluded.preferred?.reasons).toContain(
      "apparent_false_positive_or_ambiguous_observation",
    );
    expect(excluded.alternatives).toHaveLength(1);
    expect(excluded.alternatives[0]?.excluded).toBe(true);
    expect(index.limitations).toContain("excluded_observations_are_apparent_reasons_only");
    const anti = category(index, "anti_automation");
    expect(anti.preferred?.matchedTerms).toEqual(["captcha"]);
    expect(anti.preferred?.reasons).toContain("generic_category_only_no_vendor_key_or_url");
    // Only closed-vocabulary names reach the index: no vendor, no key, no resource URL.
    expect(JSON.stringify(anti.preferred)).not.toMatch(/recaptcha|sitekey|example\.net/i);
  });
  it("declares a truncated collection instead of an absence", () => {
    const index = buildContactFormEvidenceIndex(combined(troncata()));
    expect(index.coverageIncomplete).toBe(true);
    expect(index.limitations).toContain("page_or_signal_collection_incomplete");
    expect(index.limitations).toContain("absence_not_implied_by_incomplete_collection");
    // 25 controls were observed and 20 retained: the counters are reported, never hidden.
    expect(index.pages).toEqual([
      {
        pageEvidenceId: "troncata",
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 28,
        fieldsRetained: 28,
        checkboxesObserved: 25,
        checkboxesRetained: 20,
        policyReferencesObserved: 0,
        policyReferencesRetained: 0,
        truncated: true,
        coverage: "partial",
      },
    ]);
    // 1 form + 2 data fields + 20 retained controls, each observed exactly once.
    expect(category(index, "contact").preferred?.evidenceIds).toHaveLength(23);
  });
  it("is independent of evidence order", () => {
    const evidence = combined(contatti(), home(), supporto(), ricerca(), accesso(), troncata());
    const expected = JSON.stringify(buildContactFormEvidenceIndex(evidence));
    expect(JSON.stringify(buildContactFormEvidenceIndex([...evidence].reverse()))).toBe(expected);
    expect(
      JSON.stringify(buildContactFormEvidenceIndex([...evidence].sort(() => 0.5 - Math.random()))),
    ).toBe(expected);
    expect(
      JSON.stringify(buildContactFormEvidenceIndex([...evidence].sort(() => Math.random() - 0.4))),
    ).toBe(expected);
  });
  it("ignores every other collector, and reports invalid or repeated records", () => {
    const result = contatti();
    // Locked, consent and business records only: nothing is indexed, nothing is counted as ignored.
    const index = buildContactFormEvidenceIndex([
      ...result.evidence,
      ...result.consent,
      ...result.business,
    ]);
    for (const entry of index.categories) {
      expect(entry.status).toBe("not_observed");
      expect(entry.preferred).toBeNull();
    }
    expect(index.ignoredEvidenceCount).toBe(0);
    // The collected page carries no summary of this stream, so the coverage of this stream is
    // unknown and is never read as complete — even when nothing at all was observed.
    expect(index.coverageIncomplete).toBe(true);
    expect(index.limitations).toContain("page_or_signal_collection_incomplete");
    const reference = result.contactForm.find(
      (record) => record.data.recordType === "contact_policy_reference",
    );
    if (!reference) throw new Error("missing policy reference");
    // Valid generic evidence, invalid contact-form record: counted and declared, never indexed.
    // The id must be its own, or the record would be dropped as a repeated one first.
    const broken: ObservedEvidence = {
      ...reference,
      id: `${reference.id}:broken`,
      data: { recordType: "contact_form", relation: "elsewhere" },
    };
    const invalid = buildContactFormEvidenceIndex([...combined(result), broken]);
    expect(invalid.ignoredEvidenceCount).toBe(1);
    expect(invalid.limitations).toContain("invalid_contact_form_evidence_ignored");
    const duplicated = buildContactFormEvidenceIndex([...combined(result), reference]);
    expect(duplicated.ignoredEvidenceCount).toBe(2);
    expect(duplicated.limitations).toContain("duplicate_evidence_ids_ignored");
  });
  it("keeps every published catalog blind to the additive stream", () => {
    const evidence = combined(contatti(), home(), supporto());
    const withoutContactForm = evidence.filter((item) => item.collector.id !== "html-contact-form");
    expect(withoutContactForm.length).toBeLessThan(evidence.length);
    const base = {
      job: {
        id: "scan",
        status: "completed" as const,
        createdAt: TIME,
        startedAt: TIME,
        finishedAt: TIME,
        request: {
          url: `${CONTACT_FORM_CORPUS_ORIGIN}/`,
          operatorCountry: "IT",
          targetMarkets: [{ kind: "country" as const, countryCode: "IT" }],
        },
      },
      evaluatedAt: TIME,
    };
    const semantics = (report: ScanReport) => ({
      rules: report.rules,
      evaluations: report.evaluations,
      findings: report.findings,
      evaluationRun: report.evaluationRun,
      limitations: report.limitations,
    });
    for (const catalogVersion of ["1.0.0", "1.1.0"] as const)
      expect(semantics(evaluateScanEvidence({ ...base, evidence, catalogVersion }))).toEqual(
        semantics(evaluateScanEvidence({ ...base, evidence: withoutContactForm, catalogVersion })),
      );
    const consent = evaluateConsentScanEvidence({ ...base, evidence });
    expect(semantics(consent)).toEqual(
      semantics(evaluateConsentScanEvidence({ ...base, evidence: withoutContactForm })),
    );
    expect(consent.evaluationRun?.catalogVersion).toBe("1.2.0");
    const business = evaluateBusinessScanEvidence({ ...base, evidence });
    expect(semantics(business)).toEqual(
      semantics(evaluateBusinessScanEvidence({ ...base, evidence: withoutContactForm })),
    );
    expect(business.evaluationRun?.catalogVersion).toBe("1.3.0");
  });
  it("refuses to index evidence from more than one scan", () => {
    const foreign = modulo().contactForm.map((record) => ({ ...record, scanJobId: "other-scan" }));
    expect(foreign.length).toBeGreaterThan(0);
    expect(() => buildContactFormEvidenceIndex([...combined(modulo()), ...foreign])).toThrowError(
      "Contact form evidence index requires a single scan",
    );
  });
});

const evaluatedJob = (status: "completed" | "partial" = "completed") => ({
  id: "scan",
  status,
  createdAt: TIME,
  startedAt: TIME,
  finishedAt: TIME,
  request: {
    url: `${CONTACT_FORM_CORPUS_ORIGIN}/`,
    operatorCountry: "IT",
    targetMarkets: [{ kind: "country" as const, countryCode: "IT" }],
  },
});
const evaluate = (...results: ReturnType<typeof parse>[]) =>
  evaluateContactFormScanEvidence({
    job: evaluatedJob(),
    evidence: combined(...results),
    evaluatedAt: TIME,
    limitations: [],
  });
const outcome = (report: ScanReport, ruleId: string) =>
  report.evaluations.find((evaluation) => evaluation.ruleId === ruleId)?.outcome;
const marketingUnchecked = () =>
  parse(
    `<form id="contatti" method="post" action="/contatti">
      <input name="email" type="email" required>
      <textarea name="message"></textarea>
      <label><input type="checkbox" name="newsletter"> Voglio ricevere comunicazioni commerciali</label>
      <button type="submit">Invia</button>
    </form>`,
    "marketing",
    "/contatti",
  );
const marketingRequired = () =>
  parse(
    `<form id="contatti" method="post" action="/contatti">
      <input name="email" type="email" required>
      <textarea name="message"></textarea>
      <label><input type="checkbox" name="newsletter" required> Voglio ricevere offerte</label>
      <button type="submit">Invia</button>
    </form>`,
    "marketing-required",
    "/contatti",
  );
const ambiguousComplete = () =>
  parse(
    `<form id="contatti" method="post" action="/contatti">
      <input name="email" type="email" required>
      <textarea name="message"></textarea>
      <label><input type="checkbox" name="scelta"> Accetto</label>
      <button type="submit">Invia</button>
    </form>`,
    "ambigua",
    "/contatti",
  );
const getForm = () =>
  parse(
    `<form id="contatti" method="get" action="/invia-richiesta">
      <label>Email<input name="email" type="email" required></label>
      <textarea name="message" required></textarea>
      <button type="submit">Invia richiesta</button>
    </form>`,
    "get",
    "/richiesta",
  );
const referenceElsewhere = () =>
  parse(
    `<main>
      <form id="newsletter" method="post" action="/newsletter">
        <input name="email" type="email">
        <button type="submit">Iscriviti</button>
      </form>
      <section><a href="/privacy-policy">Privacy Policy</a></section>
    </main>`,
    "altrove",
    "/newsletter",
  );
const withPageError = (result: ReturnType<typeof parse>): ObservedEvidence[] =>
  result.evidence.map((item) =>
    item.data.recordType === "page"
      ? { ...item, data: { ...item.data, analysisStatus: "error", reason: "parse_error" } }
      : item,
  );

describe("contact-form catalog 1.4.0 semantics", () => {
  it("turns a privacy reference inside the form into a technical finding, never a document verdict", () => {
    const report = evaluate(contatti());
    expect(report.evaluationRun?.catalogVersion).toBe("1.4.0");
    expect(report.rules).toHaveLength(21);
    expect(report.schemaVersion).toBe("1.1.0");
    expect(outcome(report, "contact-form.eu.privacy-findability")).toBe("no_concern_observed");
    const evaluation = report.evaluations.find(
      (item) => item.ruleId === "contact-form.eu.privacy-findability",
    );
    expect(evaluation?.rationale).toContain("Contenuto e adeguatezza del documento non sono");
    // A privacy acknowledgement checkbox is never treated as consent and never satisfies the rule.
    expect(evaluation?.rationale).toContain("una checkbox di presa visione non è un consenso");
    expect(report.limitations.some((item) => item.includes("checkbox or link observed"))).toBe(
      true,
    );
  });
  it("turns a same-page reference outside the form into a technical finding, and a reference elsewhere into manual review", () => {
    expect(outcome(evaluate(home()), "contact-form.eu.privacy-findability")).toBe(
      "no_concern_observed",
    );
    const soloModulo = parse(
      scenario("contact-without-reference").body,
      "solo-modulo",
      "/contatti",
    );
    const elsewhere = evaluate(soloModulo, referenceElsewhere());
    expect(outcome(elsewhere, "contact-form.eu.privacy-findability")).toBe(
      "manual_review_required",
    );
    const evaluation = elsewhere.evaluations.find(
      (item) => item.ruleId === "contact-form.eu.privacy-findability",
    );
    expect(evaluation?.rationale).toContain("osservato altrove");
  });
  it("reports a prudent concern only when a complete collection has no reference at all", () => {
    const report = evaluate(modulo());
    const evaluation = report.evaluations.find(
      (item) => item.ruleId === "contact-form.eu.privacy-findability",
    );
    expect(evaluation).toMatchObject({ outcome: "potential_concern", risk: "low" });
    expect(evaluation?.rationale).toContain("l'assenza statica non prova un'assenza reale");
  });
  it("declares incomplete or truncated collections as inconclusive and technical failures as errors", () => {
    const truncated = evaluate(troncata());
    expect(outcome(truncated, "contact-form.eu.privacy-findability")).toBe("inconclusive");
    expect(outcome(truncated, "contact-form.eu.marketing-review")).toBe("inconclusive");
    expect(outcome(truncated, "contact-form.send-configuration")).toBe("inconclusive");
    const broken = evaluateContactFormScanEvidence({
      job: evaluatedJob(),
      evidence: [
        ...withPageError(contatti()),
        ...contatti().consent,
        ...contatti().business,
        ...contatti().contactForm,
      ],
      evaluatedAt: TIME,
      limitations: [],
    });
    expect(outcome(broken, "contact-form.eu.privacy-findability")).toBe("technical_error");
    expect(outcome(broken, "contact-form.eu.marketing-review")).toBe("technical_error");
    expect(outcome(broken, "contact-form.send-configuration")).toBe("technical_error");
  });
  it("never promotes excluded or ambiguous forms to contact forms", () => {
    const report = evaluate(
      ricerca(),
      accesso(),
      parse(scenario("ambiguous-dynamic-form").body, "ambig", "/area"),
    );
    expect(outcome(report, "contact-form.eu.privacy-findability")).toBe("no_concern_observed");
    const evaluation = report.evaluations.find(
      (item) => item.ruleId === "contact-form.eu.privacy-findability",
    );
    expect(evaluation?.rationale).toContain(
      "i moduli esclusi o ambigui non diventano moduli di contatto",
    );
  });
  it("keeps a separate non-pre-selected marketing checkbox in manual review, never as a valid consent", () => {
    const report = evaluate(marketingUnchecked());
    const evaluation = report.evaluations.find(
      (item) => item.ruleId === "contact-form.eu.marketing-review",
    );
    expect(evaluation).toMatchObject({ outcome: "manual_review_required", risk: null });
    expect(evaluation?.rationale).toContain("mai prova di un consenso valido");
  });
  it("turns checked, required or apparently combined marketing choices into a prudent concern", () => {
    const prechecked = evaluate(
      parse(scenario("prechecked-marketing-checkbox").body, "prechecked", "/contatti"),
    );
    expect(outcome(prechecked, "contact-form.eu.marketing-review")).toBe("potential_concern");
    const combined = evaluate(
      parse(scenario("combined-privacy-marketing").body, "combined", "/contatti"),
    );
    expect(outcome(combined, "contact-form.eu.marketing-review")).toBe("potential_concern");
    expect(
      combined.evaluations.find((item) => item.ruleId === "contact-form.eu.marketing-review")
        ?.rationale,
    ).toContain("preselezionata, obbligatoria o apparentemente accorpata");
    const required = evaluate(marketingRequired());
    expect(outcome(required, "contact-form.eu.marketing-review")).toBe("potential_concern");
  });
  it("reviews ambiguous checkboxes manually and never reads the absence of a marketing checkbox as proof", () => {
    expect(outcome(evaluate(ambiguousComplete()), "contact-form.eu.marketing-review")).toBe(
      "manual_review_required",
    );
    const none = evaluate(modulo());
    const evaluation = none.evaluations.find(
      (item) => item.ruleId === "contact-form.eu.marketing-review",
    );
    expect(evaluation).toMatchObject({ outcome: "no_concern_observed", risk: "none_detected" });
    expect(evaluation?.rationale).toContain(
      "L'assenza statica di una checkbox marketing non prova l'assenza di marketing",
    );
  });
  it("never treats a privacy acknowledgement checkbox as consent or as marketing", () => {
    const report = evaluate(contatti());
    const marketing = report.evaluations.find(
      (item) => item.ruleId === "contact-form.eu.marketing-review",
    );
    expect(marketing?.outcome).toBe("no_concern_observed");
    expect(marketing?.rationale).toContain(
      "una checkbox di presa visione della privacy osservata non è un consenso",
    );
  });
  it("raises a prudent technical concern for GET with personal field categories", () => {
    const report = evaluate(getForm());
    const evaluation = report.evaluations.find(
      (item) => item.ruleId === "contact-form.send-configuration",
    );
    expect(evaluation).toMatchObject({ outcome: "potential_concern", risk: "low" });
    expect(evaluation?.rationale).toContain("serializza i valori nell'URL");
  });
  it("sends external actions and file uploads to manual review, without following anything", () => {
    const external = evaluate(parse(scenario("external-action").body, "esterno", "/contatti"));
    expect(outcome(external, "contact-form.send-configuration")).toBe("manual_review_required");
    const file = evaluate(parse(scenario("file-field").body, "allegato", "/contatti"));
    expect(outcome(file, "contact-form.send-configuration")).toBe("manual_review_required");
    expect(
      file.evaluations.find((item) => item.ruleId === "contact-form.send-configuration")?.rationale,
    ).toContain("action esterna o un campo file");
  });
  it("never reads POST or same-origin as proof of security", () => {
    const report = evaluate(modulo());
    const evaluation = report.evaluations.find(
      (item) => item.ruleId === "contact-form.send-configuration",
    );
    expect(evaluation).toMatchObject({ outcome: "no_concern_observed", risk: "none_detected" });
    expect(evaluation?.rationale).toContain("POST e same-origin non provano sicurezza");
  });
  it("is independent of evidence order", () => {
    const evidence = combined(
      contatti(),
      home(),
      modulo(),
      supporto(),
      ricerca(),
      accesso(),
      troncata(),
      marketingUnchecked(),
      marketingRequired(),
      ambiguousComplete(),
      getForm(),
      parse(scenario("external-action").body, "esterno", "/contatti"),
      parse(scenario("file-field").body, "allegato", "/contatti"),
    );
    const semantics = (input: readonly ObservedEvidence[]) => {
      const report = evaluateContactFormScanEvidence({
        job: evaluatedJob("partial"),
        evidence: input,
        evaluatedAt: TIME,
        limitations: [],
      });
      return { rules: report.rules, evaluations: report.evaluations, findings: report.findings };
    };
    const expected = JSON.stringify(semantics(evidence));
    expect(JSON.stringify(semantics([...evidence].reverse()))).toBe(expected);
    expect(JSON.stringify(semantics([...evidence].sort(() => 0.5 - Math.random())))).toBe(expected);
  });
});
