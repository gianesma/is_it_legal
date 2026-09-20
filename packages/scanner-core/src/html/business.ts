import {
  DOCUMENT_INDICATORS,
  COMPANY_INDICATORS,
  normalizeWords,
  stableCompare,
} from "./policy.js";
import type {
  BusinessAddressComponent,
  BusinessAddressSignal,
  BusinessCandidateSource,
  BusinessContactFormat,
  BusinessContactKind,
  BusinessExclusion,
  BusinessIdentifierType,
  BusinessOrganisationSignal,
} from "@site-compliance/shared";

/**
 * Conservative IT/EN vocabulary of the additive business stream. Every entry is an exact,
 * high-precision phrase; nothing here is inferred, translated, expanded or fuzzy-matched.
 * A match is a presence observation only: it neither proves company identity or ownership
 * nor distinguishes a real legal notice from template, placeholder or newsletter text.
 */
export const BUSINESS_VOCABULARY = Object.freeze({
  /**
   * Legal-form tokens. Bare forms (`srl`, `spa`) are ambiguous in ordinary prose ("spa" also
   * names a wellness business), so every match stays a token observation, never a legal finding.
   */
  legalForms: Object.freeze([
    "s.r.l.",
    "srl",
    "s.r.l.s.",
    "srls",
    "s.p.a.",
    "spa",
    "s.a.s.",
    "sas",
    "s.n.c.",
    "snc",
    "societa a responsabilita limitata",
    "societa per azioni",
    "societa in accomandita semplice",
    "societa in nome collettivo",
    "societa cooperativa",
    "societa benefit",
    "cooperativa",
    "impresa individuale",
    "ditta individuale",
    "limited",
    "ltd",
    "llc",
    "plc",
    "gmbh",
    "sarl",
  ]),
  /** Labels that announce a company name without ever revealing it. */
  organisationLabels: Object.freeze([
    "ragione sociale",
    "denominazione sociale",
    "denominazione",
    "company name",
    "registered name",
    "registered company name",
    "legal name",
  ]),
  /** Registered-office and address labels; the first two are reused verbatim from the locked list. */
  registeredOffice: Object.freeze([
    ...COMPANY_INDICATORS.filter((term) => ["sede legale", "registered office"].includes(term)),
    "registered address",
  ]),
  /** Address shapes, never the address: only the presence of each typographic component counts. */
  streetTypes: Object.freeze([
    "via",
    "viale",
    "vicolo",
    "piazza",
    "piazzale",
    "corso",
    "strada",
    "largo",
    "street",
    "road",
    "avenue",
    "square",
    "lane",
    "drive",
    "boulevard",
  ]),
  countries: Object.freeze([
    "italia",
    "italy",
    "germania",
    "germany",
    "francia",
    "france",
    "spagna",
    "spain",
    "regno unito",
    "united kingdom",
    "svizzera",
    "switzerland",
    "austria",
    "paesi bassi",
    "netherlands",
    "belgio",
    "belgium",
  ]),
  /** Official-registry references, by name and by host of the linked registry. */
  registries: Object.freeze([
    "registro imprese",
    "registro delle imprese",
    "registro mercantile",
    "registro delle societa",
    "camera di commercio",
    "repertorio economico amministrativo",
    "companies house",
    "company register",
    "companies register",
    "commercial register",
    "business register",
    "handelsregister",
  ]),
  registryHosts: Object.freeze([
    "registroimprese.it",
    "infocamere.it",
    "companieshouse.gov.uk",
    "handelsregister.de",
  ]),
  /** Labels anchored to a contact number; a national number is only read next to one of these. */
  phoneLabels: Object.freeze([
    "tel",
    "telefono",
    "telefono fisso",
    "numero di telefono",
    "phone",
    "phone number",
    "telephone",
    "mobile",
    "cellulare",
    "fax",
  ]),
  /** Presence-only: none of these turns a collected signal into certain business proof. */
  copyright: Object.freeze([
    "copyright",
    "tutti i diritti riservati",
    "diritti riservati",
    "all rights reserved",
  ]),
  orderReference: Object.freeze([
    "numero ordine",
    "ordine numero",
    "order number",
    "numero cliente",
    "codice cliente",
    "customer number",
    "customer code",
    "numero fattura",
    "invoice number",
    "riferimento ordine",
    "order reference",
  ]),
  placeholder: Object.freeze([
    "lorem ipsum",
    "da compilare",
    "da completare",
    "inserire qui",
    "testo di esempio",
    "example text",
    "sample text",
    "your company name",
    "nome azienda esempio",
    "placeholder",
    "segnaposto",
    "da definire",
    "to be defined",
  ]),
});
export interface BusinessLabel {
  source: BusinessCandidateSource;
  value: string;
}
export interface BusinessMatch {
  terms: string[];
  sources: BusinessCandidateSource[];
}
export interface BusinessIdentifierObservation {
  identifierType: BusinessIdentifierType;
  /** Only an observed prefix is reported; it is never inferred from the number itself. */
  countryPrefix: string | null;
  /** Digits (or characters, for a tax code) observed, never their value. */
  tokenLength: number;
  formatValid: boolean;
}
export interface BusinessAddressObservation {
  signal: BusinessAddressSignal;
  components: BusinessAddressComponent[];
}
export interface BusinessContactObservation {
  kind: BusinessContactKind;
  format: BusinessContactFormat;
}
/** Deterministic precedence of the text-only exclusions; the caller adds `privacy_policy_scope`. */
const EXCLUSION_RULES: readonly [BusinessExclusion, readonly string[]][] = [
  ["placeholder_or_template", BUSINESS_VOCABULARY.placeholder],
  ["copyright_notice", BUSINESS_VOCABULARY.copyright],
  ["order_or_customer_reference", BUSINESS_VOCABULARY.orderReference],
];
const LETTERS = "\\p{L}\\p{N}";
const patterns = new Map<string, RegExp>();
/**
 * Whole-word pattern for an exact term, tolerant of punctuation between its words, so
 * `s.r.l.`/`S R L` and `p. iva`/`P IVA` are the same entry. Terms are never stemmed.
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
/** Vocabulary terms observed in the text, sorted; an empty list means no observation. */
export function businessTermsIn(text: string, terms: readonly string[]): string[] {
  const found = new Set<string>();
  for (const term of terms) if (patternFor(term).test(text)) found.add(term);
  return [...found].sort(stableCompare);
}
/** Bounded occurrence scan: the character offsets just after each match, in reading order. */
function matchOffsets(text: string, pattern: RegExp, limit: number): number[] {
  const global = new RegExp(pattern.source, `${pattern.flags}g`);
  const found: number[] = [];
  for (let match = global.exec(text); match && found.length < limit; match = global.exec(text))
    found.push(match.index + match[0].length);
  return found;
}
/** Text following a label, capped: an identifier is only read inside this window. */
function windowAfter(text: string, offset: number, size: number): string {
  return text.slice(offset, offset + size);
}
/**
 * Presence-only classification of business text. Copyright, order/customer, placeholder and
 * template wording is recorded as an exclusion, never as certain business proof.
 */
