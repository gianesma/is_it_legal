import { z } from "zod";
import { observedEvidenceSchema } from "./domain.js";
import { businessCollectionEvidenceSchema } from "./business-evidence.js";
import { consentCandidateSourceSchema } from "./consent-evidence.js";
import { publicHttpUrlSchema } from "./url.js";

/** Bounds of the additive contact-form stream; every one of them is reported, never silently applied. */
export const CONTACT_FORM_COLLECTION_LIMITS = Object.freeze({
  forms: 20,
  checkboxesPerForm: 20,
  policyReferences: 20,
  antiAutomationSignals: 4,
  sources: 8,
  terms: 8,
});

const count = z.number().int().nonnegative();
const reference = z.string().min(1).max(120);
const bounded = (max: number) => z.string().max(max);
const relation = z.enum(["internal", "external"]);
const pageReference = { pageEvidenceId: reference };

/** Prudent classification: contact and support are the positive class, everything else is a false positive. */
export const contactFormClassificationSchema = z.enum(["contact", "support", "excluded"]);
export const contactFormExclusionSchema = z.enum([
  "search",
  "login",
  "newsletter",
  "comment",
  "checkout",
  "not_a_contact_form",
]);
export const contactFieldCategorySchema = z.enum([
  "name",
  "email",
  "phone",
  "message",
  "file",
  "other",
]);
/** Same closed vocabulary as the locked field record, so the two streams never disagree on spelling. */
export const contactLabelAssociationSchema = z.enum(["explicit", "wrapping", "none", "ambiguous"]);
export const contactAriaAssociationSchema = z.enum(["aria_label", "aria_labelledby", "none"]);
/** Apparent purpose of a checkbox: an observed label category, never a valid or invalid consent. */
export const contactCheckboxPurposeSchema = z.enum([
  "privacy_acknowledgement",
  "marketing",
  "terms",
  "ambiguous",
]);
export const contactActionRelationSchema = z.enum(["same_origin", "external", "absent"]);
export const contactPolicyReferenceKindSchema = z.enum(["privacy_policy", "terms"]);
export const contactPolicyReferenceLocationSchema = z.enum(["form", "page"]);
/** Generic categories only: no vendor, no key and no URL is ever retained. */
export const contactAntiAutomationSignalSchema = z.enum(["captcha", "antispam"]);
/** Closed set of provenance names; a value never appears, only the name of the place it was read from. */
export const contactFormSourceSchema = z.enum([
  "action_path",
  "form_attribute",
  "submit_label",
  "field_shape",
  "control_attribute",
  "control_label",
  "resource_url",
]);
/**
 * Provenance of a policy reference: the exact source vocabulary of `candidateForLink`, reused
 * rather than re-declared, so the two streams can never disagree on how a reference was observed.
 */
export const contactPolicySourceSchema = consentCandidateSourceSchema;

/**
 * Scalar payloads of the additive contact-form stream. Observations only: an observed field category,
 * a statically `checked` control, an apparent purpose, a policy link or a generic anti-automation hint
 * is neither valid consent nor a violation, and a static absence proves nothing about the real page.
 * No `name`, `value`, hidden token, label text, message body, email, phone, full action URL or CAPTCHA
 * key is retained: categories, booleans, counts and closed-vocabulary names only.
 */
