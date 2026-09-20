/**
 * Authored static corpus for Cookie Policy and consent markup. Expectations describe the signals
 * the pure parser must observe: never a compliance verdict. An observed banner or an observed
 * "accept/reject" pair proves neither valid consent nor a violation, and a static absence proves
 * nothing about the real page. No JavaScript, CSS, subresource, cookie or header is involved.
 */
export const CONSENT_CORPUS_ORIGIN = "https://example.com";
export const CONSENT_CORPUS_TIME = "2026-09-20T09:00:00Z";
/** Present in fixture copy; never allowed to reach evidence. */
export const CONSENT_PRIVATE_MARKERS = Object.freeze([
  "zqx-notice-marker",
  "giulia.rossi@example.org",
  "335 1234567",
]);

export interface ConsentScenario {
  id: string;
  title: string;
  /** Body markup only; the test wraps it in a complete static document. */
  body: string;
  expected: {
    cookieCandidates: {
      url: string;
      relation: "internal" | "external";
      sources: string;
      exclusion: string | null;
    }[];
    containers: {
      visible: boolean;
      signals: string;
      actions: string;
      controls: number;
      checkbox: boolean;
    }[];
    standaloneActions: { action: string; label: string }[];
    cmpHints: { element: string; tokens: string }[];
    consent: { observed: number; retained: number };
    pageTruncated: boolean;
    analysisStatus: "complete" | "partial";
  };
  rationale: string;
}

const empty = {
  cookieCandidates: [],
  containers: [],
  standaloneActions: [],
  cmpHints: [],
  consent: { observed: 0, retained: 0 },
  pageTruncated: false,
  analysisStatus: "complete",
} satisfies ConsentScenario["expected"];
/** Eleven identical accept-only banners: only the retention limit distinguishes them. */
const acceptOnlyBanner = (index: number) =>
  `<div id="cookie-banner-${index}"><button type="button">Accetta</button></div>`;

