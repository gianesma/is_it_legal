/**
 * Authored static corpus for the additive business stream. Expectations describe the signals the
 * pure parser must observe: never a legal finding, never company identity, ownership or
 * authenticity, and never an absence claim. No JavaScript, CSS, registry lookup, online
 * validation or external request is involved, and no company name, identifier value, address,
 * email or phone is retained.
 */
export const BUSINESS_CORPUS_ORIGIN = "https://example.com";
export const BUSINESS_CORPUS_TIME = "2026-09-21T09:00:00Z";
/** Present in fixture copy; never allowed to reach evidence. */
export const BUSINESS_PRIVATE_MARKERS = Object.freeze([
  "Giulia Rossi",
  "RSSGLI85M41H501Z",
  "giulia.rossi@example.org",
  "335 1234567",
  "info@acme.example",
  "Via Roma 12",
  "20121",
  "00743110157",
  "MI-1234567",
]);

export interface BusinessScenario {
  id: string;
  title: string;
  /** Body markup only; the test wraps it in a complete static document. */
  body: string;
  /** Document title and path, so the collected page role is reproducible. */
  documentTitle?: string;
  path?: string;
  expected: {
    pageRole: "legal_notice" | "privacy_policy" | "contact" | "other";
    legalReferences: {
      url: string;
      relation: string;
      terms: string;
      sources: string;
      exclusion: string | null;
    }[];
    organisation: {
      signal: string;
      terms: string;
      position: string;
      exclusion: string | null;
    }[];
    identifiers: {
      identifierType: string;
      countryPrefix: string | null;
      tokenLength: number;
      formatValid: boolean;
      exclusion: string | null;
    }[];
    addresses: { signal: string; components: string; position: string; exclusion: string | null }[];
    contacts: { kind: string; format: string; position: string; exclusion: string | null }[];
    registry: {
      terms: string;
      sources: string;
      relation: string | null;
      position: string | null;
      exclusion: string | null;
    }[];
    /** Non-empty per-page counters as `category:observed/retained`, in fixed category order. */
    counts: string;
    /** Sorted source names the page's business records were built from. */
    sources: string;
    truncated: boolean;
  };
  rationale: string;
}

const empty = {
  pageRole: "other",
  legalReferences: [],
  organisation: [],
  identifiers: [],
  addresses: [],
  contacts: [],
  registry: [],
  counts: "",
  sources: "",
  truncated: false,
} satisfies BusinessScenario["expected"];
/** Each paragraph carries one distinct fiscal identifier shape, so retention is what is tested. */
const vatParagraph = (index: number) => `<p>P. IVA ${String(10000000000 + index)}</p>`;

