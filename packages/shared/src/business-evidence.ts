import { z } from "zod";
import { observedEvidenceSchema } from "./domain.js";
import { consentCollectionEvidenceSchema } from "./consent-evidence.js";
import { publicHttpUrlSchema } from "./url.js";

/** Bounds of the additive business stream; every one of them is reported, never silently applied. */
export const BUSINESS_COLLECTION_LIMITS = Object.freeze({
  legalReferences: 40,
  organisationSignals: 20,
  identifierSignals: 20,
  addressSignals: 20,
  contactSignals: 20,
  registryReferences: 20,
  sources: 8,
  terms: 8,
});

const count = z.number().int().nonnegative();
const reference = z.string().min(1).max(120);
const bounded = (max: number) => z.string().max(max);
const relation = z.enum(["internal", "external"]);
const position = z.enum(["header", "footer", "main", "body"]);

export const businessCandidateSourceSchema = z.enum([
  "text",
  "aria_label",
  "title",
  "image_alt",
  "href_path",
  "href_host",
]);
/**
 * Recorded, never interpreted as a business fact. Copyright lines, order/customer references,
 * template placeholders and Privacy Policy content are presence-only observations here.
 */
export const businessExclusionSchema = z.enum([
  "copyright_notice",
  "order_or_customer_reference",
  "placeholder_or_template",
  "privacy_policy_scope",
]);
export const businessPageRoleSchema = z.enum([
  "legal_notice",
  "privacy_policy",
  "contact",
  "other",
]);
export const businessIdentifierTypeSchema = z.enum([
  "vat",
  "tax_code",
  "company_registration_number",
]);
export const businessAddressSignalSchema = z.enum([
  "registered_office_label",
  "postal_address_shape",
]);
export const businessOrganisationSignalSchema = z.enum(["legal_form_token", "organisation_label"]);
export const businessContactKindSchema = z.enum(["email", "phone"]);
export const businessContactFormatSchema = z.enum([
  "mailbox_shape",
  "international_shape",
  "national_shape",
]);
/** The four typographic shapes an address indicator may reveal: never the address itself. */
export const businessAddressComponentSchema = z.enum([
  "country_name_shape",
  "postal_code_shape",
  "province_code_shape",
  "street_number_shape",
]);

/**
 * Scalar payloads of the additive business stream. Presence, category, format, observed
 * components and redacted provenance only: no company name, identifier value, registration
 * number, address, email or phone is ever retained, and no value is hashed. A recognized
 * format proves neither authenticity nor ownership of the organization it looks like.
 */
export const businessEvidenceDataSchema = z.discriminatedUnion("recordType", [
  z.object({
    recordType: z.literal("business_page"),
    pageEvidenceId: reference,
    /** Role of the collected page itself, derived from its locked document candidate. */
    pageRole: businessPageRoleSchema,
    legalReferencesObserved: count,
    legalReferencesRetained: count.max(BUSINESS_COLLECTION_LIMITS.legalReferences),
    organisationSignalsObserved: count,
    organisationSignalsRetained: count.max(BUSINESS_COLLECTION_LIMITS.organisationSignals),
    identifierSignalsObserved: count,
    identifierSignalsRetained: count.max(BUSINESS_COLLECTION_LIMITS.identifierSignals),
    addressSignalsObserved: count,
    addressSignalsRetained: count.max(BUSINESS_COLLECTION_LIMITS.addressSignals),
    contactSignalsObserved: count,
    contactSignalsRetained: count.max(BUSINESS_COLLECTION_LIMITS.contactSignals),
    registryReferencesObserved: count,
    registryReferencesRetained: count.max(BUSINESS_COLLECTION_LIMITS.registryReferences),
    /** Sorted, comma-joined names from `businessCandidateSourceSchema`; never the label itself. */
    sources: bounded(120),
    truncated: z.boolean(),
  }),
  z.object({
    recordType: z.literal("legal_reference"),
    pageEvidenceId: reference,
    /** The locked link record of the same element: this stream never replaces the link evidence. */
    linkEvidenceId: reference,
    url: publicHttpUrlSchema,
    relation,
    /** Sorted, comma-joined exact terms from the locked legal indicator list. */
    matchedTerms: bounded(200),
    sources: bounded(120),
    exclusion: businessExclusionSchema.nullable(),
  }),
  z.object({
    recordType: z.literal("organisation_signal"),
    pageEvidenceId: reference,
    signal: businessOrganisationSignalSchema,
    /** Sorted, comma-joined vocabulary terms (legal form or label words), never a name. */
    matchedTerms: bounded(200),
    position,
    sources: bounded(120),
    exclusion: businessExclusionSchema.nullable(),
  }),
  z.object({
    recordType: z.literal("identifier_signal"),
    pageEvidenceId: reference,
    identifierType: businessIdentifierTypeSchema,
    countryPrefix: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .nullable(),
    /** Number of digits/letters observed, never their value: `IT00743110157` is just 11 digits. */
    tokenLength: count,
    /** Structural shape only; never a checksum, registry lookup or authenticity claim. */
    formatValid: z.boolean(),
    position,
    sources: bounded(120),
    exclusion: businessExclusionSchema.nullable(),
  }),
  z.object({
    recordType: z.literal("address_signal"),
    pageEvidenceId: reference,
    signal: businessAddressSignalSchema,
    /** Sorted, comma-joined component names of `businessAddressComponentSchema`. */
    components: bounded(120),
    position,
    sources: bounded(120),
    exclusion: businessExclusionSchema.nullable(),
  }),
  z.object({
    recordType: z.literal("contact_signal"),
    pageEvidenceId: reference,
    kind: businessContactKindSchema,
    format: businessContactFormatSchema,
    position,
    sources: bounded(120),
    exclusion: businessExclusionSchema.nullable(),
  }),
  z.object({
    recordType: z.literal("registry_reference"),
    pageEvidenceId: reference,
    linkEvidenceId: reference.nullable(),
    url: publicHttpUrlSchema.nullable(),
    relation: relation.nullable(),
    /** Sorted, comma-joined exact registry terms, never the surrounding text. */
    matchedTerms: bounded(200),
    sources: bounded(120),
    position,
    exclusion: businessExclusionSchema.nullable(),
  }),
]);

