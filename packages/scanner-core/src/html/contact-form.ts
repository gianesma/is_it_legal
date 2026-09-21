import { CONTACT_FORM_COLLECTION_LIMITS } from "@site-compliance/shared";
import type {
  ContactAntiAutomationSignal,
  ContactCheckboxPurpose,
  ContactFieldCategory,
  ContactFormClassification,
  ContactFormExclusion,
  ContactFormSource,
} from "@site-compliance/shared";
import { normalizeWords, stableCompare } from "./policy.js";

/** Every exclusive reason except `not_a_contact_form`, which is the absence of any purpose at all. */
type ObservableExclusion = Exclude<ContactFormExclusion, "not_a_contact_form">;
const EXCLUSION_TERMS: Readonly<Record<ObservableExclusion, readonly string[]>> = Object.freeze({
  checkout: Object.freeze([
    "carrello",
    "checkout",
    "pagamento",
    "acquista",
    "compila l'ordine",
    "dati di fatturazione",
    "cart",
    "payment",
    "checkout page",
    "place order",
    "buy now",
    "billing details",
    "shipping details",
  ]),
  login: Object.freeze([
    "accedi",
    "accesso",
    "area riservata",
    "crea un account",
    "password",
    "nome utente",
    "recupera password",
    "login",
    "log in",
    "sign in",
    "signin",
    "sign up",
    "signup",
    "register",
    "registration",
    "my account",
    "forgot password",
    "username",
  ]),
  search: Object.freeze([
    "cerca nel sito",
    "cerca",
    "ricerca nel sito",
    "ricerca",
    "search",
    "search the site",
    "site search",
  ]),
  newsletter: Object.freeze([
    "iscriviti alla newsletter",
    "iscrizione alla newsletter",
    "iscriviti",
    "iscrizione",
    "subscribe to our newsletter",
    "newsletter",
    "subscribe",
    "subscription",
    "email marketing",
  ]),
  comment: Object.freeze([
    "lascia un commento",
    "commenta",
    "commento",
    "recensione",
    "leave a comment",
    "leave a reply",
    "post a comment",
    "comment",
    "reply",
    "review",
  ]),
});
const EXCLUSION_PRIORITY: readonly ObservableExclusion[] = Object.freeze([
  "checkout",
  "login",
  "search",
  "newsletter",
  "comment",
]);

/**
 * Conservative IT/EN vocabulary for static contact-form markup. Observations only: no JavaScript,
 * no submission, no vendor list and no validity of any kind. Only words from these fixed lists can
 * be retained, so a classification is an apparent purpose observed in markup, never a verdict.
 */