/** Exactly nine authored cases; each expectation is a bounded static observation. */
export const businessCorpus: readonly BusinessScenario[] = [
  {
    id: "complete-legal-notice",
    title: "Note legali completa",
    documentTitle: "Note legali",
    path: "/note-legali",
    body: `
      <footer>
        <p>Acme Industriale S.r.l. — Sede legale: Via Roma 12, 20121 Milano (MI), Italia</p>
        <p>P. IVA IT00743110157 — Codice Fiscale 00743110157 — REA MI-1234567</p>
        <p>Email: info@acme.example — Tel. +39 02 1234567</p>
        <p>Iscritta al Registro Imprese di Milano</p>
        <a href="/note-legali">Note legali</a>
        <a href="/privacy-policy">Privacy Policy</a>
        <a href="https://www.registroimprese.it/">Registro Imprese</a>
      </footer>`,
    expected: {
      ...empty,
      pageRole: "legal_notice",
      legalReferences: [
        {
          // The locked redaction does not read "legali" as a readable slug, so the path segment
          // is hashed: URL minimization is observed here exactly as the published stream does it.
          url: `${BUSINESS_CORPUS_ORIGIN}/redacted-fd431e848327`,
          relation: "internal",
          terms: "note legali",
          sources: "href_path,text",
          exclusion: null,
        },
      ],
      organisation: [
        { signal: "legal_form_token", terms: "s.r.l.", position: "footer", exclusion: null },
      ],
      identifiers: [
        {
          identifierType: "company_registration_number",
          countryPrefix: null,
          tokenLength: 7,
          formatValid: true,
          exclusion: null,
        },
        {
          identifierType: "tax_code",
          countryPrefix: null,
          tokenLength: 11,
          formatValid: true,
          exclusion: null,
        },
        {
          identifierType: "vat",
          countryPrefix: "IT",
          tokenLength: 11,
          formatValid: true,
          exclusion: null,
        },
      ],
      addresses: [
        {
          signal: "registered_office_label",
          components:
            "country_name_shape, postal_code_shape, province_code_shape, street_number_shape",
          position: "footer",
          exclusion: null,
        },
        {
          signal: "postal_address_shape",
          components:
            "country_name_shape, postal_code_shape, province_code_shape, street_number_shape",
          position: "footer",
          exclusion: null,
        },
      ],
      contacts: [
        { kind: "email", format: "mailbox_shape", position: "footer", exclusion: null },
        { kind: "phone", format: "international_shape", position: "footer", exclusion: null },
      ],
      registry: [
        {
          terms: "registro imprese, registroimprese.it",
          sources: "href_host,text",
          relation: "external",
          position: "footer",
          exclusion: null,
        },
        {
          terms: "registro imprese",
          sources: "text",
          relation: null,
          position: "footer",
          exclusion: null,
        },
        {
          terms: "registro imprese",
          sources: "text",
          relation: null,
          position: "footer",
          exclusion: null,
        },
      ],
      counts: "legal:1/1 organisation:1/1 identifier:3/3 address:2/2 contact:2/2 registry:3/3",
      sources: "href_host,href_path,text",
    },
    rationale:
      "A complete legal notice is still only a set of presence observations: the privacy link yields no business record, the registry link is an external reference and every value stays out of the evidence. The anchor text is page text too, so its registry wording is observed twice without ever retaining it.",
  },
  {
    id: "isolated-identifier",
    title: "Identificatore fiscale isolato",
    body: `<main><p>P. IVA 00743110157</p></main>`,
    expected: {
      ...empty,
      identifiers: [
        {
          identifierType: "vat",
          countryPrefix: null,
          tokenLength: 11,
          formatValid: true,
          exclusion: null,
        },
      ],
      counts: "identifier:1/1",
      sources: "text",
    },
    rationale:
      "Without an observed prefix the geographic component stays null: nothing is inferred from the number itself, and a formally valid shape proves no authenticity or ownership.",
  },
  {
    id: "contacts-only",
    title: "Solo contatti",
    body: `
      <footer>
        <p>info@acme.example</p>
        <p>Telefono: 02 1234567</p>
        <p>Tel. 02 87654321</p>
      </footer>`,
    expected: {
      ...empty,
      contacts: [
        { kind: "email", format: "mailbox_shape", position: "footer", exclusion: null },
        { kind: "phone", format: "national_shape", position: "footer", exclusion: null },
        { kind: "phone", format: "national_shape", position: "footer", exclusion: null },
      ],
      counts: "contact:3/3",
      sources: "text",
    },
    rationale:
      "A national number is only read next to an explicit phone label, and only its shape is retained: the address, the number and its digits never enter the evidence.",
  },
  {
    id: "placeholder-template",
    title: "Segnaposto e template",
    body: `
      <footer>
        <p>© 2025 Your Company Name S.r.l. — All rights reserved</p>
        <p>P. IVA inserire qui</p>
        <p>Ragione sociale: Nome azienda esempio</p>
        <p>Lorem ipsum dolor sit amet</p>
      </footer>`,
    expected: {
      ...empty,
      organisation: [
        {
          signal: "legal_form_token",
          terms: "s.r.l.",
          position: "footer",
          exclusion: "placeholder_or_template",
        },
        {
          signal: "organisation_label",
          terms: "company name",
          position: "footer",
          exclusion: "placeholder_or_template",
        },
        {
          signal: "organisation_label",
          terms: "ragione sociale",
          position: "footer",
          exclusion: "placeholder_or_template",
        },
      ],
      counts: "organisation:3/3",
      sources: "text",
    },
    rationale:
      "Template and placeholder wording is recorded as presence with an exclusion: it is never certain business proof, and an identifier label followed by placeholder text yields no identifier at all.",
  },
  {
    id: "external-registry-reference",
    title: "Riferimento a registro esterno",
    body: `
      <main>
        <p>Dati societari</p>
        <a href="https://www.companieshouse.gov.uk/company/12345678">Companies House</a>
      </main>`,
    expected: {
      ...empty,
      registry: [
        {
          terms: "companies house, companieshouse.gov.uk",
          sources: "href_host,text",
          relation: "external",
          position: "main",
          exclusion: null,
        },
        {
          terms: "companies house",
          sources: "text",
          relation: null,
          position: "main",
          exclusion: null,
        },
      ],
      counts: "registry:2/2",
      sources: "href_host,text",
    },
    rationale:
      "An official registry reference is an external link observation: no lookup is performed, no registry data is fetched and the linked record is never read. Both the anchor label and the exact registry host are kept as sources.",
  },
  {
    id: "personal-data-redaction",
    title: "Dati potenzialmente personali",
    body: `
      <footer>
        <p>Responsabile: Giulia Rossi — Codice Fiscale RSSGLI85M41H501Z</p>
        <p>Email: giulia.rossi@example.org — Cellulare: +39 335 1234567</p>
      </footer>`,
    expected: {
      ...empty,
      identifiers: [
        {
          identifierType: "tax_code",
          countryPrefix: null,
          tokenLength: 16,
          formatValid: true,
          exclusion: null,
        },
      ],
      contacts: [
        { kind: "email", format: "mailbox_shape", position: "footer", exclusion: null },
        { kind: "phone", format: "international_shape", position: "footer", exclusion: null },
      ],
      counts: "identifier:1/1 contact:2/2",
      sources: "text",
    },
    rationale:
      "A personal tax code, a personal mailbox and a personal number are classified by type, length and shape only: the values are never retained and never hashed.",
  },
  {
    id: "contact-page-internal-link",
    title: "Segnali distribuiti e riferimento interno",
    documentTitle: "Contatti",
    path: "/contatti",
    body: `
      <header><nav><a href="/note-legali">Note legali</a></nav></header>
      <main><p>Per informazioni scrivere a info@acme.example</p></main>`,
    expected: {
      ...empty,
      pageRole: "contact",
      legalReferences: [
        {
          url: `${BUSINESS_CORPUS_ORIGIN}/redacted-fd431e848327`,
          relation: "internal",
          terms: "note legali",
          sources: "href_path,text",
          exclusion: null,
        },
      ],
      contacts: [{ kind: "email", format: "mailbox_shape", position: "main", exclusion: null }],
      counts: "legal:1/1 contact:1/1",
      sources: "href_path,text",
    },
    rationale:
      "A legal notice reached by an internal link is an internal reference, kept with its sources and alternatives, while the contact signal is observed on the page itself.",
  },
  {
    id: "copyright-and-order-references",
    title: "Copyright e riferimenti d'ordine",
    body: `
      <footer>
        <p>© 2025 Acme S.r.l. — Tutti i diritti riservati</p>
        <p>Ordine numero 123456 — P. IVA 00743110157</p>
      </footer>`,
    expected: {
      ...empty,
      organisation: [
        {
          signal: "legal_form_token",
          terms: "s.r.l.",
          position: "footer",
          exclusion: "copyright_notice",
        },
      ],
      identifiers: [
        {
          identifierType: "vat",
          countryPrefix: null,
          tokenLength: 11,
          formatValid: true,
          exclusion: "order_or_customer_reference",
        },
      ],
      counts: "organisation:1/1 identifier:1/1",
      sources: "text",
    },
    rationale:
      "A copyright line and an order reference are recorded as excluded presence only: a legal form or an identifier near them is never treated as certain business proof.",
  },
  {
    id: "truncated-collection",
    title: "Raccolta troncata",
    body: `<main>${Array.from({ length: 25 }, (_, index) => vatParagraph(index)).join("")}</main>`,
    expected: {
      ...empty,
      identifiers: Array.from({ length: 20 }, () => ({
        identifierType: "vat",
        countryPrefix: null,
        tokenLength: 11,
        formatValid: true,
        exclusion: null,
      })),
      counts: "identifier:25/20",
      sources: "text",
      truncated: true,
    },
    rationale:
      "Retention limits are reported, never silent: 25 observed identifiers keep 20 records, the page declares truncation and an incomplete collection never implies absence.",
  },
];
