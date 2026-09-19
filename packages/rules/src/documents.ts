import {
  htmlCollectionEvidenceSchema,
  htmlEvidenceSchema,
  siteEvidenceIndexSchema,
} from "@site-compliance/shared";
import type {
  CatalogRule,
  HtmlEvidence,
  ObservedEvidence,
  SiteEvidenceIndex,
} from "@site-compliance/shared";
import { defineCatalog, technicalCatalog } from "./catalog.js";
import { evaluateCatalog } from "./engine.js";
import type { AutomaticDecision } from "./index.js";
import { immutable } from "./immutable.js";
import { evaluatePrivacyDiscovery, evaluateFormPrivacy } from "./document-evaluation.js";

export const DOCUMENT_CATALOG_VERSION = "1.1.0";
export const DOCUMENT_SOURCE_REVIEW_DATE = "2026-09-19";

export const documentRuleMetadata: readonly CatalogRule[] = immutable(
  (["EU", "GB"] as const).flatMap((region) =>
    (["privacy-discovery", "contact-privacy-access"] as const).map((check): CatalogRule => ({
      id: `document.${region.toLowerCase()}.${check}`,
      version: "1.0.0",
      title:
        check === "privacy-discovery"
          ? "Reperibilità di una candidata informativa privacy"
          : "Riferimento privacy nella pagina di un possibile modulo di contatto",
      description:
        "Baseline documentale statica: valuta soltanto condizioni tecniche osservabili, non adeguatezza giuridica o completezza del documento.",
      category: "documentary_baseline",
      status: "active",
      jurisdiction:
        region === "EU"
          ? { code: "EU", kind: "supranational", name: "Unione europea (UE27)" }
          : { code: "GB", kind: "country", name: "Regno Unito (GB)" },
      scope: {
        kind: "geographic",
        basis: "either",
        countries: region === "GB" ? ["GB"] : [],
        groups: region === "EU" ? ["EU"] : [],
      },
      normativeSources: [
        {
          kind: region === "EU" ? "regulation" : "regulator_guidance",
          title: region === "EU" ? "Regolamento (UE) 2016/679" : "ICO: Right to be informed",
          url:
            region === "EU"
              ? "https://eur-lex.europa.eu/eli/reg/2016/679/oj"
              : "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/",
          reference:
            region === "EU"
              ? "Articoli 12 e 13: trasparenza e informazioni alla raccolta; solo reperibilità tecnica, non verifica integrale degli articoli."
              : "Right to be informed: accessibilità delle informazioni e momento della raccolta; guida soggetta a revisione, non verifica integrale della disciplina britannica.",
          retrievedAt: "2026-09-19T00:00:00Z",
          reviewedOn: DOCUMENT_SOURCE_REVIEW_DATE,
        },
      ],
      validFrom: "2026-09-19",
      checkMode: "automatic",
      requiredEvidenceKinds: ["other"],
      requiredData:
        check === "privacy-discovery"
          ? ["html-static@1.0.0: page, link, scan", "buildSiteEvidenceIndex: privacy"]
          : ["html-static@1.0.0: page, form, field, link, scan", "buildSiteEvidenceIndex: privacy"],
      applicabilityNotes:
        "Selezione da sede o mercati dichiarati UE27/GB; worldwide espande solo gli ambiti supportati. Non determina l'applicabilità giuridica al trattamento concreto.",
      limitations:
        "Solo pagine statiche raccolte. Candidato non significa documento giuridicamente adeguato. Nessuna verifica di contenuto, consenso, base giuridica, cookie o banner. ICO può aggiornare la guida.",
      suggestedCorrection:
        "Verificare manualmente la reperibilità delle informazioni privacy e renderle facilmente accessibili nelle pagine pertinenti; revisionare separatamente contenuto e disciplina applicabile.",
      defaultRisk: "low",
    })),
  ),
);

/** A derived internal view, built once by scanner-core; never supplied by a public client. */
export function evaluateDocumentCatalog(
  input: Parameters<typeof evaluateCatalog>[0],
  suppliedIndex: SiteEvidenceIndex,
) {
  const index = immutable(siteEvidenceIndexSchema.parse(suppliedIndex));
  const catalog = defineCatalog({
    version: DOCUMENT_CATALOG_VERSION,
    rules: [
      ...technicalCatalog.rules,
      ...documentRuleMetadata.map((metadata) => ({
        metadata,
        evaluate: (evidence: readonly ObservedEvidence[]): AutomaticDecision => {
          const parsed = htmlCollectionEvidenceSchema.safeParse(evidence);
          const ids = new Set(evidence.map((item) => item.id));
          const candidates = index.categories.flatMap((category) => [
            ...(category.preferred ? [category.preferred] : []),
            ...category.alternatives,
          ]);
          if (
            !parsed.success ||
            index.ignoredEvidenceCount ||
            index.limitations.length ||
            candidates.some((candidate) =>
              [
                ...candidate.evidenceIds,
                ...candidate.linkEvidenceIds,
                ...candidate.pageEvidenceIds,
                ...candidate.sourcePageEvidenceIds,
              ].some((id) => !ids.has(id)),
            )
          )
            return {
              outcome: "inconclusive",
              risk: null,
              confidence: "low",
              evidenceIds: [],
              rationale:
                "Le evidenze documentali o i loro riferimenti sono incompleti o incoerenti; è necessaria una revisione manuale.",
              requiresHumanReview: true,
            };
          const html: HtmlEvidence[] = [];
          for (const item of parsed.data) {
            if (item.collector.id !== "html-static") continue;
            if (item.collectionMethod !== "automatic")
              return {
                outcome: "inconclusive",
                risk: null,
                confidence: "low",
                evidenceIds: [item.id],
                rationale: "La provenienza automatica delle evidenze HTML non è disponibile.",
                requiresHumanReview: true,
              };
            html.push(htmlEvidenceSchema.parse(item));
          }
          return metadata.id.endsWith("privacy-discovery")
            ? evaluatePrivacyDiscovery(evidence, html, index)
            : evaluateFormPrivacy(evidence, html, index);
        },
      })),
    ],
  });
  return evaluateCatalog(input, catalog);
}
