/**
 * Authored static corpus for the additive contact-form stream. Expectations describe the signals
 * the pure parser must observe: never a legal finding, never a valid consent and never an absence
 * claim. No JavaScript, form submission, vendor lookup or external request is involved, and no
 * field name, value, label text, message body, email, phone, hidden token, complete action or
 * CAPTCHA key is retained.
 */
export const CONTACT_FORM_CORPUS_ORIGIN = "https://example.com";
export const CONTACT_FORM_CORPUS_TIME = "2026-09-21T09:00:00Z";
/** Present in fixture copy; never allowed to reach evidence. */
export const CONTACT_FORM_PRIVATE_MARKERS = Object.freeze([
  "Giulia Rossi",
  "giulia.rossi@example.org",
  "335 1234567",
  "zqx-secret-token",
  "6Lc-zqx-NOT-A-KEY",
]);

export interface ContactFormScenario {
  id: string;
  title: string;
  /** Body markup only; the test wraps it in a complete static document. */
  body: string;
  path?: string;
  documentTitle?: string;
  expected: {
    /** One entry per retained form, in document order. */
    forms: {
      classification: string;
      exclusion: string | null;
      method: string;
      actionRelation: string;
      fieldsObserved: number;
      fieldsRetained: number;
      requiredFields: number;
      autocompleteFields: number;
      antiAutomation: string;
      matchedTerms: string;
      sources: string;
      truncated: boolean;
    }[];
    /** One entry per `contact_field` record, in document order; controls are never listed here. */
    fields: {
      category: string;
      required: boolean;
      hasAutocomplete: boolean;
      labelAssociation: string;
      ariaAssociation: string;
      sources: string;
    }[];
    /** One entry per `contact_checkbox` record, in document order. */
    checkboxes: {
      element: string;
      required: boolean;
      checkedStatically: boolean;
      purpose: string;
      matchedPurposes: string;
      combinedPurposes: boolean;
      sources: string;
    }[];
    /** One entry per `contact_policy_reference` record, in document order. */
    policyReferences: {
      url: string;
      relation: string;
      kind: string;
      location: string;
      matchedTerms: string;
      sources: string;
    }[];
    summary: {
      formsObserved: number;
      formsRetained: number;
      fieldsObserved: number;
      fieldsRetained: number;
      checkboxesObserved: number;
      checkboxesRetained: number;
      policyReferencesObserved: number;
      policyReferencesRetained: number;
      sources: string;
      truncated: boolean;
      coverage: string;
    };
    /** The locked page record keeps its own coverage: this stream never rewrites published semantics. */
    pageTruncated: boolean;
    analysisStatus: "complete" | "partial";
  };
  rationale: string;
}

const empty = {
  forms: [],
  fields: [],
  checkboxes: [],
  policyReferences: [],
  summary: {
    formsObserved: 0,
    formsRetained: 0,
    fieldsObserved: 0,
    fieldsRetained: 0,
    checkboxesObserved: 0,
    checkboxesRetained: 0,
    policyReferencesObserved: 0,
    policyReferencesRetained: 0,
    sources: "",
    truncated: false,
    coverage: "complete",
  },
  pageTruncated: false,
  analysisStatus: "complete",
} satisfies ContactFormScenario["expected"];
/** One control with no wording and no identifier of its own: the category stays ambiguous. */
const anonymousChoice = {
  element: "checkbox",
  required: false,
  checkedStatically: false,
  purpose: "ambiguous",
  matchedPurposes: "",
  combinedPurposes: false,
  sources: "",
} satisfies ContactFormScenario["expected"]["checkboxes"][number];

