/**
 * Presentation-only localization registry for the terminal report. It never touches the
 * published catalogs, persisted evaluations, the report schema or the API: it maps the
 * STABLE rule identifiers (id@version) and the exact known limitation strings to Italian
 * presentation text. Unknown rules and limitations fall back to the original text with
 * exact deduplication — nothing is ever translated by guessing, and the downloaded JSON
 * payload always remains the original public resource.
 */

/**
 * Italian labels for the STRUCTURED jurisdiction carried by the report (`code` and `kind`),
 * which are the only source used here: the rule identifier is never parsed to infer a
 * jurisdiction. An unknown code keeps the original catalog name verbatim and degrades to a
 * neutral placeholder when even that is missing, so it is never presented as the EU.
 */
const GLOBAL_JURISDICTION_LABEL = "Baseline tecnica globale";
const JURISDICTION_LABELS: ReadonlyMap<string, string> = new Map([
  ["EU", "Unione europea"],
  ["GB", "Regno Unito"],
  ["GLOBAL", GLOBAL_JURISDICTION_LABEL],
]);

export const UNKNOWN_JURISDICTION_LABEL = "Giurisdizione non specificata";

export function jurisdictionLabel(jurisdiction: {
  code: string;
  kind: string;
  name: string;
}): string {
  const known = JURISDICTION_LABELS.get(jurisdiction.code);
  if (known !== undefined) return known;
  if (jurisdiction.kind === "global") return GLOBAL_JURISDICTION_LABEL;
  const name = jurisdiction.name.trim();
  return name === "" ? UNKNOWN_JURISDICTION_LABEL : name;
}

export interface RulePresentation {
  /** Italian presentation title (the official normative sources keep their original names). */
  title: string;
  /** One-line Italian explanation shown as the card lead. */
  explanation: string;
  /** Italian remediation, used only for outcomes that actually need attention. */
  suggestion: string;
}