export function businessTextExclusion(text: string): BusinessExclusion | null {
  for (const [exclusion, terms] of EXCLUSION_RULES)
    if (terms.some((term) => patternFor(term).test(text))) return exclusion;
  return null;
}
/**
 * Legal notice / Impressum candidates, by visible text, accessible name, image alt or href
 * path. The vocabulary is the locked one, so this stream can never widen the catalog reading.
 */
export function businessLegalNoticeMatch(
  labels: readonly BusinessLabel[],
  href: string,
): BusinessMatch | null {
  const terms = new Set<string>();
  const sources = new Set<BusinessCandidateSource>();
  const collect = (text: string, source: BusinessCandidateSource) => {
    for (const term of businessTermsIn(text, DOCUMENT_INDICATORS.legal)) {
      terms.add(term);
      sources.add(source);
    }
  };
  for (const label of labels) collect(label.value, label.source);
  collect(pathOf(href), "href_path");
  if (!terms.size) return null;
  return { terms: [...terms].sort(stableCompare), sources: [...sources].sort(stableCompare) };
}
/** Official registry references: the registry name in the label/path, or an exact registry host. */
export function businessRegistryMatch(
  labels: readonly BusinessLabel[],
  href: string,
): BusinessMatch | null {
  const terms = new Set<string>();
  const sources = new Set<BusinessCandidateSource>();
  const collect = (text: string, source: BusinessCandidateSource) => {
    for (const term of businessTermsIn(text, BUSINESS_VOCABULARY.registries)) {
      terms.add(term);
      sources.add(source);
    }
  };
  for (const label of labels) collect(label.value, label.source);
  collect(pathOf(href), "href_path");
  const hostname = hostnameOf(href);
  if (hostname) {
    for (const host of BUSINESS_VOCABULARY.registryHosts)
      if (hostname === host || hostname.endsWith(`.${host}`)) {
        terms.add(host);
        sources.add("href_host");
      }
  }
  if (!terms.size) return null;
  return { terms: [...terms].sort(stableCompare), sources: [...sources].sort(stableCompare) };
}
/** Registry references found in page text rather than in a link. */
export function businessRegistryTerms(text: string): string[] {
  return businessTermsIn(text, BUSINESS_VOCABULARY.registries);
}
function pathOf(href: string): string {
  try {
    return decodeURIComponent(new URL(href).pathname);
  } catch {
    return "";
  }
}
function hostnameOf(href: string): string | null {
  try {
    return new URL(href).hostname.toLowerCase();
  } catch {
    return null;
  }
}
/** Technical presence of a company name: a legal form or an announcing label, never the name. */
export function businessOrganisationSignals(text: string): {
  signal: BusinessOrganisationSignal;
  terms: string[];
}[] {
  const signals: { signal: BusinessOrganisationSignal; terms: string[] }[] = [];
  const legalForms = businessTermsIn(text, BUSINESS_VOCABULARY.legalForms);
  if (legalForms.length) signals.push({ signal: "legal_form_token", terms: legalForms });
  const labels = businessTermsIn(text, BUSINESS_VOCABULARY.organisationLabels);
  if (labels.length) signals.push({ signal: "organisation_label", terms: labels });
  return signals;
}
const DIGITS = /(\d(?:[\s./-]?\d){5,14})/;
const TAX_CODE = /([A-Za-z]{6}\d{2}[A-Za-z]\d{2}[A-Za-z]\d{3}[A-Za-z])/;
const COMPANY_NUMBER = /([A-Za-z]{2}[\s-]?\d{6}(?:[\s-]?\d{2})?)/;
const PREFIX = /^\s*[-.:]?\s*([A-Z]{2})[\s-]*/;
const IDENTIFIER_WINDOW = 40;
/**
 * Fiscal and company identifiers, classified only by type, observed geographic prefix and
 * formal validity. The value is never returned, never stored and never hashed: a valid shape
 * is not authenticity, ownership or a registry verification.
 */