/** Exactly fourteen authored cases; each expectation is a bounded static observation. */
export const contactFormCorpus: readonly ContactFormScenario[] = [
  {
    id: "contact-with-privacy-reference",
    title: "Modulo di contatto con riferimento alla Privacy Policy",
    path: "/contatti",
    documentTitle: "Contatti",
    body: `
      <form id="contact-form" method="post" action="/contatti/invia">
        <label for="email">Email</label>
        <input id="email" name="email" type="email" required autocomplete="email">
        <label for="messaggio">Messaggio</label>
        <textarea id="messaggio" name="message" required></textarea>
        <label><input type="checkbox" name="privacy" required> Ho letto l'informativa privacy</label>
        <a href="/privacy-policy">Privacy Policy</a>
        <button type="submit">Invia</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "contact",
          exclusion: null,
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 4,
          fieldsRetained: 4,
          requiredFields: 2,
          autocompleteFields: 1,
          antiAutomation: "",
          matchedTerms: "contact, contact form, contatti, invia",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "email",
          required: true,
          hasAutocomplete: true,
          labelAssociation: "explicit",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "message",
          required: true,
          hasAutocomplete: false,
          labelAssociation: "explicit",
          ariaAssociation: "none",
          sources: "field_shape",
        },
      ],
      checkboxes: [
        {
          element: "checkbox",
          required: true,
          checkedStatically: false,
          purpose: "privacy_acknowledgement",
          matchedPurposes: "privacy_acknowledgement",
          combinedPurposes: false,
          sources: "control_attribute,control_label",
        },
      ],
      policyReferences: [
        {
          url: `${CONTACT_FORM_CORPUS_ORIGIN}/privacy-policy`,
          relation: "internal",
          kind: "privacy_policy",
          location: "form",
          matchedTerms: "privacy, privacy policy",
          sources: "href_path,text",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 4,
        fieldsRetained: 4,
        checkboxesObserved: 1,
        checkboxesRetained: 1,
        policyReferencesObserved: 1,
        policyReferencesRetained: 1,
        sources:
          "action_path,control_attribute,control_label,field_shape,form_attribute,submit_label",
      },
    },
    rationale:
      "Il modulo di contatto conserva la classificazione, le categorie dei campi, la presa visione osservata e il riferimento alla Privacy Policy nello stesso form.",
  },
  {
    id: "contact-without-reference",
    title: "Modulo di contatto senza alcun riferimento",
    path: "/modulo",
    documentTitle: "Modulo",
    body: `
      <form method="post" action="/modulo">
        <input name="first_name" type="text" required>
        <input name="email" type="email" required autocomplete="email">
        <textarea name="message" required></textarea>
        <button type="submit">Sottometti</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "contact",
          exclusion: null,
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 4,
          fieldsRetained: 4,
          requiredFields: 3,
          autocompleteFields: 1,
          // Nessun termine di vocabolario è presente: la classificazione viene dalla sola forma
          // dei campi osservati, e nessuna fonte viene dichiarata perché nessuna è stata letta.
          antiAutomation: "",
          matchedTerms: "",
          sources: "",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "name",
          required: true,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "email",
          required: true,
          hasAutocomplete: true,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "message",
          required: true,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 4,
        fieldsRetained: 4,
        sources: "field_shape",
      },
    },
    rationale:
      "Il campo messaggio osservato basta a classificare come contatto; l'assenza di un riferimento è dichiarata come non osservata, mai come assenza reale.",
  },
  {
    id: "prechecked-marketing-checkbox",
    title: "Checkbox di marketing pre-selezionata",
    path: "/contatti",
    documentTitle: "Contatti",
    body: `
      <form id="contatti" method="post" action="/contatti">
        <input name="email" type="email" required>
        <textarea name="message"></textarea>
        <label><input type="checkbox" name="newsletter" checked> Iscriviti alla newsletter</label>
        <label><input type="checkbox" name="privacy" required> Acconsento al trattamento dei dati</label>
        <button type="submit">Invia</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "contact",
          exclusion: null,
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 5,
          fieldsRetained: 5,
          requiredFields: 1,
          autocompleteFields: 0,
          antiAutomation: "",
          matchedTerms: "contatti, invia",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "email",
          required: true,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "message",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
      ],
      checkboxes: [
        {
          element: "checkbox",
          required: false,
          checkedStatically: true,
          purpose: "marketing",
          matchedPurposes: "marketing",
          combinedPurposes: false,
          sources: "control_attribute,control_label",
        },
        {
          element: "checkbox",
          required: true,
          checkedStatically: false,
          purpose: "privacy_acknowledgement",
          matchedPurposes: "privacy_acknowledgement",
          combinedPurposes: false,
          sources: "control_attribute,control_label",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 5,
        fieldsRetained: 5,
        checkboxesObserved: 2,
        checkboxesRetained: 2,
        sources:
          "action_path,control_attribute,control_label,field_shape,form_attribute,submit_label",
      },
    },
    rationale:
      "Una checkbox di newsletter dentro un modulo di contatto non riclassifica il modulo; lo stato pre-selezionato resta un segnale statico di markup.",
  },
  {
    id: "combined-privacy-marketing",
    title: "Privacy e marketing apparentemente accorpati",
    path: "/contatti",
    documentTitle: "Contatti",
    body: `
      <form id="contatti" method="post" action="/contatti">
        <input name="email" type="email" required>
        <textarea name="message"></textarea>
        <label><input type="checkbox" name="consent" required> Acconsento al trattamento dei dati per finalità di marketing</label>
        <button type="submit">Invia messaggio</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "contact",
          exclusion: null,
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 4,
          fieldsRetained: 4,
          requiredFields: 1,
          autocompleteFields: 0,
          antiAutomation: "",
          matchedTerms: "contatti, invia, invia messaggio",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "email",
          required: true,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "message",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
      ],
      checkboxes: [
        {
          element: "checkbox",
          required: true,
          checkedStatically: false,
          // Due finalità apparenti nello stesso controllo: la categoria resta ambigua.
          purpose: "ambiguous",
          matchedPurposes: "privacy_acknowledgement,marketing",
          combinedPurposes: true,
          sources: "control_label",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 4,
        fieldsRetained: 4,
        checkboxesObserved: 1,
        checkboxesRetained: 1,
        sources: "action_path,control_label,field_shape,form_attribute,submit_label",
      },
    },
    rationale:
      "Due finalità apparenti nello stesso controllo sono riportate come accorpate e ambigue: mai come un consenso unico e valido.",
  },
  {
    id: "search-form-excluded",
    title: "Modulo di ricerca escluso",
    path: "/ricerca",
    documentTitle: "Ricerca",
    body: `
      <form id="site-search" role="search" method="get" action="/ricerca">
        <label for="q">Cerca nel sito</label>
        <input id="q" name="q" type="search">
        <button type="submit">Cerca</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "excluded",
          exclusion: "search",
          method: "get",
          actionRelation: "same_origin",
          fieldsObserved: 2,
          fieldsRetained: 2,
          requiredFields: 0,
          autocompleteFields: 0,
          antiAutomation: "",
          matchedTerms: "cerca, ricerca, search, site search",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "other",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "explicit",
          ariaAssociation: "none",
          sources: "",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 2,
        fieldsRetained: 2,
        sources: "action_path,form_attribute,submit_label",
      },
    },
    rationale:
      "Un modulo di ricerca è un falso positivo: viene escluso con la sua motivazione apparente e il campo resta generico.",
  },
  {
    id: "login-form-excluded",
    title: "Modulo di accesso escluso per password osservata",
    path: "/accedi",
    documentTitle: "Accesso",
    body: `
      <form id="login" method="post" action="/accedi">
        <label for="utente">Nome utente</label>
        <input id="utente" name="username" type="text" required>
        <label for="password">Password</label>
        <input id="password" name="password" type="password" required autocomplete="current-password">
        <button type="submit">Accedi</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "excluded",
          exclusion: "login",
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 3,
          fieldsRetained: 3,
          requiredFields: 2,
          autocompleteFields: 1,
          antiAutomation: "",
          // "nome utente" è un termine di esclusione, ma è il testo di una label di campo: le
          // label dei campi dati non contribuiscono alla classificazione del modulo.
          matchedTerms: "accedi, login",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "name",
          required: true,
          hasAutocomplete: false,
          labelAssociation: "explicit",
          ariaAssociation: "none",
          sources: "control_label",
        },
        {
          category: "other",
          required: true,
          hasAutocomplete: true,
          labelAssociation: "explicit",
          ariaAssociation: "none",
          sources: "",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 3,
        fieldsRetained: 3,
        sources: "action_path,control_label,form_attribute,submit_label",
      },
    },
    rationale:
      "La password osservata è una ragione strutturale che precede ogni altra: l'esclusione è per accesso, mai per contatto.",
  },
  {
    id: "newsletter-form-excluded",
    title: "Modulo di iscrizione alla newsletter escluso",
    path: "/iscrizione",
    documentTitle: "Iscrizione",
    body: `
      <form id="newsletter" method="post" action="/iscrizione">
        <label for="iscrizione-email">Email</label>
        <input id="iscrizione-email" name="email" type="email" required>
        <button type="submit">Iscriviti</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "excluded",
          exclusion: "newsletter",
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 2,
          fieldsRetained: 2,
          requiredFields: 1,
          autocompleteFields: 0,
          antiAutomation: "",
          matchedTerms: "iscriviti, iscrizione, newsletter",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "email",
          required: true,
          hasAutocomplete: false,
          labelAssociation: "explicit",
          ariaAssociation: "none",
          sources: "field_shape",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 2,
        fieldsRetained: 2,
        sources: "action_path,field_shape,form_attribute,submit_label",
      },
    },
    rationale:
      "L'iscrizione resta esclusa anche con un campo email osservato: un indirizzo non rende il modulo un contatto.",
  },
  {
    id: "comment-and-checkout-excluded",
    title: "Moduli di commento e checkout esclusi nella stessa pagina",
    path: "/articolo",
    documentTitle: "Articolo",
    body: `
      <article>
        <form id="comment-form" method="post" action="/commenti/invia">
          <label for="commento">Lascia un commento</label>
          <textarea id="commento" name="commento"></textarea>
          <input name="email" type="email">
          <button type="submit">Pubblica</button>
        </form>
        <form id="checkout" method="post" action="/carrello/ordine">
          <label for="fatturazione">Dati di fatturazione</label>
          <input id="fatturazione" name="ragione_sociale" type="text">
          <button type="submit">Acquista</button>
        </form>
      </article>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "excluded",
          exclusion: "comment",
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 3,
          fieldsRetained: 3,
          requiredFields: 0,
          autocompleteFields: 0,
          antiAutomation: "",
          matchedTerms: "comment, invia",
          sources: "action_path,form_attribute",
          truncated: false,
        },
        {
          classification: "excluded",
          exclusion: "checkout",
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 2,
          fieldsRetained: 2,
          requiredFields: 0,
          autocompleteFields: 0,
          antiAutomation: "",
          matchedTerms: "acquista, carrello, checkout",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "message",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "explicit",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "email",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "other",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "explicit",
          ariaAssociation: "none",
          sources: "",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 2,
        formsRetained: 2,
        fieldsObserved: 5,
        fieldsRetained: 5,
        sources: "action_path,field_shape,form_attribute,submit_label",
      },
    },
    rationale:
      "Due falsi positivi diversi sono classificati separatamente e la priorità dell'esclusione resta deterministica.",
  },
  {
    id: "external-action",
    title: "Azione esterna dichiarata dal modulo",
    path: "/contatti",
    documentTitle: "Contatti",
    body: `
      <form id="contatti" method="post" action="https://forms.example.net/contatti">
        <input name="email" type="email" required>
        <textarea name="message" required></textarea>
        <button type="submit">Invia</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "contact",
          exclusion: null,
          method: "post",
          actionRelation: "external",
          fieldsObserved: 3,
          fieldsRetained: 3,
          requiredFields: 2,
          autocompleteFields: 0,
          antiAutomation: "",
          matchedTerms: "contatti, invia",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "email",
          required: true,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "message",
          required: true,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 3,
        fieldsRetained: 3,
        sources: "action_path,field_shape,form_attribute,submit_label",
      },
    },
    rationale:
      "Della destinazione si conserva solo la relazione con l'origine: né URL completo né query entrano nelle prove.",
  },
  {
    id: "file-field",
    title: "Campo allegato osservato",
    path: "/contatti",
    documentTitle: "Contatti",
    body: `
      <form id="contatti" method="post" action="/contatti" enctype="multipart/form-data">
        <input name="first_name" type="text">
        <label for="curriculum">Curriculum</label>
        <input id="curriculum" name="curriculum" type="file">
        <textarea name="message"></textarea>
        <button type="submit">Invia</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "contact",
          exclusion: null,
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 4,
          fieldsRetained: 4,
          requiredFields: 0,
          autocompleteFields: 0,
          antiAutomation: "",
          matchedTerms: "contatti, invia",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "name",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          // Il campo conserva la sola categoria: né `curriculum` né alcun nome tecnico.
          category: "file",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "explicit",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "message",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 4,
        fieldsRetained: 4,
        sources: "action_path,field_shape,form_attribute,submit_label",
      },
    },
    rationale:
      "Il campo file è una categoria osservata: il nome tecnico del campo non viene mai conservato.",
  },
  {
    id: "label-associations",
    title: "Associazioni label, wrapping e aria",
    path: "/contatti",
    documentTitle: "Contatti",
    body: `
      <form id="contatti" method="post" action="/contatti">
        <label for="email">Email</label>
        <input id="email" name="email" type="email">
        <label>Telefono <input name="phone" type="tel"></label>
        <input name="message" type="text" aria-label="Messaggio">
        <span id="recapito">Numero di telefono</span>
        <input name="recapito" type="text" aria-labelledby="recapito">
        <input name="nome" type="text">
        <button type="submit">Invia</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "contact",
          exclusion: null,
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 6,
          fieldsRetained: 6,
          requiredFields: 0,
          autocompleteFields: 0,
          antiAutomation: "",
          matchedTerms: "contatti, invia",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "email",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "explicit",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "phone",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "wrapping",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "message",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "aria_label",
          sources: "field_shape",
        },
        {
          // `aria-labelledby` è osservato come associazione; il nodo referenziato non viene letto,
          // quindi la categoria resta generica.
          category: "other",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "aria_labelledby",
          sources: "",
        },
        {
          category: "other",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 6,
        fieldsRetained: 6,
        sources: "action_path,field_shape,form_attribute,submit_label",
      },
    },
    rationale:
      "Associazione esplicita, wrapping, aria e assenza sono riportate come osservazioni distinte; nessun testo di label entra nelle prove.",
  },
  {
    id: "ambiguous-dynamic-form",
    title: "Modulo ambiguo caricato dinamicamente",
    path: "/area",
    documentTitle: "Area",
    body: `
      <div id="app-root">
        <form id="dynamic-form" method="post" action="/invia">
          <input name="campo1" type="text">
          <input name="campo2" type="text">
          <button type="submit">Procedi</button>
        </form>
        <noscript>Il modulo viene caricato dinamicamente.</noscript>
      </div>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "excluded",
          exclusion: "not_a_contact_form",
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 3,
          fieldsRetained: 3,
          requiredFields: 0,
          autocompleteFields: 0,
          antiAutomation: "",
          // Il verbo generico è osservato ma resta debole: senza un campo email non classifica.
          matchedTerms: "invia",
          sources: "action_path",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "other",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "",
        },
        {
          category: "other",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 3,
        fieldsRetained: 3,
        sources: "action_path",
      },
    },
    rationale:
      "Un modulo che non dichiara alcuna finalità è escluso: l'ambiguità non viene mai risolta a favore del contatto.",
  },
  {
    id: "captcha-and-support",
    title: "Supporto con CAPTCHA generico e token nascosto",
    path: "/assistenza",
    documentTitle: "Assistenza",
    body: `
      <form id="assistenza" method="post" action="/supporto">
        <label for="email">Email</label>
        <input id="email" name="email" type="email" required>
        <textarea name="message"></textarea>
        <p class="nota">Scrivi a giulia.rossi@example.org oppure 335 1234567</p>
        <div class="g-recaptcha" data-sitekey="6Lc-zqx-NOT-A-KEY"></div>
        <input type="hidden" name="csrf_token" value="zqx-secret-token">
        <button type="submit">Apri un ticket</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "support",
          exclusion: null,
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 4,
          fieldsRetained: 3,
          requiredFields: 1,
          autocompleteFields: 0,
          // Del CAPTCHA sopravvive la sola categoria generica: né `g-recaptcha` né `data-sitekey`.
          antiAutomation: "captcha",
          matchedTerms: "apri un ticket, assistenza, supporto",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "email",
          required: true,
          hasAutocomplete: false,
          labelAssociation: "explicit",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "message",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
      ],
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 4,
        fieldsRetained: 3,
        sources: "action_path,field_shape,form_attribute,submit_label",
      },
    },
    rationale:
      "Del CAPTCHA si conserva solo la categoria generica: fornitore, chiave, token nascosto, email e telefono non entrano mai nelle prove.",
  },
  {
    id: "truncated-collection",
    title: "Raccolta troncata dal limite dei controlli di scelta",
    path: "/contatti",
    documentTitle: "Contatti",
    body: `
      <form id="contatti" method="post" action="/contatti">
        <input name="email" type="email" required>
        <textarea name="message"></textarea>
        ${Array.from(
          { length: 25 },
          // No visible text: the locked snippet limit must not be what truncates this page, so the
          // only limit exercised here is the one owned by this stream.
          (_, index) => `<input type="checkbox" name="opzione-${index}">`,
        ).join("\n        ")}
        <button type="submit">Invia</button>
      </form>`,
    expected: {
      ...empty,
      forms: [
        {
          classification: "contact",
          exclusion: null,
          method: "post",
          actionRelation: "same_origin",
          fieldsObserved: 28,
          fieldsRetained: 28,
          requiredFields: 1,
          autocompleteFields: 0,
          antiAutomation: "",
          matchedTerms: "contatti, invia",
          sources: "action_path,form_attribute,submit_label",
          truncated: false,
        },
      ],
      fields: [
        {
          category: "email",
          required: true,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
        {
          category: "message",
          required: false,
          hasAutocomplete: false,
          labelAssociation: "none",
          ariaAssociation: "none",
          sources: "field_shape",
        },
      ],
      checkboxes: Array.from({ length: 20 }, () => anonymousChoice),
      summary: {
        ...empty.summary,
        formsObserved: 1,
        formsRetained: 1,
        fieldsObserved: 28,
        fieldsRetained: 28,
        checkboxesObserved: 25,
        checkboxesRetained: 20,
        sources: "action_path,field_shape,form_attribute,submit_label",
        // 25 controlli osservati, 20 conservati: il troncamento è dichiarato, non silenzioso.
        truncated: true,
        coverage: "partial",
      },
      // La pagina resta completa per il flusso bloccato: il limite di questo flusso è un
      // dettaglio del flusso e non riscrive la copertura pubblicata.
      pageTruncated: false,
      analysisStatus: "complete",
    },
    rationale:
      "Il limite dei controlli di scelta è dichiarato con osservati e conservati: il troncamento di questo flusso non riscrive la copertura del record di pagina bloccato.",
  },
];