export const RULE_PRESENTATION: ReadonlyMap<string, RulePresentation> = new Map(
  (
    [
      [
        "transport.final-https",
        {
          title: "La destinazione finale usa HTTPS",
          explanation: "Osservazione tecnica dello schema della risposta finale completata.",
          suggestion: "Pubblica la destinazione finale su HTTPS e verifica i redirect HTTP.",
        },
      ],
      [
        "transport.tls-connection",
        {
          title: "Connessione TLS verificata osservata",
          explanation:
            "Osservazione di un trasporto verificato riuscito e della validità del certificato registrata; non è un audit dell'intera configurazione TLS.",
          suggestion:
            "Indaga gli errori di handshake TLS e la distribuzione dei certificati; ripeti il controllo tecnico.",
        },
      ],
      [
        "transport.no-downgrade",
        {
          title: "Nessun downgrade da HTTPS a HTTP osservato",
          explanation:
            "Controllo dei salti di redirect registrati per perdita di cifratura del trasporto.",
          suggestion:
            "Mantieni ogni destinazione dei redirect su HTTPS; verifica l'intera catena di redirect.",
        },
      ],
      [
        "transport.hsts-presence",
        {
          title: "Intestazione HSTS presente su HTTPS",
          explanation:
            "Raccomandazione di sicurezza basata solo sulla presenza dell'intestazione; valori ed efficacia della policy non vengono raccolti.",
          suggestion:
            "Valuta una policy HSTS appropriata prima del rilascio e testa i sottodomini: la sola presenza non stabilisce una policy efficace.",
        },
      ],
      [
        "business.eu.corporate-indicators-review",
        {
          title: "Indicatori aziendali",
          explanation: "Osservazione statica di sola presenza di riferimenti aziendali nel markup.",
          suggestion:
            "Valuta di integrare riferimenti aziendali identificativi (ragione sociale, recapiti, identificativi) dove richiesto.",
        },
      ],
      [
        "business.eu.corporate-info-findability",
        {
          title: "Reperibilità delle informazioni aziendali",
          explanation:
            "Presenza e raggiungibilità di riferimenti aziendali dalle pagine osservate.",
          suggestion:
            "Rendi i riferimenti aziendali facilmente reperibili dalle pagine principali del sito.",
        },
      ],
      [
        "business.gb.corporate-indicators-review",
        {
          title: "Indicatori aziendali",
          explanation: "Osservazione statica di sola presenza di riferimenti aziendali nel markup.",
          suggestion:
            "Valuta di integrare riferimenti aziendali identificativi (ragione sociale, recapiti, identificativi) dove richiesto.",
        },
      ],
      [
        "business.gb.corporate-info-findability",
        {
          title: "Reperibilità delle informazioni aziendali",
          explanation:
            "Presenza e raggiungibilità di riferimenti aziendali dalle pagine osservate.",
          suggestion:
            "Rendi i riferimenti aziendali facilmente reperibili dalle pagine principali del sito.",
        },
      ],
      [
        "consent.eu.consent-interface-review",
        {
          title: "Interfaccia di consenso (banner/CMP)",
          explanation:
            "Indizi statici su banner e controlli di consenso: mai una prova di consenso valido.",
          suggestion:
            "Verifica con strumenti dinamici la presenza e il comportamento reale del banner prima di ogni conclusione.",
        },
      ],
      [
        "consent.eu.cookie-policy-findability",
        {
          title: "Reperibilità dell'informativa cookie",
          explanation: "Presenza e raggiungibilità dell'informativa cookie dal sito osservato.",
          suggestion:
            "Rendi l'informativa cookie raggiungibile e collegata dalle pagine principali.",
        },
      ],
      [
        "consent.gb.consent-interface-review",
        {
          title: "Interfaccia di consenso (banner/CMP)",
          explanation:
            "Indizi statici su banner e controlli di consenso: mai una prova di consenso valido.",
          suggestion:
            "Verifica con strumenti dinamici la presenza e il comportamento reale del banner prima di ogni conclusione.",
        },
      ],
      [
        "consent.gb.cookie-policy-findability",
        {
          title: "Reperibilità dell'informativa cookie",
          explanation: "Presenza e raggiungibilità dell'informativa cookie dal sito osservato.",
          suggestion:
            "Rendi l'informativa cookie raggiungibile e collegata dalle pagine principali.",
        },
      ],
      [
        "contact-form.eu.marketing-review",
        {
          title: "Scelte di marketing nei moduli",
          explanation:
            "Revisione statica delle scelte marketing nei moduli di contatto o supporto.",
          suggestion:
            "Verifica che le scelte marketing siano presentate in modo chiaro, facoltativo e non preselezionato.",
        },
      ],
      [
        "contact-form.eu.privacy-findability",
        {
          title: "Reperibilità dell'informativa privacy presso il modulo",
          explanation:
            "Presenza di riferimenti all'informativa privacy accanto ai moduli di contatto o supporto.",
          suggestion:
            "Collega l'informativa privacy in prossimità di ogni modulo di contatto o supporto.",
        },
      ],
      [
        "contact-form.gb.marketing-review",
        {
          title: "Scelte di marketing nei moduli",
          explanation:
            "Revisione statica delle scelte marketing nei moduli di contatto o supporto.",
          suggestion:
            "Verifica che le scelte marketing siano presentate in modo chiaro, facoltativo e non preselezionato.",
        },
      ],
      [
        "contact-form.gb.privacy-findability",
        {
          title: "Reperibilità dell'informativa privacy presso il modulo",
          explanation:
            "Presenza di riferimenti all'informativa privacy accanto ai moduli di contatto o supporto.",
          suggestion:
            "Collega l'informativa privacy in prossimità di ogni modulo di contatto o supporto.",
        },
      ],
      [
        "contact-form.send-configuration",
        {
          title: "Configurazione di invio dei moduli",
          explanation:
            "Baseline tecnica sulla configurazione di invio dei moduli osservati nel markup.",
          suggestion:
            "Verifica il metodo di invio dei moduli: i dati personali non devono viaggiare in chiaro nella query dell'URL.",
        },
      ],
      [
        "document.eu.contact-privacy-access",
        {
          title: "Contatti e accesso privacy",
          explanation:
            "Presenza e raggiungibilità di contatti e riferimenti privacy nei documenti osservati.",
          suggestion: "Rendi raggiungibili contatti e riferimenti privacy nei documenti del sito.",
        },
      ],
      [
        "document.eu.privacy-discovery",
        {
          title: "Reperibilità dell'informativa privacy",
          explanation:
            "Presenza e raggiungibilità dell'informativa privacy dalle pagine osservate.",
          suggestion:
            "Collega l'informativa privacy in modo raggiungibile dalle pagine principali del sito.",
        },
      ],
      [
        "document.gb.contact-privacy-access",
        {
          title: "Contatti e accesso privacy",
          explanation:
            "Presenza e raggiungibilità di contatti e riferimenti privacy nei documenti osservati.",
          suggestion: "Rendi raggiungibili contatti e riferimenti privacy nei documenti del sito.",
        },
      ],
      [
        "document.gb.privacy-discovery",
        {
          title: "Reperibilità dell'informativa privacy",
          explanation:
            "Presenza e raggiungibilità dell'informativa privacy dalle pagine osservate.",
          suggestion:
            "Collega l'informativa privacy in modo raggiungibile dalle pagine principali del sito.",
        },
      ],
    ] as const
  ).map(([id, entry]) => [`${id}@1.0.0`, entry]),
);