export const CONTACT_FORM_VOCABULARY = Object.freeze({
  /** Named contact intent: a form that says so in its action, identifier or submit label. */
  contact: Object.freeze([
    "contatti",
    "contattaci",
    "contattare",
    "modulo di contatto",
    "form di contatto",
    "richiedi informazioni",
    "richiesta informazioni",
    "richiesta di informazioni",
    "scrivici",
    "scrivici un messaggio",
    "invia messaggio",
    "invia un messaggio",
    "invia richiesta",
    "contact",
    "contact us",
    "contact form",
    "contact request",
    "get in touch",
    "request information",
    "information request",
    "send message",
    "send us a message",
    "write to us",
    "email us",
  ]),
  /** Weak send intent: never classifies alone, only together with a message or email field. */
  send: Object.freeze([
    "invia",
    "invia il modulo",
    "send",
    "send request",
    "submit request",
    "manda",
  ]),
  support: Object.freeze([
    "assistenza",
    "servizio clienti",
    "supporto",
    "supporto tecnico",
    "aiuto",
    "apri un ticket",
    "apri ticket",
    "customer service",
    "customer support",
    "technical support",
    "help",
    "support ticket",
    "open a ticket",
  ]),
  /** False positives, each one strong enough to exclude a form on its own. */
  exclusion: EXCLUSION_TERMS,
  /** Field category hints read from a label or an identifier; the terms themselves are never kept. */
  field: Object.freeze({
    email: Object.freeze([
      "e-mail",
      "email",
      "indirizzo email",
      "posta elettronica",
      "email address",
      "your email",
    ]),
    phone: Object.freeze([
      "telefono",
      "numero di telefono",
      "cellulare",
      "recapito telefonico",
      "phone",
      "phone number",
      "telephone",
      "mobile",
    ]),
    message: Object.freeze([
      "messaggio",
      "testo del messaggio",
      "richiesta",
      "note",
      "descrizione",
      "dettagli",
      "commento",
      "oggetto",
      "message",
      "your message",
      "request",
      "notes",
      "description",
      "details",
      "subject",
    ]),
    name: Object.freeze([
      "nome",
      "cognome",
      "nome e cognome",
      "ragione sociale",
      "azienda",
      "full name",
      "first name",
      "last name",
      "company name",
      "your name",
    ]),
  }),
  /** Apparent purpose of a checkbox. More than one match means combined purposes, not one consent. */
  checkbox: Object.freeze({
    privacy_acknowledgement: Object.freeze([
      "informativa privacy",
      "informativa sul trattamento",
      "privacy policy",
      "trattamento dei dati",
      "titolare del trattamento",
      "presa visione",
      "ho letto",
      "consenso al trattamento",
      "acconsento",
      "autorizzo",
      "privacy",
      "data processing",
      "data protection",
      "i have read",
      "consent to the processing",
    ]),
    marketing: Object.freeze([
      "comunicazioni commerciali",
      "comunicazioni promozionali",
      "materiale pubblicitario",
      "profilazione",
      "attivita di marketing",
      "commercial communications",
      "promotional communications",
      "marketing",
      "promozioni",
      "offerte",
      "pubblicita",
      "newsletter",
      "profiling",
      "offers",
      "advertising",
    ]),
    terms: Object.freeze([
      "termini e condizioni",
      "termini di servizio",
      "termini di utilizzo",
      "condizioni di utilizzo",
      "condizioni di vendita",
      "condizioni contrattuali",
      "terms and conditions",
      "terms of service",
      "terms of use",
      "termini",
      "condizioni",
      "terms",
    ]),
  }),
});
/** Generic anti-automation categories, vendor-free by construction: no product name is retained. */
const ANTI_AUTOMATION_TOKENS: Readonly<Record<ContactAntiAutomationSignal, readonly string[]>> =
  Object.freeze({
    captcha: Object.freeze(["captcha", "robot", "iamnotarobot"]),
    antispam: Object.freeze(["antispam", "spam"]),
  });
/** Attributes read transiently for classification and anti-automation hints; values are never kept. */
export const CONTACT_FORM_ATTRIBUTES: readonly string[] = Object.freeze([
  "id",
  "class",
  "name",
  "title",
  "aria-label",
  "alt",
]);
const LETTERS = "\\p{L}\\p{N}";
const patterns = new Map<string, RegExp>();
/**
 * Whole-word pattern for an exact term, tolerant of punctuation between its words, so `e-mail`
 * and `e mail` are the same entry. Terms are never stemmed, translated or fuzzy-matched.
 * The cache is keyed by vocabulary terms only, so adversarial markup cannot grow it.
 */