/** Exactly eight authored cases; each expectation is a bounded static observation. */
export const consentCorpus: readonly ConsentScenario[] = [
  {
    id: "internal-policy",
    title: "Policy interna",
    body: `
      <header><nav aria-label="Menu"><a href="/">Home</a></nav></header>
      <main><h1>Laboratori</h1><p>zqx-notice-marker</p></main>
      <footer>
        <a href="/cookie-policy">Cookie Policy</a>
        <a href="/cookies"><img src="/cookie.svg" alt="Cookie"></a>
      </footer>`,
    expected: {
      ...empty,
      cookieCandidates: [
        {
          url: `${CONSENT_CORPUS_ORIGIN}/cookie-policy`,
          relation: "internal",
          sources: "href_path,text",
          exclusion: null,
        },
        {
          url: `${CONSENT_CORPUS_ORIGIN}/cookies`,
          relation: "internal",
          sources: "image_alt",
          exclusion: null,
        },
      ],
    },
    rationale:
      "Riuso dell'indice e della priorità esistenti: il candidato nasce dal testo visibile, dal percorso o dall'alt dell'immagine, con la fonte che lo ha determinato. La pagina resta nel perimetro della raccolta, non del giudizio.",
  },
  {
    id: "external-reference",
    title: "Riferimento esterno",
    body: `
      <main><h1>Attività</h1></main>
      <footer><a href="https://legal.example/cookie-policy">Cookie Policy</a></footer>`,
    expected: {
      ...empty,
      cookieCandidates: [
        {
          url: "https://legal.example/cookie-policy",
          relation: "external",
          sources: "href_path,text",
          exclusion: "external_origin",
        },
      ],
    },
    rationale:
      "Il collegamento esterno viene registrato e non seguito: nessuna risorsa remota viene scaricata e il contenuto non è verificato.",
  },
  {
    id: "complete-choices",
    title: "Banner con scelte complete",
    body: `
      <main><h1>Negozio</h1></main>
      <div id="cookie-banner" role="dialog" aria-modal="true">
        <p>Usiamo cookie tecnici e di misurazione. Scrivici a giulia.rossi@example.org oppure al 335 1234567.</p>
        <button type="button">Accetta tutti i cookie</button>
        <button type="button">Rifiuta tutti</button>
        <button type="button">Preferenze cookie</button>
        <button type="button">Chiudi</button>
      </div>`,
    expected: {
      ...empty,
      containers: [
        {
          visible: true,
          signals: "aria:modal,id:banner,id:cookie,role:dialog",
          actions: "accept,close,preferences,reject",
          controls: 4,
          checkbox: false,
        },
      ],
      consent: { observed: 1, retained: 1 },
    },
    rationale:
      "Quattro azioni distinguibili osservate e ordinate in modo deterministico. La presenza di alternative non dimostra un consenso valido né un banner conforme: nessun verdetto viene emesso qui.",
  },
  {
    id: "accept-only",
    title: "Solo accetta",
    body: `
      <main><h1>Catalogo</h1></main>
      <div class="cc-window cookie-consent"><button type="button">Accetta</button></div>`,
    expected: {
      ...empty,
      containers: [
        {
          visible: true,
          signals: "class:consent,class:cookie",
          actions: "accept",
          controls: 1,
          checkbox: false,
        },
      ],
      consent: { observed: 1, retained: 1 },
    },
    rationale:
      "Dell'id/class si conservano solo i token del vocabolario, mai il valore grezzo. Una sola azione di accettazione è un'osservazione: non prova un consenso invalido e l'assenza di alternative non è dedotta dal solo markup.",
  },
  {
    id: "navigation-false-positive",
    title: "Falso positivo di navigazione",
    body: `
      <header><nav aria-label="Navigazione principale">
        <a href="/preferenze-cookie">Preferenze cookie</a>
        <a href="/ricette-biscotti">Biscotti della casa</a>
      </nav></header>
      <main><h1>Ricette</h1></main>`,
    expected: {
      ...empty,
      standaloneActions: [{ action: "preferences", label: "Preferenze cookie" }],
    },
    rationale:
      "Una voce che apre le impostazioni non è un documento informativo: esclusa dai candidati e registrata solo come controllo di preferenze. Il link culinario non produce alcun segnale e nessun contenitore viene osservato.",
  },
  {
    id: "ambiguous-markup",
    title: "Markup ambiguo",
    body: `
      <main><h1>Assistenza</h1></main>
      <div id="cookie-banner" hidden>
        <button type="button">Accetta tutti</button>
        <button type="button">Rifiuta tutti</button>
      </div>
      <div class="cookie-note">
        <button type="button">Maggiori informazioni</button>
        <span hidden><button type="button">Accetta cookie</button></span>
      </div>
      <button type="button">Accetta</button>`,
    expected: {
      ...empty,
      containers: [
        {
          visible: false,
          signals: "id:banner,id:cookie",
          actions: "accept,reject",
          controls: 2,
          checkbox: false,
        },
        { visible: true, signals: "class:cookie", actions: "", controls: 1, checkbox: false },
      ],
      consent: { observed: 2, retained: 2 },
    },
    rationale:
      'Il contenitore statico è riportato con la sua visibilità dichiarata; i sottalberi nascosti non vengono letti; un pulsante che dice solo "Accetta" fuori da un contenitore non è un\'azione di consenso e non produce record.',
  },
  {
    id: "static-cmp",
    title: "CMP statico",
    body: `
      <main><h1>Negozio</h1></main>
      <footer>
        <script src="https://cdn.example.net/lib/cookie-consent.js"></script>
        <iframe src="https://consent.example.net/banner" title="Consenso"></iframe>
        <script>window.zqx-notice-marker = 1;</script>
      </footer>`,
    expected: {
      ...empty,
      cmpHints: [
        { element: "script", tokens: "consent,cookie" },
        { element: "iframe", tokens: "banner,consent" },
      ],
    },
    rationale:
      "Indicatori generici ricavati solo dagli URL delle risorse esterne: nessun nome di fornitore, nessun URL nel record del suggerimento e nessuna lettura dello script inline, che resta solo conteggiato e hashato.",
  },
  {
    id: "incomplete-collection",
    title: "Raccolta incompleta",
    body: `
      <main><h1>Cronologia</h1></main>
      ${Array.from({ length: 11 }, (_, index) => acceptOnlyBanner(index + 1)).join("\n      ")}`,
    expected: {
      ...empty,
      containers: Array.from({ length: 10 }, () => ({
        visible: true,
        signals: "id:banner,id:cookie",
        actions: "accept",
        controls: 1,
        checkbox: false,
      })),
      consent: { observed: 11, retained: 10 },
      pageTruncated: true,
      analysisStatus: "partial",
    },
    rationale:
      "Undici contenitori qualificati, dieci conservati: il limite viene dichiarato e la raccolta resta parziale. Il troncamento riguarda ciò che è stato osservato, non l'assenza reale di banner sul sito.",
  },
];