export const contactFormEvidenceDataSchema = z.discriminatedUnion("recordType", [
  z.object({
    recordType: z.literal("contact_form_page"),
    ...pageReference,
    formsObserved: count,
    formsRetained: count.max(CONTACT_FORM_COLLECTION_LIMITS.forms),
    fieldsObserved: count,
    fieldsRetained: count,
    checkboxesObserved: count,
    checkboxesRetained: count.max(CONTACT_FORM_COLLECTION_LIMITS.checkboxesPerForm),
    policyReferencesObserved: count,
    policyReferencesRetained: count.max(CONTACT_FORM_COLLECTION_LIMITS.policyReferences),
    /** Sorted, comma-joined names from `contactFormSourceSchema`; never a value read from the page. */
    sources: bounded(200),
    /** True when this stream stopped early; the locked page record stays the authority on page coverage. */
    truncated: z.boolean(),
    coverage: z.enum(["complete", "partial"]),
  }),
  z.object({
    recordType: z.literal("contact_form"),
    ...pageReference,
    /** The locked `html-static` form record of the same element: this stream never replaces it. */
    formEvidenceId: reference,
    classification: contactFormClassificationSchema,
    /** Non-null exactly when the classification is `excluded`: the apparent reason, never a verdict. */
    exclusion: contactFormExclusionSchema.nullable(),
    method: z.enum(["get", "post", "dialog", "other"]),
    /** Relation of the action only: the action URL itself is never retained here. */
    actionRelation: contactActionRelationSchema,
    fieldsObserved: count,
    fieldsRetained: count,
    requiredFields: count,
    autocompleteFields: count,
    /** Sorted, comma-joined generic categories; empty when nothing generic was observed. */
    antiAutomation: bounded(80),
    checkboxesObserved: count,
    checkboxesRetained: count.max(CONTACT_FORM_COLLECTION_LIMITS.checkboxesPerForm),
    /** Sorted, comma-joined exact terms from the closed classification vocabulary. */
    matchedTerms: bounded(200),
    sources: bounded(200),
    truncated: z.boolean(),
  }),
  z.object({
    recordType: z.literal("contact_field"),
    ...pageReference,
    formEvidenceId: reference,
    category: contactFieldCategorySchema,
    required: z.boolean(),
    /** Presence of a meaningful `autocomplete` attribute only; the token itself is not retained. */
    hasAutocomplete: z.boolean(),
    labelAssociation: contactLabelAssociationSchema,
    ariaAssociation: contactAriaAssociationSchema,
    sources: bounded(200),
  }),
  z.object({
    recordType: z.literal("contact_checkbox"),
    ...pageReference,
    formEvidenceId: reference,
    element: z.enum(["checkbox", "radio"]),
    required: z.boolean(),
    /** The static markup attribute only: a signal, never a collected or valid consent. */
    checkedStatically: z.boolean(),
    purpose: contactCheckboxPurposeSchema,
    /** Every apparent purpose observed in the same control, sorted; empty when none was apparent. */
    matchedPurposes: bounded(120),
    /** True when more than one apparent purpose is carried by the same control. */
    combinedPurposes: z.boolean(),
    sources: bounded(200),
  }),
  z.object({
    recordType: z.literal("contact_policy_reference"),
    ...pageReference,
    /** The locked `html-static` link record of the same element: this stream never replaces it. */
    linkEvidenceId: reference,
    url: publicHttpUrlSchema,
    relation,
    kind: contactPolicyReferenceKindSchema,
    /** `form` when the element sits inside or next to a retained form, `page` otherwise. */
    location: contactPolicyReferenceLocationSchema,
    /** Sorted, comma-joined exact terms from the locked document indicator list. */
    matchedTerms: bounded(200),
    /** Sorted, comma-joined names from `contactPolicySourceSchema`; never the label itself. */
    sources: bounded(80),
  }),
]);

export const contactFormEvidenceSchema = observedEvidenceSchema.extend({
  collector: z.object({ id: z.literal("html-contact-form"), version: z.literal("1.0.0") }),
  data: contactFormEvidenceDataSchema,
});

/**
 * Locked HTML, consent and business validation, unchanged, plus the additive contact-form
 * references. The inherited schemas skip every unknown collector, so this is the only place the
 * contact-form stream is checked; no published catalog reads these records.
 */
export const contactFormCollectionEvidenceSchema = z
  .array(observedEvidenceSchema)
  .superRefine((evidence, context) => {
    const inherited = businessCollectionEvidenceSchema.safeParse(evidence);
    if (!inherited.success)
      for (const issue of inherited.error.issues)
        context.addIssue({ code: "custom", message: issue.message, path: [...issue.path] });
    const byId = new Map(evidence.map((item) => [item.id, item]));
    const record = (item: (typeof evidence)[number], id: string, recordType: string) => {
      const target = byId.get(String(id));
      return (
        target !== undefined &&
        target.scanJobId === item.scanJobId &&
        target.collector.id === "html-static" &&
        target.data.recordType === recordType
      );
    };
    const samePage = (id: string, pageEvidenceId: string) =>
      byId.get(String(id))?.data.pageEvidenceId === pageEvidenceId;
    for (const item of evidence) {
      if (item.collector.id !== "html-contact-form") continue;
      const parsed = contactFormEvidenceSchema.safeParse(item);
      if (!parsed.success) {
        context.addIssue({ code: "custom", message: "Invalid contact form evidence" });
        continue;
      }
      const data = parsed.data.data;
      if (!record(item, data.pageEvidenceId, "page"))
        context.addIssue({ code: "custom", message: "Unknown page evidence reference" });
      if (
        data.recordType === "contact_form" ||
        data.recordType === "contact_field" ||
        data.recordType === "contact_checkbox"
      ) {
        if (!record(item, data.formEvidenceId, "form"))
          context.addIssue({ code: "custom", message: "Unknown form evidence reference" });
        else if (!samePage(data.formEvidenceId, data.pageEvidenceId))
          context.addIssue({ code: "custom", message: "Cross-page form evidence reference" });
      }
      if (data.recordType === "contact_policy_reference") {
        if (!record(item, data.linkEvidenceId, "link"))
          context.addIssue({ code: "custom", message: "Unknown link evidence reference" });
        else if (!samePage(data.linkEvidenceId, data.pageEvidenceId))
          context.addIssue({ code: "custom", message: "Cross-page link evidence reference" });
      }
    }
  });

