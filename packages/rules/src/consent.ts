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
import type { RuleDefinition } from "./catalog.js";
import { evaluateCatalog } from "./engine.js";
import type { AutomaticDecision } from "./index.js";
import { immutable } from "./immutable.js";
import { documentRuleMetadata } from "./documents.js";
import { evaluatePrivacyDiscovery, evaluateFormPrivacy } from "./document-evaluation.js";
import {
  evaluateConsentInterfaceReview,
  evaluateCookiePolicyFindability,
} from "./consent-evaluation.js";

export const CONSENT_CATALOG_VERSION = "1.2.0";
export const CONSENT_SOURCE_REVIEW_DATE = "2026-09-20";

/**
 * Only verifiable official sources, with norm and guidance separated; the technical
 * interpretation lives in the rule description, limitations and evaluator rationales. No source
 * is consulted at runtime and no obligation is invented: guidance references explicitly state
 * they are living documents and the rules remain a static technical baseline with legal review.
 */
function consentSources(
  region: "EU" | "GB",
  check: "cookie-policy-findability" | "consent-interface-review",
): CatalogRule["normativeSources"] {
  const retrievedAt = "2026-09-20T00:00:00Z";
  if (region === "EU")
    return [
      {
        kind: "regulation",
        title: "Regolamento (UE) 2016/679",
        url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
        reference:
          check === "cookie-policy-findability"
            ? "Articoli 12 e 13: informazione trasparente e facilmente accessibile; solo reperibilità tecnica statica, non verifica integrale degli articoli."
            : "Articoli 4(11) e 7: condizioni del consenso; il markup statico non dimostra un consenso valido.",
        retrievedAt,
        reviewedOn: CONSENT_SOURCE_REVIEW_DATE,
      },
      {
        kind: "regulation",
        title: "Direttiva 2002/58/CE (ePrivacy), modificata dalla 2009/136/CE",
        url: "https://eur-lex.europa.eu/eli/dir/2002/58/oj",
        reference:
          check === "cookie-policy-findability"
            ? "Articolo 5(3): informativa come prerequisito di un consenso informato; non osservabile staticamente."
            : "Articolo 5(3): consenso per archiviazione e accesso nel terminale; questa raccolta non osserva traffico né cookie.",
        retrievedAt,
        reviewedOn: CONSENT_SOURCE_REVIEW_DATE,
      },
      {
        kind: "regulator_guidance",
        title: "EDPB: Guidelines 05/2020 on consent under Regulation 2016/679",
        url: "https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-052020-consent-under-regulation-2016679_en",
        reference:
          "Guida sul consenso: trasparenza e libera scelta. Documento vivente, soggetto ad aggiornamenti e non verificato integralmente; nessun esito automatico è derivato dalla guida.",
        retrievedAt,
        reviewedOn: CONSENT_SOURCE_REVIEW_DATE,
      },
    ];
  return [
    {
      kind: "regulation",
      title: "Privacy and Electronic Communications (EC Directive) Regulations 2003",
      url: "https://www.legislation.gov.uk/uksi/2003/2426/contents",
      reference:
        check === "cookie-policy-findability"
          ? "Regulation 6: informazione chiara e completa su archiviazione e accesso; solo baseline tecnica statica."
          : "Regulation 6: consenso per archiviazione e accesso; il markup statico non dimostra un consenso valido.",
      retrievedAt,
      reviewedOn: CONSENT_SOURCE_REVIEW_DATE,
    },
    {
      kind: "regulator_guidance",
      title: "ICO: Cookies and similar technologies",
      url: "https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guide-to-pecr/cookies-and-similar-technologies/",
      reference:
        "Guida sulle modalità di consenso e informativa. Documento vivente, soggetto ad aggiornamenti e non verificato integralmente; nessun esito automatico è derivato dalla guida.",
      retrievedAt,
      reviewedOn: CONSENT_SOURCE_REVIEW_DATE,
    },
  ];
}