export const businessEvidenceSchema = observedEvidenceSchema.extend({
  collector: z.object({ id: z.literal("html-business"), version: z.literal("1.0.0") }),
  data: businessEvidenceDataSchema,
});

/**
 * Locked HTML and consent validation, unchanged, plus the additive business references.
 * The locked schemas skip every unknown collector, so this is the only place the business
 * stream is checked; no published catalog ever reads these records.
 */
export const businessCollectionEvidenceSchema = z
  .array(observedEvidenceSchema)
  .superRefine((evidence, context) => {
    const inherited = consentCollectionEvidenceSchema.safeParse(evidence);
    if (!inherited.success)
      for (const issue of inherited.error.issues)
        context.addIssue({ code: "custom", message: issue.message, path: [...issue.path] });
    const byId = new Map(evidence.map((item) => [item.id, item]));
    const htmlRecord = (item: (typeof evidence)[number], id: string, recordType: string) => {
      const target = byId.get(id);
      return (
        target !== undefined &&
        target.scanJobId === item.scanJobId &&
        target.collector.id === "html-static" &&
        target.data.recordType === recordType
      );
    };
    for (const item of evidence) {
      if (item.collector.id !== "html-business") continue;
      const parsed = businessEvidenceSchema.safeParse(item);
      if (!parsed.success) {
        context.addIssue({ code: "custom", message: "Invalid business evidence" });
        continue;
      }
      const data = parsed.data.data;
      if (!htmlRecord(item, data.pageEvidenceId, "page"))
        context.addIssue({ code: "custom", message: "Unknown page evidence reference" });
      if (data.recordType === "legal_reference" && !htmlRecord(item, data.linkEvidenceId, "link"))
        context.addIssue({ code: "custom", message: "Unknown link evidence reference" });
      if (data.recordType === "registry_reference" && data.linkEvidenceId !== null) {
        const linked = byId.get(data.linkEvidenceId);
        if (
          !htmlRecord(item, data.linkEvidenceId, "link") ||
          linked?.data.pageEvidenceId !== data.pageEvidenceId
        )
          context.addIssue({ code: "custom", message: "Unknown registry link reference" });
      }
    }
  });

/** Priority of the business index: collected page first, then internal, then external reference. */
export const BUSINESS_INDEX_PRIORITY = [
  "observed_on_page",
  "internal_reference",
  "external_reference",
] as const;
export const businessIndexOutcomeSchema = z.enum(BUSINESS_INDEX_PRIORITY);
export const businessIndexCategorySchema = z.enum([
  "legal_notice",
  "organisation",
  "identifier",
  "address",
  "contact",
  "registry",
]);
export const businessIndexCandidateSchema = z.object({
  outcome: businessIndexOutcomeSchema,
  /** True when every contributing record carried an exclusion: observed, never a certain fact. */
  excluded: z.boolean(),
  evidenceIds: z.array(reference),
  pageEvidenceIds: z.array(reference),
  linkEvidenceIds: z.array(reference),
  matchedTerms: z.array(bounded(200)),
  sources: z.array(bounded(120)),
  reasons: z.array(bounded(120)),
});
export const businessIndexCategoryResultSchema = z.object({
  category: businessIndexCategorySchema,
  /** `not_observed` never means absence: a partial collection states its own limitation. */
  status: z.enum(["observed", "referenced_only", "not_observed"]),
  preferred: businessIndexCandidateSchema.nullable(),
  /** Every alternative is kept with its own sources; none is discarded. */
  alternatives: z.array(businessIndexCandidateSchema),
});
export const businessEvidenceIndexSchema = z.object({
  categories: z.array(businessIndexCategoryResultSchema),
  /** True when any analyzed page or the truncated signal collection was incomplete. */
  coverageIncomplete: z.boolean(),
  limitations: z.array(bounded(120)),
  ignoredEvidenceCount: count,
});

export type BusinessAddressComponent = z.infer<typeof businessAddressComponentSchema>;
export type BusinessAddressSignal = z.infer<typeof businessAddressSignalSchema>;
export type BusinessCandidateSource = z.infer<typeof businessCandidateSourceSchema>;
export type BusinessContactFormat = z.infer<typeof businessContactFormatSchema>;
export type BusinessContactKind = z.infer<typeof businessContactKindSchema>;
export type BusinessEvidenceData = z.infer<typeof businessEvidenceDataSchema>;
export type BusinessEvidenceIndex = z.infer<typeof businessEvidenceIndexSchema>;
export type BusinessEvidence = z.infer<typeof businessEvidenceSchema>;
export type BusinessExclusion = z.infer<typeof businessExclusionSchema>;
export type BusinessIdentifierType = z.infer<typeof businessIdentifierTypeSchema>;
export type BusinessIndexCandidate = z.infer<typeof businessIndexCandidateSchema>;
export type BusinessIndexCategory = z.infer<typeof businessIndexCategorySchema>;
export type BusinessIndexCategoryResult = z.infer<typeof businessIndexCategoryResultSchema>;
export type BusinessIndexOutcome = z.infer<typeof businessIndexOutcomeSchema>;
export type BusinessOrganisationSignal = z.infer<typeof businessOrganisationSignalSchema>;
export type BusinessPageRole = z.infer<typeof businessPageRoleSchema>;
