import {
  businessEvidenceIndexSchema,
  contactFormEvidenceIndexSchema,
  htmlCollectionEvidenceSchema,
  htmlEvidenceSchema,
  siteEvidenceIndexSchema,
} from "@site-compliance/shared";
import type {
  BusinessEvidenceIndex,
  CatalogRule,
  ContactEvidenceIndex,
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
import { businessRuleMetadata } from "./business.js";
import {
  evaluateCorporateIndicatorsReview,
  evaluateCorporateInfoFindability,
} from "./business-evaluation.js";
import {
  evaluateContactMarketingReview,
  evaluateContactPrivacyFindability,
  evaluateContactSendConfiguration,
} from "./contact-form-evaluation.js";

export const CONTACT_FORM_CATALOG_VERSION = "1.4.0";
export const CONTACT_FORM_SOURCE_REVIEW_DATE = "2026-09-21";

/**
 * Only verifiable official texts, with norm, guidance and technical interpretation separated.
 * GDPR/UK GDPR govern transparency and consent; PECR/ePrivacy appear only where really pertinent
 * to electronic marketing. Guidance references explicitly state they are living documents and
 * the rules remain a static technical baseline with legal review. No source is consulted at
 * runtime and no obligation is invented.
 */
function contactFormSources(
  region: "EU" | "GB",
  check: "privacy-findability" | "marketing-review",
): CatalogRule["normativeSources"] {
  const retrievedAt = "2026-09-21T00:00:00Z";
  if (region === "EU") {
    const sources: CatalogRule["normativeSources"] = [
      {
        kind: "regulation",
        title: "Regolamento (UE) 2016/679",
        url: "https://eur-lex.europa.eu/eli/reg/2016/679/oj",
        reference:
          check === "privacy-findability"
            ? "Articoli 12 e 13: informazione trasparente al momento della raccolta dei dati; solo reperibilità tecnica statica presso i moduli contact/support, non verifica integrale degli articoli né adeguatezza del documento."
            : "Articoli 4(11), 6 e 7: condizioni del consenso; il markup statico non dimostra un consenso valido e la base giuridica del semplice invio di una richiesta non è determinabile staticamente.",
        retrievedAt,
        reviewedOn: CONTACT_FORM_SOURCE_REVIEW_DATE,
      },
    ];
    if (check === "marketing-review")
      sources.push(
        {
          kind: "regulation",
          title: "Direttiva 2002/58/CE (ePrivacy), modificata dalla 2009/136/CE",
          url: "https://eur-lex.europa.eu/eli/dir/2002/58/oj",
          reference:
            "Articolo 13: consenso preventivo per le comunicazioni di marketing elettronico; pertinente solo alle scelte marketing osservate, mai al semplice invio di una richiesta. Nessun invio reale è osservato.",
          retrievedAt,
          reviewedOn: CONTACT_FORM_SOURCE_REVIEW_DATE,
        },
        {
          kind: "regulator_guidance",
          title: "EDPB: Guidelines 05/2020 on consent under Regulation 2016/679",
          url: "https://www.edpb.europa.eu/our-work-tools/our-documents/guidelines/guidelines-052020-consent-under-regulation-2016679_en",
          reference:
            "Guida sul consenso: libertà e specificità delle scelte marketing. Documento vivente, soggetto ad aggiornamenti e non verificato integralmente; nessun esito automatico è derivato dalla guida.",
          retrievedAt,
          reviewedOn: CONTACT_FORM_SOURCE_REVIEW_DATE,
        },
      );
    return sources;
  }
  return [
    {
      kind: check === "privacy-findability" ? "regulator_guidance" : "regulation",
      title:
        check === "privacy-findability"
          ? "ICO: Right to be informed"
          : "Privacy and Electronic Communications (EC Directive) Regulations 2003",
      url:
        check === "privacy-findability"
          ? "https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/"
          : "https://www.legislation.gov.uk/uksi/2003/2426/contents",
      reference:
        check === "privacy-findability"
          ? "Right to be informed: accessibilità delle informazioni e momento della raccolta; guida soggetta a revisione, non verifica integrale della disciplina britannica. Solo reperibilità tecnica statica presso i moduli contact/support."
          : "Regulation 22: consenso preventivo per il marketing elettronico via posta elettronica o mezzi simili; pertinente solo alle scelte marketing osservate, mai al semplice invio di una richiesta. Nessun invio reale è osservato.",
      retrievedAt,
      reviewedOn: CONTACT_FORM_SOURCE_REVIEW_DATE,
    },
  ];
}

/**
 * Four geographic rules (two checks per market) plus one global technical baseline on the static
 * send configuration, shared by the two markets without duplicating UE/GB rules. The catalog
 * schema (locked) limits categories to the technical and documentary baselines.
 */
export const contactFormRuleMetadata: readonly CatalogRule[] = immutable(
  (["EU", "GB"] as const).flatMap((region) =>
    (["privacy-findability", "marketing-review"] as const).map((check): CatalogRule => ({
      id: `contact-form.${region.toLowerCase()}.${check}`,
      version: "1.0.0",
      title:
        check === "privacy-findability"
          ? "Reperibilità dell'informativa privacy presso un modulo contact/support"
          : "Revisione statica di eventuali scelte marketing",
      description:
        "Baseline statica prudente sul flusso html-contact-form: solo markup raccolto, nessuna esecuzione JavaScript, nessun invio di moduli e nessuna osservazione del comportamento reale. Una checkbox di presa visione della privacy non è un consenso; nessun consenso è richiesto per il semplice invio di una richiesta perché la base giuridica non è determinabile staticamente.",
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
      normativeSources: contactFormSources(region, check),
      validFrom: "2026-09-21",
      checkMode: "automatic",
      requiredEvidenceKinds: ["form"],
      requiredData: [
        "html-contact-form@1.0.0: contact_form_page, contact_form, contact_field, contact_checkbox, contact_policy_reference",
        "html-static@1.0.0: page, form, link, scan",
        "buildContactFormEvidenceIndex: contact, support, excluded, privacy_reference, terms_reference, anti_automation",
      ],
      applicabilityNotes:
        "La sede UE/GB può rendere pertinente la baseline; il solo mercato destinatario o worldwide non dimostra stabilimento o natura del sito e produce revisione manuale, non applicabilità certa. Sono valutati solo i moduli classificati contact o support: i moduli esclusi o ambigui non diventano moduli di contatto automaticamente.",
      limitations:
        "Solo markup statico raccolto. Un riferimento privacy osservato non verifica contenuto né adeguatezza; una checkbox di presa visione non è un consenso e non sostituisce l'informativa; l'assenza di una checkbox marketing non prova l'assenza di marketing; CAPTCHA, POST o same-origin non provano conformità o sicurezza; nessun esito dipende dall'ordine delle evidenze.",
      suggestedCorrection:
        check === "privacy-findability"
          ? "Verificare manualmente che un'informativa privacy sia reperibile presso i moduli contact/support e revisionarne separatamente contenuto e adeguatezza."
          : "Verificare manualmente le scelte marketing reali, inclusi comportamento dinamico, base giuridica e validità del consenso, prima di qualsiasi conclusione.",
      defaultRisk: "low",
    })),
  ),
);

export const contactFormSendConfigurationRuleMetadata: CatalogRule = immutable({
  id: "contact-form.send-configuration",
  version: "1.0.0",
  title: "Configurazione statica dell'invio dei moduli contact/support",
  description:
    "Baseline tecnica globale condivisa dai mercati UE/GB, senza duplicazioni geografiche: metodo dichiarato, relazione dell'action e categorie di campo osservate nel markup statico. Un rilievo tecnico prudente non è una conclusione legale e POST/same-origin non provano sicurezza.",
  category: "technical_baseline",
  status: "active",
  jurisdiction: { code: "GLOBAL", kind: "global", name: "Global technical baseline" },
  scope: { kind: "global" },
  normativeSources: [
    {
      kind: "technical_reference",
      title: "RFC 9110: HTTP Semantics",
      url: "https://www.rfc-editor.org/rfc/rfc9110.html",
      reference:
        "Sections 9.2.1 and 9.3.1: GET is a safe method; a GET submission serializes the collected values into the request target. Technical observation only: no legal applicability is inferred.",
      retrievedAt: "2026-09-21T00:00:00Z",
      reviewedOn: CONTACT_FORM_SOURCE_REVIEW_DATE,
    },
  ],
  validFrom: "2026-09-21",
  checkMode: "automatic",
  requiredEvidenceKinds: ["form"],
  requiredData: [
    "html-contact-form@1.0.0: contact_form_page, contact_form, contact_field",
    "html-static@1.0.0: page, form, scan",
    "buildContactFormEvidenceIndex: contact, support, anti_automation",
  ],
  applicabilityNotes:
    "Technical observation only. Legal obligations and their applicability are not determined.",
  limitations:
    "Solo markup statico raccolto: l'invio reale non è mai osservato, le action esterne non sono seguite e i file non sono letti. GET con categorie di campi personali è un rilievo tecnico prudente; POST e same-origin non provano sicurezza; CAPTCHA non prova conformità.",
  suggestedCorrection:
    "Verificare manualmente la configurazione reale dell'invio: destinazione, metodo effettivo, trasmissione dei dati e misure di sicurezza, prima di qualsiasi conclusione.",
  defaultRisk: "low",
});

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

/** Byte-identical replay of the additive business evaluator closures, guarded by the same tests. */
function businessDefinition(metadata: CatalogRule, index: BusinessEvidenceIndex): RuleDefinition {
  return {
    metadata,
    evaluate: (
      evidence: readonly ObservedEvidence[],
      context: EvaluationContext,
    ): AutomaticDecision => {
      const region = metadata.jurisdiction.code === "GB" ? "GB" : "EU";
      return metadata.id.endsWith("corporate-info-findability")
        ? evaluateCorporateInfoFindability(evidence, context, index, region)
        : evaluateCorporateIndicatorsReview(evidence, context, index, region);
    },
  };
}

/**
 * Additive catalog 1.4.0: technical + documentary + consent + business + contact-form rules. The
 * 1.0.0/1.1.0/1.2.0/1.3.0 catalogs and their publications are untouched; explicit replay stays on
 * the pinned scanner-core entries and keeps ignoring the html-contact-form stream.
 */
export function evaluateContactFormCatalog(
  input: Parameters<typeof evaluateCatalog>[0],
  suppliedIndex: SiteEvidenceIndex,
  suppliedBusinessIndex: BusinessEvidenceIndex,
  suppliedContactIndex: ContactEvidenceIndex,
) {
  const index = immutable(siteEvidenceIndexSchema.parse(suppliedIndex));
  const businessIndex = immutable(businessEvidenceIndexSchema.parse(suppliedBusinessIndex));
  const contactIndex = immutable(contactFormEvidenceIndexSchema.parse(suppliedContactIndex));
  const catalog = defineCatalog({
    version: CONTACT_FORM_CATALOG_VERSION,
    rules: [
      ...technicalCatalog.rules,
      ...documentRuleMetadata.map((metadata) => documentaryDefinition(metadata, index)),
      ...consentRuleMetadata.map((metadata) => consentDefinition(metadata, index)),
      ...businessRuleMetadata.map((metadata) => businessDefinition(metadata, businessIndex)),
      ...contactFormRuleMetadata.map((metadata): RuleDefinition => {
        const region = metadata.jurisdiction.code === "GB" ? "GB" : "EU";
        return {
          metadata,
          evaluate: (evidence: readonly ObservedEvidence[], context: EvaluationContext) =>
            metadata.id.endsWith("privacy-findability")
              ? evaluateContactPrivacyFindability(evidence, context, contactIndex, region)
              : evaluateContactMarketingReview(evidence, context, contactIndex, region),
        };
      }),
      {
        metadata: contactFormSendConfigurationRuleMetadata,
        evaluate: (evidence: readonly ObservedEvidence[], context: EvaluationContext) =>
          evaluateContactSendConfiguration(evidence, context, contactIndex),
      },
    ],
  });
  return evaluateCatalog(input, catalog);
}