/**
 * Four rules (two checks per market). The catalog schema (locked) limits categories to the
 * technical and documentary baselines: the consent rules reuse `documentary_baseline` because
 * their sources are regulation and regulator guidance, never invented technical references.
 */
export const consentRuleMetadata: readonly CatalogRule[] = immutable(
  (["EU", "GB"] as const).flatMap((region) =>
    (["cookie-policy-findability", "consent-interface-review"] as const).map(
      (check): CatalogRule => ({
        id: `consent.${region.toLowerCase()}.${check}`,
        version: "1.0.0",
        title:
          check === "cookie-policy-findability"
            ? "Reperibilità tecnica della Cookie Policy"
            : "Revisione manuale dell'interfaccia di consenso statica",
        description:
          "Baseline statica prudente sul flusso html-consent: solo markup raccolto, nessuna esecuzione JavaScript, interpretazione CSS, lettura di cookie o osservazione di traffico. Interpretazione tecnica: nessuna conclusione di conformità o validità del consenso.",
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
        normativeSources: consentSources(region, check),
        validFrom: "2026-09-20",
        checkMode: "automatic",
        requiredEvidenceKinds: ["other"],
        requiredData: [
          "html-consent@1.0.0: consent_page, cookie_policy_candidate, consent_container, consent_action, cmp_hint",
          "html-static@1.0.0: page, link, scan",
          "buildSiteEvidenceIndex: cookie",
        ],
        applicabilityNotes:
          "Selezione da sede o mercati dichiarati UE27/GB; worldwide espande solo gli ambiti supportati mantenendo l'avviso di revisione. Non determina l'applicabilità giuridica al trattamento concreto.",
        limitations:
          "Solo markup statico raccolto. Un banner osservato non è conforme; una coppia accetta/rifiuta non dimostra un consenso valido; un'assenza statica non prova un'assenza reale; mancano JavaScript, CSS, traffico e Set-Cookie. Nessuna lettura di script inline, valori di cookie o nomi di fornitori.",
        suggestedCorrection:
          check === "cookie-policy-findability"
            ? "Verificare manualmente che una Cookie Policy sia reperibile e facilmente accessibile; revisionare separatamente contenuto e disciplina applicabile."
            : "Verificare manualmente l'interfaccia di consenso reale, inclusa l'esecuzione JavaScript, l'equivalenza tra accetta e rifiuta e le finalità dichiarate, prima di qualsiasi conclusione.",
        defaultRisk: "low",
      }),
    ),
  ),
);

/**
 * Byte-identical replay of the locked documentary evaluator closures. The 1.1.0 catalog keeps
 * its own pinned copy; this duplicate is guarded by the subset-equality tests against drift.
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

/**
 * Additive catalog 1.2.0: technical + documentary + consent rules. The 1.0.0/1.1.0 catalogs and
 * their publications are untouched; explicit replay stays on the pinned scanner-core entry and
 * keeps ignoring the html-consent stream.
 */
export function evaluateConsentCatalog(
  input: Parameters<typeof evaluateCatalog>[0],
  suppliedIndex: SiteEvidenceIndex,
) {
  const index = immutable(siteEvidenceIndexSchema.parse(suppliedIndex));
  const catalog = defineCatalog({
    version: CONSENT_CATALOG_VERSION,
    rules: [
      ...technicalCatalog.rules,
      ...documentRuleMetadata.map((metadata) => documentaryDefinition(metadata, index)),
      ...consentRuleMetadata.map((metadata): RuleDefinition => ({
        metadata,
        evaluate: (evidence) =>
          metadata.id.endsWith("cookie-policy-findability")
            ? evaluateCookiePolicyFindability(evidence, index)
            : evaluateConsentInterfaceReview(evidence),
      })),
    ],
  });
  return evaluateCatalog(input, catalog);
}
