import { z } from "zod";
import { observedEvidenceSchema } from "./domain.js";
import { publicHttpUrlSchema } from "./url.js";

export const HTML_COLLECTION_LIMITS = Object.freeze({
  title: 160,
  anchorText: 160,
  label: 160,
  snippet: 200,
  links: 200,
  forms: 20,
  fieldsPerForm: 50,
  resources: 100,
  companyIndicators: 30,
  queuedUrls: 500,
  parserNodes: 20_000,
  parserDepth: 256,
});
export const documentCandidateSchema = z.enum(["privacy", "cookie", "legal", "terms", "contact"]);
const count = z.number().int().nonnegative();
const reference = z.string().min(1).max(120);
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const bounded = (max: number) => z.string().max(max);
const relation = z.enum(["internal", "external"]);
const pageReference = { pageEvidenceId: reference };

/** Specialized scalar payloads of ObservedEvidence, not a parallel evidence/report model. */
export const htmlEvidenceDataSchema = z.discriminatedUnion("recordType", [
  z.object({
    recordType: z.literal("page"),
    transportEvidenceId: reference.nullable(),
    requestedUrl: publicHttpUrlSchema,
    finalUrl: publicHttpUrlSchema.nullable(),
    origin: publicHttpUrlSchema.nullable(),
    statusCode: z.number().int().min(100).max(599).nullable(),
    contentType: bounded(100).nullable(),
    charset: bounded(40).nullable(),
    bytesRead: count,
    bodySha256: hash.nullable(),
    title: bounded(HTML_COLLECTION_LIMITS.title),
    titleTruncated: z.boolean(),
    language: bounded(35).nullable(),
    analysisStatus: z.enum(["complete", "partial", "not_analyzable", "error"]),
    reason: bounded(80).nullable(),
    parseErrors: count,
    linksObserved: count,
    linksRetained: count.max(HTML_COLLECTION_LIMITS.links),
    formsObserved: count,
    formsRetained: count.max(HTML_COLLECTION_LIMITS.forms),
    resourcesObserved: count,
    resourcesRetained: count.max(HTML_COLLECTION_LIMITS.resources),
    indicatorsObserved: count,
    indicatorsRetained: count.max(HTML_COLLECTION_LIMITS.companyIndicators),
    truncated: z.boolean(),
    baseIgnored: z.boolean(),
  }),
  z.object({
    recordType: z.literal("link"),
    ...pageReference,
    url: publicHttpUrlSchema,
    relation,
    text: bounded(HTML_COLLECTION_LIMITS.anchorText),
    textTruncated: z.boolean(),
    rel: bounded(100),
    candidate: documentCandidateSchema.nullable(),
    matchedTerms: bounded(200),
    eligible: z.boolean(),
    exclusion: bounded(80).nullable(),
  }),
  z.object({
    recordType: z.literal("form"),
    ...pageReference,
    method: z.enum(["get", "post", "dialog", "other"]),
    action: publicHttpUrlSchema.nullable(),
    relation: relation.nullable(),
    fieldsObserved: count,
    fieldsRetained: count.max(HTML_COLLECTION_LIMITS.fieldsPerForm),
    hiddenFields: count,
    hasPassword: z.boolean(),
    hasFile: z.boolean(),
    snippet: bounded(HTML_COLLECTION_LIMITS.snippet),
    snippetTruncated: z.boolean(),
    truncated: z.boolean(),
    nearbyPolicyLinkIds: bounded(4000),
  }),
  z.object({
    recordType: z.literal("field"),
    ...pageReference,
    formEvidenceId: reference,
    fieldType: bounded(40),
    name: bounded(64).nullable(),
    required: z.boolean(),
    checkbox: z.boolean(),
    label: bounded(HTML_COLLECTION_LIMITS.label),
    labelTruncated: z.boolean(),
    labelAssociation: z.enum(["explicit", "wrapping", "none", "ambiguous"]),
  }),
  z.object({
    recordType: z.literal("company_indicator"),
    ...pageReference,
    indicator: bounded(50),
    position: z.enum(["header", "footer", "main", "body"]),
    valueMasked: z.literal("[not_collected]"),
    context: bounded(HTML_COLLECTION_LIMITS.snippet),
  }),
  z.object({
    recordType: z.literal("resource"),
    ...pageReference,
    element: z.enum(["script", "iframe", "img", "link", "source", "video", "audio"]),
    url: publicHttpUrlSchema.nullable(),
    host: bounded(253).nullable(),
    relation: relation.nullable(),
    inline: z.boolean(),
    bytes: count.nullable(),
    sha256: hash.nullable(),
  }),
  z.object({
    recordType: z.literal("scan"),
    origin: publicHttpUrlSchema.nullable(),
    pagesAttempted: count.max(10),
    pagesObserved: count.max(10),
    pendingUrls: count,
    queueTruncated: z.boolean(),
    status: z.enum(["complete", "partial"]),
    reason: bounded(80).nullable(),
  }),
]);
export const htmlEvidenceSchema = observedEvidenceSchema.extend({
  collector: z.object({ id: z.literal("html-static"), version: z.literal("1.0.0") }),
  data: htmlEvidenceDataSchema,
});
export type HtmlEvidenceData = z.infer<typeof htmlEvidenceDataSchema>;
export type HtmlEvidence = z.infer<typeof htmlEvidenceSchema>;
export type DocumentCandidate = z.infer<typeof documentCandidateSchema>;

/** Validate specialized references without changing legacy ObservedEvidence or report semantics. */
export const htmlCollectionEvidenceSchema = z
  .array(observedEvidenceSchema)
  .superRefine((evidence, context) => {
    const byId = new Map(evidence.map((item) => [item.id, item]));
    if (byId.size !== evidence.length)
      context.addIssue({ code: "custom", message: "Duplicate evidence identifiers" });
    for (const item of evidence) {
      if (item.collector.id !== "html-static") continue;
      const parsed = htmlEvidenceSchema.safeParse(item);
      if (!parsed.success) {
        context.addIssue({ code: "custom", message: "Invalid HTML evidence" });
        continue;
      }
      const data = parsed.data.data;
      const referenceExists = (id: string, kind: "transport" | "page" | "form" | "link") => {
        const target = byId.get(id);
        return (
          target?.scanJobId === item.scanJobId &&
          (kind === "transport"
            ? target.kind === "transport"
            : target.collector.id === "html-static" && target.data.recordType === kind)
        );
      };
      if (
        data.recordType === "page" &&
        data.transportEvidenceId &&
        !referenceExists(data.transportEvidenceId, "transport")
      )
        context.addIssue({ code: "custom", message: "Unknown transport evidence reference" });
      if ("pageEvidenceId" in data && !referenceExists(data.pageEvidenceId, "page"))
        context.addIssue({ code: "custom", message: "Unknown page evidence reference" });
      if (
        data.recordType === "field" &&
        (!referenceExists(data.formEvidenceId, "form") ||
          byId.get(data.formEvidenceId)?.data.pageEvidenceId !== data.pageEvidenceId)
      )
        context.addIssue({ code: "custom", message: "Unknown form evidence reference" });
      if (
        data.recordType === "form" &&
        data.nearbyPolicyLinkIds &&
        data.nearbyPolicyLinkIds
          .split(",")
          .some(
            (id) =>
              !referenceExists(id, "link") ||
              byId.get(id)?.data.pageEvidenceId !== data.pageEvidenceId,
          )
      )
        context.addIssue({ code: "custom", message: "Unknown nearby link reference" });
    }
  });