export function businessIdentifierSignals(text: string): BusinessIdentifierObservation[] {
  const found = new Map<string, BusinessIdentifierObservation>();
  const groups: readonly [BusinessIdentifierType, readonly string[]][] = [
    ["vat", ["partita iva", "p. iva", "vat", "vat id", "vat number", "vat no"]],
    ["tax_code", ["codice fiscale", "c.f.", "tax code", "fiscal code"]],
    [
      "company_registration_number",
      ["rea", "numero rea", "company number", "registration number", "registro imprese"],
    ],
  ];
  for (const [identifierType, labels] of groups)
    for (const label of labels) {
      for (const offset of matchOffsets(text, patternFor(label), 2)) {
        const window = windowAfter(text, offset, IDENTIFIER_WINDOW);
        const token =
          identifierType === "tax_code"
            ? (TAX_CODE.exec(window)?.[1] ?? DIGITS.exec(window)?.[1])
            : identifierType === "company_registration_number"
              ? (DIGITS.exec(window)?.[1] ?? COMPANY_NUMBER.exec(window)?.[1])
              : DIGITS.exec(window)?.[1];
        if (!token) continue;
        const digits = token.replace(/\D/g, "");
        const prefix = PREFIX.exec(window)?.[1] ?? null;
        const observation: BusinessIdentifierObservation = {
          identifierType,
          countryPrefix: identifierType === "vat" ? prefix : null,
          tokenLength: token.length,
          formatValid:
            identifierType === "vat"
              ? digits.length >= 8 && digits.length <= 12
              : identifierType === "tax_code"
                ? token.length === 16 || digits.length === 11
                : digits.length >= 6 && digits.length <= 10,
        };
        found.set(
          `${identifierType}:${observation.countryPrefix}:${observation.tokenLength}:${observation.formatValid}`,
          observation,
        );
      }
    }
  return [...found.values()].sort(
    (a, b) =>
      stableCompare(a.identifierType, b.identifierType) ||
      stableCompare(a.countryPrefix ?? "", b.countryPrefix ?? "") ||
      a.tokenLength - b.tokenLength ||
      Number(a.formatValid) - Number(b.formatValid),
  );
}
const POSTAL_CODE = /(?<![\d])\d{5}(?![\d])/;
const UK_POSTAL_CODE =
  /(?<![\p{L}\p{N}])[A-Za-z]{1,2}\d{1,2}[A-Za-z]?\s\d[A-Za-z]{2}(?![\p{L}\p{N}])/u;
