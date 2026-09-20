import { z } from "zod";
import { observedEvidenceSchema } from "./domain.js";
import type { ObservedEvidence } from "./domain.js";
import { htmlCollectionEvidenceSchema, HTML_COLLECTION_LIMITS } from "./html.js";
import { publicHttpUrlSchema } from "./url.js";

/** Bounds of the additive consent stream; every one of them is reported, never silently applied. */
export const CONSENT_COLLECTION_LIMITS = Object.freeze({
  cookieCandidates: 200,
  containerScan: 200,
  containers: 10,
  controlsPerContainer: 20,
  standaloneActions: 20,
  signals: 24,
  tokens: 8,
  cmpHints: 30,
});

const count = z.number().int().nonnegative();
const reference = z.string().min(1).max(120);
const bounded = (max: number) => z.string().max(max);
const relation = z.enum(["internal", "external"]);
const pageReference = { pageEvidenceId: reference };

export const consentActionSchema = z.enum(["accept", "reject", "preferences", "close"]);
export const consentCandidateSourceSchema = z.enum([
  "text",
  "aria_label",
  "title",
  "image_alt",
  "href_path",
]);
export const consentContainerElementSchema = z.enum([
  "article",
  "aside",
  "dialog",
  "div",
  "footer",
  "form",
  "header",
  "nav",
  "section",
  "span",
  "other",
]);
export const consentActionElementSchema = z.enum([
  "a",
  "button",
  "input",
  "select",
  "textarea",
  "other",
]);
export const consentHintElementSchema = z.enum(["script", "iframe", "link"]);

/**
 * Scalar payloads of the additive consent stream. Observations only: an observed container,
 * an observed choice or an observed accept/reject pair is neither valid consent nor a violation,
 * and a static absence proves nothing about the real page.
 */
export const consentEvidenceDataSchema = z.discriminatedUnion("recordType", [
  z.object({
    recordType: z.literal("consent_page"),
    ...pageReference,
    candidatesObserved: count,
    candidatesRetained: count.max(CONSENT_COLLECTION_LIMITS.cookieCandidates),
    containersObserved: count,
    containersRetained: count.max(CONSENT_COLLECTION_LIMITS.containers),
    standaloneObserved: count,
    standaloneRetained: count.max(CONSENT_COLLECTION_LIMITS.standaloneActions),
    cmpHintsObserved: count,
    cmpHintsRetained: count.max(CONSENT_COLLECTION_LIMITS.cmpHints),
    truncated: z.boolean(),
  }),
  z.object({
    recordType: z.literal("cookie_policy_candidate"),
    ...pageReference,
    /** The locked link record of the same element: this stream never replaces the link evidence. */
    linkEvidenceId: reference,
    url: publicHttpUrlSchema,
    relation,
    candidate: z.literal("cookie"),
    matchedTerms: bounded(200),
    /** Sorted, comma-joined names from `consentCandidateSourceSchema`; never the label itself. */
    sources: bounded(120),
    exclusion: bounded(80).nullable(),
  }),
  z.object({
    recordType: z.literal("consent_container"),
    ...pageReference,
    element: consentContainerElementSchema,
    visible: z.boolean(),
    signals: bounded(CONSENT_COLLECTION_LIMITS.signals * 32),
    actions: bounded(80),
    controlsObserved: count,
    controlsRetained: count.max(CONSENT_COLLECTION_LIMITS.controlsPerContainer),
    hasCheckbox: z.boolean(),
    truncated: z.boolean(),
  }),
  z.object({
    recordType: z.literal("consent_action"),
    ...pageReference,
    containerEvidenceId: reference.nullable(),
    action: consentActionSchema,
    element: consentActionElementSchema,
    label: bounded(HTML_COLLECTION_LIMITS.anchorText),
    labelTruncated: z.boolean(),
    matchedTerms: bounded(200),
    relation: relation.nullable(),
  }),
  z.object({
    recordType: z.literal("cmp_hint"),
    ...pageReference,
    resourceEvidenceId: reference,
    element: consentHintElementSchema,
    relation: relation.nullable(),
    inline: z.boolean(),
    tokens: bounded(80),
  }),
]);

export const consentEvidenceSchema = observedEvidenceSchema.extend({
  collector: z.object({ id: z.literal("html-consent"), version: z.literal("1.0.0") }),
  data: consentEvidenceDataSchema,
});

/**
 * Locked HTML validation, unchanged, plus the additive consent references. The locked schema
 * skips every non `html-static` record, so this is the only place the consent stream is checked.
 */
export const consentCollectionEvidenceSchema = z
  .array(observedEvidenceSchema)
  .superRefine((evidence, context) => {
    const locked = htmlCollectionEvidenceSchema.safeParse(evidence);
    if (!locked.success)
      for (const issue of locked.error.issues)
        context.addIssue({ code: "custom", message: issue.message, path: [...issue.path] });
    const byId = new Map(evidence.map((item) => [item.id, item]));
    const sameJob = (item: (typeof evidence)[number], target: ObservedEvidence | undefined) =>
      target !== undefined && target.scanJobId === item.scanJobId;
    const htmlRecord = (item: (typeof evidence)[number], id: string, recordType: string) => {
      const target = byId.get(id);
      return (
        sameJob(item, target) &&
        target?.collector.id === "html-static" &&
        target.data.recordType === recordType
      );
    };
    const consentRecord = (item: (typeof evidence)[number], id: string, recordType: string) => {
      const target = byId.get(id);
      if (!sameJob(item, target) || target?.collector.id !== "html-consent") return false;
      const parsed = consentEvidenceSchema.safeParse(target);
      return parsed.success && parsed.data.data.recordType === recordType;
    };
    for (const item of evidence) {
      if (item.collector.id !== "html-consent") continue;
      const parsed = consentEvidenceSchema.safeParse(item);
      if (!parsed.success) {
        context.addIssue({ code: "custom", message: "Invalid consent evidence" });
        continue;
      }
      const data = parsed.data.data;
      if (!htmlRecord(item, data.pageEvidenceId, "page"))
        context.addIssue({ code: "custom", message: "Unknown page evidence reference" });
      if (
        data.recordType === "cookie_policy_candidate" &&
        !htmlRecord(item, data.linkEvidenceId, "link")
      )
        context.addIssue({ code: "custom", message: "Unknown link evidence reference" });
      if (data.recordType === "cmp_hint" && !htmlRecord(item, data.resourceEvidenceId, "resource"))
        context.addIssue({ code: "custom", message: "Unknown resource evidence reference" });
      if (
        data.recordType === "consent_action" &&
        data.containerEvidenceId !== null &&
        !consentRecord(item, data.containerEvidenceId, "consent_container")
      )
        context.addIssue({ code: "custom", message: "Unknown container evidence reference" });
    }
  });

export type ConsentAction = z.infer<typeof consentActionSchema>;
export type ConsentCandidateSource = z.infer<typeof consentCandidateSourceSchema>;
export type ConsentEvidenceData = z.infer<typeof consentEvidenceDataSchema>;
export type ConsentEvidence = z.infer<typeof consentEvidenceSchema>;