/**
 * Rules where a catalog `no_concern_observed` outcome means only that no static signal was
 * found — an absence, never a clearance: banner/CMP interfaces, business indicators and
 * contact-form observations. Keyed by id@version, never by free text.
 */
export const NOT_OBSERVED_STATIC_RULES: ReadonlySet<string> = new Set(
  [
    "business.eu.corporate-indicators-review",
    "business.eu.corporate-info-findability",
    "business.gb.corporate-indicators-review",
    "business.gb.corporate-info-findability",
    "consent.eu.consent-interface-review",
    "consent.gb.consent-interface-review",
    "contact-form.eu.marketing-review",
    "contact-form.eu.privacy-findability",
    "contact-form.gb.marketing-review",
    "contact-form.gb.privacy-findability",
    "contact-form.send-configuration",
  ].map((id) => `${id}@1.0.0`),
);

/** Neutral note for a "no static signal" card: a manual step, never a remediation. */
export const NOT_OBSERVED_STATIC_NOTE =
  "Limite statico: l'assenza di un segnale nel markup non prova nulla e richiede una verifica dinamica o manuale, non una correzione.";

/** Known limitation strings → stable semantic key → Italian presentation text. */
const LIMITATION_ENTRIES = [
  {
    key: "static_html_only",
    text: "Solo HTML statico: niente JavaScript, CSS, sottorisorse, cookie o invii di moduli; nessuna valutazione legale.",
  },
  {
    key: "candidates_keywords",
    text: "I candidati sono osservazioni per parole chiave, non documenti verificati: la navigazione limitata alla stessa origine non è copertura completa del sito.",
  },
  {
    key: "consent_static",
    text: "Banner e controlli di consenso sono indizi statici, non comportamento reale: un banner o una scelta osservati non provano consenso valido né una violazione, e un'assenza statica non prova nulla.",
  },
  {
    key: "consent_scripts",
    text: "Gli script inline non vengono mai ispezionati e il trasporto non conserva intestazioni cookie: gli indizi CMP derivano solo dagli URL delle risorse esterne e nessuna presenza o conteggio di Set-Cookie viene raccolto.",
  },
  {
    key: "business_static",
    text: "I segnali aziendali sono osservazioni statiche di sola presenza: un avviso legale, un identificativo, un indirizzo o un contatto osservati non provano identità, titolarità o autenticità; nessun registro viene consultato e una raccolta incompleta non implica assenza.",
  },
  {
    key: "contact_form_static",
    text: "I moduli sono osservazioni statiche: nessun invio viene eseguito e nessun JavaScript eseguito. Una checkbox o un link osservati non provano consenso valido, POST o stessa origine non provano sicurezza, un CAPTCHA non prova conformità, una classificazione osservata è uno scopo apparente e mai un verdetto, e una raccolta incompleta non prova l'assenza di un modulo o di una scelta marketing.",
  },
  {
    key: "queries_redaction",
    text: "Le query non vengono mai seguite. Percorsi e testi sono ridotti al minimo; la redazione non può garantire la rimozione di ogni nome personale o hostname identificativo.",
  },
  {
    key: "baselines_only",
    text: "Solo baseline di trasporto, documentali e statiche (consenso, dati aziendali, moduli): obblighi legali, validità del consenso, base giuridica, adeguatezza dei documenti, sicurezza e conformità dell'intero sito non vengono determinati.",
  },
  {
    key: "worldwide_scope",
    text: "Worldwide estende solo gli ambiti supportati: le altre giurisdizioni richiedono una revisione manuale.",
  },
  {
    key: "robots_subset",
    text: "robots.txt viene valutato prima della homepage solo con il subset RFC 9309 implementato: non è autenticazione né prova di autorizzazione.",
  },
] as const;