const PROVINCE_CODE =
  /(?<![\d])\d{5}(?:\s*[-–]\s*[A-Z]{2}(?![\p{L}\p{N}])|\s+[\p{L}][\p{L}'’.\s-]{0,40}\(\s*[A-Z]{2}\s*\)(?![\p{L}\p{N}]))/u;
const STREET_NUMBER =
  /(?<![\p{L}\p{N}])(?:via|viale|vicolo|piazza|piazzale|corso|strada|largo|street|road|avenue|square|lane|drive|boulevard)\s+[\p{L}][\p{L}'’.-]*(?:\s+[\p{L}][\p{L}'’.-]*){0,4}\s*,?\s*(?:n\.?\s*)?\d{1,4}(?![\d])/iu;
/**
 * Registered-office and postal-address indicators. Only the presence of each typographic
 * component is retained: never the street, the civic number, the postal code or the country.
 */
export function businessAddressSignals(text: string): BusinessAddressObservation[] {
  const components = new Set<BusinessAddressComponent>();
  if (POSTAL_CODE.test(text) || UK_POSTAL_CODE.test(text)) components.add("postal_code_shape");
  if (PROVINCE_CODE.test(text)) components.add("province_code_shape");
  if (businessTermsIn(text, BUSINESS_VOCABULARY.countries).length)
    components.add("country_name_shape");
  const street = STREET_NUMBER.test(text);
  if (street) components.add("street_number_shape");
  const sorted = [...components].sort(stableCompare);
  const signals: BusinessAddressObservation[] = [];
  if (businessTermsIn(text, BUSINESS_VOCABULARY.registeredOffice).length)
    signals.push({ signal: "registered_office_label", components: sorted });
  if (street || (components.has("postal_code_shape") && components.has("province_code_shape")))
    signals.push({ signal: "postal_address_shape", components: sorted });
  return signals;
}
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
/** Only an explicit `+` prefix is a self-evident international shape, so `00743110157` is not one. */
const INTERNATIONAL_PHONE = /(?<![\d])\+\d(?:[\s./()-]?\d){5,14}/;
const LABELLED_PHONE = /(?<![\d])(?:\+\d|00\d{2}|\d)(?:[\s./()-]?\d){5,14}(?![\d])/;
/**
 * Presence of an email address or a phone number, by shape only. A number without an explicit
 * `+` prefix is read only next to an explicit phone label, so an order code, a fiscal identifier
 * or a registry number is never promoted to a contact; the address, the number and its digits
 * are never retained.
 */
export function businessContactSignals(text: string): BusinessContactObservation[] {
  const signals: BusinessContactObservation[] = [];
  if (EMAIL.test(text)) signals.push({ kind: "email", format: "mailbox_shape" });
  if (INTERNATIONAL_PHONE.test(text))
    signals.push({ kind: "phone", format: "international_shape" });
  else
    for (const label of BUSINESS_VOCABULARY.phoneLabels) {
      const labelled = matchOffsets(text, patternFor(label), 1)
        .map((offset) => windowAfter(text, offset, 30))
        .find((window) => /^\s*[-.:]?\s*\d/.test(window));
      if (labelled === undefined) continue;
      if (LABELLED_PHONE.test(labelled)) signals.push({ kind: "phone", format: "national_shape" });
      break;
    }
  return signals;
}
