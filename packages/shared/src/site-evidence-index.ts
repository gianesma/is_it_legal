import { z } from "zod";
import { documentCandidateSchema } from "./html.js";
import { publicHttpUrlSchema } from "./url.js";

const references = z.array(z.string().min(1).max(120));
export const siteDocumentCandidateSchema = z.object({
  url: publicHttpUrlSchema,
  relation: z.enum(["internal", "external"]),
  contentCollected: z.boolean(),
  analysis: z.enum(["complete", "partial", "not_observed"]),
  linkEvidenceIds: references,
  sourcePageEvidenceIds: references,
  pageEvidenceIds: references,
  evidenceIds: references,
  reasons: z.array(z.string().min(1).max(200)),
});
export const siteEvidenceCategorySchema = z.object({
  category: documentCandidateSchema,
  status: z.enum(["observed", "referenced_only", "not_observed"]),
  preferred: siteDocumentCandidateSchema.nullable(),
  alternatives: z.array(siteDocumentCandidateSchema),
});
export const siteEvidenceIndexSchema = z
  .object({
    categories: z.array(siteEvidenceCategorySchema),
    limitations: z.array(z.string()),
    ignoredEvidenceCount: z.number().int().nonnegative(),
  })
  .refine(
    (value) =>
      new Set(value.categories.map((item) => item.category)).size === 5 &&
      value.categories.length === 5,
    "Exactly one entry per document category required",
  );
export type SiteDocumentCandidate = z.infer<typeof siteDocumentCandidateSchema>;
export type SiteEvidenceCategory = z.infer<typeof siteEvidenceCategorySchema>;
export type SiteEvidenceIndex = z.infer<typeof siteEvidenceIndexSchema>;