/**
 * Priority of a reference observed inside the form over one observed elsewhere on the collected
 * page. Both are static observations of the same page; neither is a consent or compliance finding.
 */
export const CONTACT_FORM_INDEX_PRIORITY = [
  "observed_in_form",
  "observed_on_collected_page",
] as const;
export const contactFormIndexOutcomeSchema = z.enum(CONTACT_FORM_INDEX_PRIORITY);
export const contactFormIndexCategorySchema = z.enum([
  "contact",
  "support",
  "excluded",
  "privacy_reference",
  "terms_reference",
  "anti_automation",
]);
export const contactFormIndexCandidateSchema = z.object({
  outcome: contactFormIndexOutcomeSchema,
  /** True when the candidate carries an apparent false-positive or ambiguous classification. */
  excluded: z.boolean(),
  evidenceIds: z.array(reference),
  pageEvidenceIds: z.array(reference),
  formEvidenceIds: z.array(reference),
  linkEvidenceIds: z.array(reference),
  /** Closed-vocabulary names only: never a field name, label, value or free text. */
  matchedTerms: z.array(bounded(200)),
  sources: z.array(bounded(200)),
  reasons: z.array(bounded(120)),
});
export const contactFormPageIndexSchema = z.object({
  pageEvidenceId: reference,
  formsObserved: count,
  formsRetained: count,
  fieldsObserved: count,
  fieldsRetained: count,
  checkboxesObserved: count,
  checkboxesRetained: count,
  policyReferencesObserved: count,
  policyReferencesRetained: count,
  truncated: z.boolean(),
  /** `unknown` when a collected page carries no summary record: never read as complete. */
  coverage: z.enum(["complete", "partial", "unknown"]),
});
export const contactFormIndexCategoryResultSchema = z.object({
  category: contactFormIndexCategorySchema,
  /** `not_observed` never means absence: it means "not found in the collected pages". */
  status: z.enum(["observed", "not_observed"]),
  preferred: contactFormIndexCandidateSchema.nullable(),
  /** Every alternative is kept with its own sources; none is discarded. */
  alternatives: z.array(contactFormIndexCandidateSchema),
});
export const contactFormEvidenceIndexSchema = z.object({
  categories: z.array(contactFormIndexCategoryResultSchema),
  pages: z.array(contactFormPageIndexSchema),
  /** True when any analyzed page or any signal collection of this stream was incomplete. */
  coverageIncomplete: z.boolean(),
  limitations: z.array(bounded(120)),
  ignoredEvidenceCount: count,
});

export type ContactActionRelation = z.infer<typeof contactActionRelationSchema>;
export type ContactAntiAutomationSignal = z.infer<typeof contactAntiAutomationSignalSchema>;
export type ContactAriaAssociation = z.infer<typeof contactAriaAssociationSchema>;
export type ContactCheckboxPurpose = z.infer<typeof contactCheckboxPurposeSchema>;
export type ContactEvidenceIndex = z.infer<typeof contactFormEvidenceIndexSchema>;
export type ContactFieldCategory = z.infer<typeof contactFieldCategorySchema>;
export type ContactFormClassification = z.infer<typeof contactFormClassificationSchema>;
export type ContactFormEvidence = z.infer<typeof contactFormEvidenceSchema>;
export type ContactFormEvidenceData = z.infer<typeof contactFormEvidenceDataSchema>;
export type ContactFormExclusion = z.infer<typeof contactFormExclusionSchema>;
export type ContactFormIndexCandidate = z.infer<typeof contactFormIndexCandidateSchema>;
export type ContactFormIndexCategory = z.infer<typeof contactFormIndexCategorySchema>;
export type ContactFormIndexCategoryResult = z.infer<typeof contactFormIndexCategoryResultSchema>;
export type ContactFormIndexOutcome = z.infer<typeof contactFormIndexOutcomeSchema>;
export type ContactFormPageIndex = z.infer<typeof contactFormPageIndexSchema>;
export type ContactFormSource = z.infer<typeof contactFormSourceSchema>;
export type ContactLabelAssociation = z.infer<typeof contactLabelAssociationSchema>;
export type ContactPolicyReferenceKind = z.infer<typeof contactPolicyReferenceKindSchema>;
export type ContactPolicyReferenceLocation = z.infer<typeof contactPolicyReferenceLocationSchema>;
export type ContactPolicySource = z.infer<typeof contactPolicySourceSchema>;
