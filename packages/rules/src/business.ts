import {
  businessEvidenceIndexSchema,
  htmlCollectionEvidenceSchema,
  htmlEvidenceSchema,
  siteEvidenceIndexSchema,
} from "@site-compliance/shared";
import type {
  BusinessEvidenceIndex,
  CatalogRule,
  HtmlEvidence,
  ObservedEvidence,
  SiteEvidenceIndex,
} from "@site-compliance/shared";
import { defineCatalog, technicalCatalog } from "./catalog.js";
import type { RuleDefinition } from "./catalog.js";
import { evaluateCatalog } from "./engine.js";
import type { AutomaticDecision, EvaluationContext } from "./index.js";
import { immutable } from "./immutable.js";
import { documentRuleMetadata } from "./documents.js";
import { evaluatePrivacyDiscovery, evaluateFormPrivacy } from "./document-evaluation.js";
import { consentRuleMetadata } from "./consent.js";
import {
  evaluateConsentInterfaceReview,
  evaluateCookiePolicyFindability,
} from "./consent-evaluation.js";
import {
  evaluateCorporateIndicatorsReview,
  evaluateCorporateInfoFindability,
} from "./business-evaluation.js";

export const BUSINESS_CATALOG_VERSION = "1.3.0";
export const BUSINESS_SOURCE_REVIEW_DATE = "2026-09-21";

/**
 * Only verifiable official texts, with the limited scope of the sources stated verbatim:
 * Directive 2000/31/EC Article 5 covers information society service providers, not every site
 * owner, and its national transposition varies by member state and is never resolved
 * automatically. The technical interpretation lives in description, limitations and rationales;
 * no source is consulted at runtime and no obligation is invented.
 */
function businessSources(
  region: "EU" | "GB",
  check: "corporate-info-findability" | "corporate-indicators-review",
): CatalogRule["normativeSources"] {
  const retrievedAt = "2026-09-21T00:00:00Z";
  if (region === "EU")
    return [
      {
        kind: "regulation",
        title: "Direttiva 2000/31/CE (commercio elettronico)",
        url: "https://eur-lex.europa.eu/eli/dir/2000/31/oj",
        reference:
          check === "corporate-info-findability"
            ? "Articolo 5(1): informazioni generali per i prestatori di servizi della società dell'informazione; ambito limitato ai prestatori di servizi, non a ogni titolare di sito. Il recepimento nazionale varia per Stato membro e non è determinato automaticamente: revisione legale necessaria."
            : "Articolo 5(1), lettere da (a) a (g): nome, indirizzo, recapiti e dati di registro ove applicabili, per i soli prestatori di servizi della società dell'informazione; nessun campo è dichiarato sempre obbligatorio da questa baseline e nessuna verifica integrale è eseguita.",
        retrievedAt,
        reviewedOn: BUSINESS_SOURCE_REVIEW_DATE,
      },
    ];
  return [
    {
      kind: "regulation",
      title: "The Electronic Commerce (EC Directive) Regulations 2002",
      url: "https://www.legislation.gov.uk/uksi/2002/2013/contents",
      reference:
        check === "corporate-info-findability"
          ? "Regulation 6: informazioni generali per chi fornisce servizi della società dell'informazione; recepimento britannico dell'articolo 5 della direttiva, con lo stesso ambito limitato ai prestatori di servizi. Nessuna verifica integrale è eseguita."
          : "Regulation 6: contenuto delle informazioni generali ove applicabili, per i soli prestatori di servizi della società dell'informazione; nessun campo è dichiarato sempre obbligatorio da questa baseline e nessuna verifica integrale è eseguita.",
      retrievedAt,
      reviewedOn: BUSINESS_SOURCE_REVIEW_DATE,
    },
  ];
}

/**
 * Four rules (two checks per market). The catalog schema (locked) limits categories to the
 * technical and documentary baselines: the business rules reuse `documentary_baseline` because
 * their sources are official legal texts, never invented technical references.
 */