function patternFor(term: string): RegExp {
  const cached = patterns.get(term);
  if (cached) return cached;
  const tokens = normalizeWords(term)
    .split(" ")
    .filter(Boolean)
    .map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = tokens.length
    ? new RegExp(`(?<![${LETTERS}])${tokens.join(`[^${LETTERS}]+`)}(?![${LETTERS}])`, "iu")
    : /(?!)/u;
  patterns.set(term, pattern);
  return pattern;
}
/** Vocabulary terms observed in one string, sorted; an empty list means no observation. */
export function contactFormTermsIn(text: string, terms: readonly string[]): string[] {
  const found = new Set<string>();
  for (const term of terms) if (patternFor(term).test(text)) found.add(term);
  return [...found].sort(stableCompare);
}
/** Identifier words: `id`, `class` and `name` values contribute their words, never a raw value. */
function identifierText(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
const sorted = <T extends string>(values: Iterable<T>): T[] => [...values].sort(stableCompare);

export interface ContactFormSignals {
  /** Resolved action path, or `""` when the form declares none. */
  actionPath: string;
  /** Identifier words of the form element itself. */
  identifier: string;
  /** Labels of the form's own submit controls, transient and never retained. */
  submitLabels: string;
  /** Apparent kind of data observed in the form's retained fields. */
  hasMessageField: boolean;
  hasEmailField: boolean;
}
export interface ContactFormPurpose {
  classification: ContactFormClassification;
  /** Non-null exactly when the classification is `excluded`. */
  exclusion: ContactFormExclusion | null;
  terms: string[];
  sources: ContactFormSource[];
}
/**
 * Prudent, deterministic classification of one form from its declared signals only: the action
 * path, the identifier words and the labels of its own submit controls. Labels of data controls
 * are deliberately excluded, so a newsletter or marketing checkbox inside a contact form never
 * turns that form into a newsletter form. Contact wording prevails over support wording, which
 * prevails over the structural message field; a generic send verb is the weakest signal and needs
 * an email-shaped field. Ambiguity resolves to `excluded`, never to contact.
 *
 * `hasPassword` is a structural reason owned by the caller and takes precedence: it is a property
 * of an observed control, not of the surrounding wording, so it is never inferred here.
 */
export function contactFormPurpose(
  signals: ContactFormSignals,
  hasPassword: boolean,
): ContactFormPurpose {
  const sources = new Set<ContactFormSource>();
  const terms = new Set<string>();
  const collect = (found: string[], source: ContactFormSource) => {
    if (found.length) sources.add(source);
    for (const term of found) terms.add(term);
  };
  const actionPath = identifierText(signals.actionPath);
  const identifier = identifierText(signals.identifier);
  const submitLabels = identifierText(signals.submitLabels);
  for (const [text, source] of [
    [actionPath, "action_path"],
    [identifier, "form_attribute"],
    [submitLabels, "submit_label"],
  ] as const) {
    if (!text) continue;
    collect(contactFormTermsIn(text, CONTACT_FORM_VOCABULARY.contact), source);
    collect(contactFormTermsIn(text, CONTACT_FORM_VOCABULARY.support), source);
    collect(contactFormTermsIn(text, CONTACT_FORM_VOCABULARY.send), source);
    for (const exclusion of EXCLUSION_PRIORITY)
      collect(contactFormTermsIn(text, CONTACT_FORM_VOCABULARY.exclusion[exclusion]), source);
  }
  const build = (
    classification: ContactFormClassification,
    exclusion: ContactFormExclusion | null,
  ): ContactFormPurpose => ({
    classification,
    exclusion,
    terms: sorted(terms).slice(0, CONTACT_FORM_COLLECTION_LIMITS.terms),
    sources: sorted(sources),
  });
  if (hasPassword) return build("excluded", "login");
  for (const exclusion of EXCLUSION_PRIORITY)
    if (CONTACT_FORM_VOCABULARY.exclusion[exclusion].some((term) => terms.has(term)))
      return build("excluded", exclusion);
  if (CONTACT_FORM_VOCABULARY.contact.some((term) => terms.has(term)))
    return build("contact", null);
  // Explicit support wording is more specific than the shape of the fields, so it is read before
  // the structural rule: a form that asks for assistance keeps its own apparent purpose.
  if (CONTACT_FORM_VOCABULARY.support.some((term) => terms.has(term)))
    return build("support", null);
  if (signals.hasMessageField) return build("contact", null);
  // A generic send verb is a weak signal: it needs an email-shaped field to mean a contact form.
  if (signals.hasEmailField && CONTACT_FORM_VOCABULARY.send.some((term) => terms.has(term)))
    return build("contact", null);
  return build("excluded", "not_a_contact_form");
}

export interface ContactFieldObservation {
  category: ContactFieldCategory;
  sources: ContactFormSource[];
}
export interface ContactFieldInput {
  /** Locked field type vocabulary: `text`, `email`, `tel`, `file`, `textarea`, `select`, ... */
  fieldType: string;
  /** Sanitized identifier from the locked whitelist, or `null`; never the raw attribute value. */
  safeName: string | null;
  autocomplete: string | null;
  /** Transient label text used for classification only: it is never retained in this stream. */
  label: string;
}
const isOneOf = (value: string | null, values: readonly string[]) =>
  value !== null && values.includes(value);
/**
 * Field category from the locked type, an `autocomplete` token and transient label wording.
 * A category is an apparent kind of data, never a statement about the person filling it in.
 */
export function contactFieldCategory(input: ContactFieldInput): ContactFieldObservation {
  const sources = new Set<ContactFormSource>();
  const found = (category: ContactFieldCategory, source: ContactFormSource) => {
    sources.add(source);
    return { category, sources: sorted(sources) };
  };
  if (input.fieldType === "file") return found("file", "field_shape");
  if (input.fieldType === "email" || input.autocomplete?.startsWith("email") === true)
    return found("email", "field_shape");
  if (input.fieldType === "tel" || input.autocomplete?.startsWith("tel") === true)
    return found("phone", "field_shape");
  if (input.fieldType === "textarea") return found("message", "field_shape");
  if (isOneOf(input.safeName, ["phone"])) return found("phone", "field_shape");
  if (isOneOf(input.safeName, ["email"])) return found("email", "field_shape");
  if (isOneOf(input.safeName, ["name", "first_name", "last_name"]))
    return found("name", "field_shape");
  if (isOneOf(input.safeName, ["message"])) return found("message", "field_shape");
  if (
    isOneOf(input.autocomplete, [
      "name",
      "given-name",
      "family-name",
      "additional-name",
      "nickname",
      "organization",
      "honorific-prefix",
      "honorific-suffix",
    ])
  )
    return found("name", "field_shape");
  const label = identifierText(input.label);
  for (const category of ["phone", "email", "name", "message"] as const)
    if (contactFormTermsIn(label, CONTACT_FORM_VOCABULARY.field[category]).length)
      return found(category, "control_label");
  return { category: "other", sources: sorted(sources) };
}

export interface ContactCheckboxObservation {
  purpose: ContactCheckboxPurpose;
  purposes: ContactCheckboxPurpose[];
  sources: ContactFormSource[];
}
/**
 * Apparent purpose of one checkbox or radio control, from its transient label and identifier words.
 * Two or more distinct purposes in the same control are reported as combined: that is an observation
 * about the markup, never a conclusion about the validity or the scope of a consent.
 */
export function contactCheckboxPurpose(input: {
  label: string;
  identifier: string;
}): ContactCheckboxObservation {
  const sources = new Set<ContactFormSource>();
  const purposes: ContactCheckboxPurpose[] = [];
  for (const purpose of ["privacy_acknowledgement", "marketing", "terms"] as const) {
    const fromLabel = contactFormTermsIn(input.label, CONTACT_FORM_VOCABULARY.checkbox[purpose]);
    if (fromLabel.length) sources.add("control_label");
    const fromIdentifier = contactFormTermsIn(
      identifierText(input.identifier),
      CONTACT_FORM_VOCABULARY.checkbox[purpose],
    );
    if (fromIdentifier.length) sources.add("control_attribute");
    if (fromLabel.length || fromIdentifier.length) purposes.push(purpose);
  }
  const [first] = purposes;
  return {
    purpose: purposes.length === 1 && first !== undefined ? first : "ambiguous",
    purposes,
    sources: sorted(sources),
  };
}

/** Generic anti-automation categories observed in an identifier, an attribute or a resource URL. */
export function antiAutomationSignals(value: string): ContactAntiAutomationSignal[] {
  const flattened = value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");
  if (!flattened) return [];
  const found: ContactAntiAutomationSignal[] = [];
  for (const signal of ["captcha", "antispam"] as const)
    if (ANTI_AUTOMATION_TOKENS[signal].some((token) => flattened.includes(token)))
      found.push(signal);
  return found;
}
/** `autocomplete` counts as present only with a meaningful value; `off` is not a hint. */
export function hasAutocompleteHint(value: string | undefined): boolean {
  const token = value?.trim().toLowerCase();
  return token !== undefined && token !== "" && token !== "off" && token !== "n/a";
}
/** Only a non-empty `aria-label` or `aria-labelledby` is an accessible-name association. */
export function ariaAssociationOf(input: {
  ariaLabel: string | undefined;
  ariaLabelledby: string | undefined;
}): "aria_label" | "aria_labelledby" | "none" {
  if (input.ariaLabel?.trim()) return "aria_label";
  if (input.ariaLabelledby?.trim()) return "aria_labelledby";
  return "none";
}