/** Exact match only: the source strings are deterministic collector constants. */
const LIMITATION_SOURCE: ReadonlyMap<string, string> = new Map([
  [
    "Static HTML only: no JavaScript, CSS, subresources, cookies or form submissions; no legal assessment.",
    "static_html_only",
  ],
  [
    "Candidates are keyword observations, not verified documents. Same-origin bounded traversal is not full-site coverage.",
    "candidates_keywords",
  ],
  [
    "Consent containers and controls are static markup hints, not runtime behaviour: a banner or a choice observed here proves neither valid consent nor a violation, and a static absence proves nothing.",
    "consent_static",
  ],
  [
    "Inline scripts are never inspected and the transport retains no cookie header, so CMP hints come from external resource URLs only and no Set-Cookie presence or count is collected.",
    "consent_scripts",
  ],
  [
    "Business signals are presence-only static observations: a legal notice, identifier, address or contact observed here proves neither company identity, ownership nor authenticity, no registry lookup or online validation is performed, and an incomplete collection never implies absence.",
    "business_static",
  ],
  [
    "Contact-form records are static markup observations: no form is submitted and no JavaScript is executed, a checkbox or link observed is never a valid consent, POST or same-origin never proves security, CAPTCHA never proves compliance, an observed classification is an apparent purpose and never a verdict, and an incomplete collection never proves the absence of a form or of a marketing choice.",
    "contact_form_static",
  ],
  [
    "Contact-form records are static markup observations: no form is submitted and no JavaScript is executed, a statically checked control or a nearby privacy link is never a valid consent, an observed classification is an apparent purpose and never a verdict, and an incomplete collection never proves the absence of a form.",
    "contact_form_static",
  ],
  [
    "Queries are never followed. Paths/text are minimized; redaction cannot guarantee removal of every personal name or identifying hostname.",
    "queries_redaction",
  ],
  [
    "Transport, documentary, static consent, static business and static contact-form baselines only: legal obligations, consent validity, legal basis, document adequacy, security and site-wide compliance are not determined.",
    "baselines_only",
  ],
  [
    "Worldwide expands supported scopes only; other jurisdictions require manual review.",
    "worldwide_scope",
  ],
  [
    "robots.txt evaluated before the homepage with the implemented RFC 9309 subset only; robots.txt is neither authentication nor proof of authorization.",
    "robots_subset",
  ],
]);

export interface LocalizedLimitation {
  key: string;
  text: string;
}

/** Known limitations: localized and deduplicated by semantic key, in a stable order. */
export function localizeLimitations(limitations: readonly string[]): {
  known: LocalizedLimitation[];
  unknown: string[];
} {
  const byKey = new Map<string, string>();
  for (const entry of LIMITATION_ENTRIES) byKey.set(entry.key, entry.text);
  const seen = new Set<string>();
  const known: LocalizedLimitation[] = [];
  const unknown: string[] = [];
  for (const limitation of limitations) {
    const key = LIMITATION_SOURCE.get(limitation);
    if (key !== undefined) {
      if (!seen.has(key)) {
        seen.add(key);
        const text = byKey.get(key);
        if (text) known.push({ key, text });
      }
    } else if (!seen.has(limitation)) {
      seen.add(limitation);
      unknown.push(limitation);
    }
  }
  return { known, unknown };
}