export const businessRuleMetadata: readonly CatalogRule[] = immutable(
  (["EU", "GB"] as const).flatMap((region) =>
    (["corporate-info-findability", "corporate-indicators-review"] as const).map(
      (check): CatalogRule => ({
        id: `business.${region.toLowerCase()}.${check}`,
        version: "1.0.0",
        title:
          check === "corporate-info-findability"
            ? "Reperibilità tecnica di una pagina con informazioni aziendali"
            : "Revisione manuale degli indicatori aziendali osservati",
        description:
          "Baseline statica prudente sul flusso html-business: solo presenza, categoria, formato e provenienza redatta. Interpretazione tecnica: nessuna verifica di identità, autenticità, titolarità o conformità, nessun lookup di registri e nessun campo dichiarato sempre obbligatorio.",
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
        normativeSources: businessSources(region, check),
        validFrom: "2026-09-21",
        checkMode: "automatic",
        requiredEvidenceKinds: ["company_details"],
        requiredData: [
          "html-business@1.0.0: business_page, legal_reference, organisation_signal, identifier_signal, address_signal, contact_signal, registry_reference",
          "html-static@1.0.0: page, link, scan",
          "buildBusinessEvidenceIndex: all categories",
        ],
        applicabilityNotes:
          "La sede UE/GB può rendere pertinente la baseline; il solo mercato destinatario o worldwide non dimostra stabilimento, forma giuridica o natura commerciale e produce revisione manuale, non applicabilità certa. Tipo di operatore, forma societaria e attività restano sconosciuti.",
        limitations:
          "Solo markup statico raccolto. Placeholder, copyright e riferimenti d'ordine non contano come prova; nessun singolo VAT ID, indirizzo, email o riferimento a registro prova conformità; lookup e autenticità dei registri restano fuori ambito; nessun valore è conservato.",
        suggestedCorrection:
          check === "corporate-info-findability"
            ? "Verificare manualmente che le informazioni aziendali siano reperibili e facilmente accessibili; revisionare separatamente completezza, autenticità e titolarità."
            : "Verificare manualmente gli indicatori aziendali osservati e la disciplina applicabile alla sede reale, prima di qualsiasi conclusione.",
        defaultRisk: "low",
      }),
    ),
  ),
);

/**
 * Byte-identical replay of the locked documentary evaluator closures. The 1.1.0 catalog keeps
 * its own pinned copy; these duplicates are guarded by the subset-equality tests against drift.
 */
function documentaryDefinition(metadata: CatalogRule, index: SiteEvidenceIndex): RuleDefinition {
  return {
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
  };
}

/** Byte-identical replay of the additive consent evaluator closures, guarded by the same tests. */
function consentDefinition(metadata: CatalogRule, index: SiteEvidenceIndex): RuleDefinition {
  return {
    metadata,
    evaluate: (evidence: readonly ObservedEvidence[]): AutomaticDecision =>
      metadata.id.endsWith("cookie-policy-findability")
        ? evaluateCookiePolicyFindability(evidence, index)
        : evaluateConsentInterfaceReview(evidence),
  };
}

/**
 * Additive catalog 1.3.0: technical + documentary + consent + business rules. The 1.0.0/1.1.0/
 * 1.2.0 catalogs and their publications are untouched; explicit replay stays on the pinned
 * scanner-core entry and keeps ignoring the additive streams.
 */
export function evaluateBusinessCatalog(
  input: Parameters<typeof evaluateCatalog>[0],
  suppliedIndex: SiteEvidenceIndex,
  suppliedBusinessIndex: BusinessEvidenceIndex,
) {
  const index = immutable(siteEvidenceIndexSchema.parse(suppliedIndex));
  const businessIndex = immutable(businessEvidenceIndexSchema.parse(suppliedBusinessIndex));
  const catalog = defineCatalog({
    version: BUSINESS_CATALOG_VERSION,
    rules: [
      ...technicalCatalog.rules,
      ...documentRuleMetadata.map((metadata) => documentaryDefinition(metadata, index)),
      ...consentRuleMetadata.map((metadata) => consentDefinition(metadata, index)),
      ...businessRuleMetadata.map((metadata): RuleDefinition => {
        const region = metadata.jurisdiction.code === "GB" ? "GB" : "EU";
        return {
          metadata,
          evaluate: (evidence: readonly ObservedEvidence[], context: EvaluationContext) =>
            metadata.id.endsWith("corporate-info-findability")
              ? evaluateCorporateInfoFindability(evidence, context, businessIndex, region)
              : evaluateCorporateIndicatorsReview(evidence, context, businessIndex, region),
        };
      }),
    ],
  });
  return evaluateCatalog(input, catalog);
}
