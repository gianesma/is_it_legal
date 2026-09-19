import type {
  ApplicabilityDecision,
  RuleEvaluation,
  ScanRequest,
  SiteEvidenceCategory,
} from "@site-compliance/shared";

export const CORPUS_TIME = "2026-09-19T10:00:00Z";
export const CORPUS_ORIGIN = "https://atelier.example";
export interface DocumentaryScenario {
  id: string;
  title: string;
  geography: Pick<ScanRequest, "operatorCountry" | "targetMarkets">;
  pages: Readonly<Record<string, string>>;
  collection: { status: "complete"; coverage: "partial"; pages: number };
  expected: {
    applicability: Record<
      "eu" | "gb",
      Extract<ApplicabilityDecision["reason"], "operator" | "target_market" | "outside_scope">
    >;
    privacy: RuleEvaluation["outcome"];
    contact: RuleEvaluation["outcome"];
    indexStatus: SiteEvidenceCategory["status"];
    preferredUrl: string | null;
    forms: number;
    privacyRationale: string;
    contactRationale: string;
  };
  rationale: string;
}

const page = (title: string, body: string) => `<!doctype html>
<html lang="it">
  <head><meta charset="utf-8"><title>${title}</title></head>
  <body>${body}</body>
</html>`;
const privacyPage = page(
  "Informazioni sul trattamento",
  `
  <main><h1>Informazioni sui dati personali</h1>
    <p>Atelier Dimostrativo usa le informazioni inviate per rispondere alle richieste.
    Questo testo è fittizio e non costituisce un modello di informativa.</p>
  </main><footer><a href="/">Home</a></footer>`,
);
const footer = '<footer><a href="/privacy">Privacy Policy</a></footer>';
const eu = {
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "FR" }],
} satisfies DocumentaryScenario["geography"];
const applicableEu = {
  eu: "operator",
  gb: "outside_scope",
} satisfies DocumentaryScenario["expected"]["applicability"];
const collectedPrivacy = {
  privacy: "no_concern_observed",
  contact: "not_applicable",
  indexStatus: "observed",
  preferredUrl: `${CORPUS_ORIGIN}/privacy`,
  forms: 0,
  privacyRationale: "Contenuto, correttezza e completezza giuridica non sono stati verificati",
  contactRationale: "Nessun modulo sufficientemente identificato",
} satisfies Omit<DocumentaryScenario["expected"], "applicability">;

/** Exactly six authored cases; expectations describe technical observations, not legal truth. */
export const documentCorpus: readonly DocumentaryScenario[] = [
  {
    id: "clear-privacy",
    title: "Privacy chiara",
    geography: { operatorCountry: "GB", targetMarkets: [{ kind: "country", countryCode: "IT" }] },
    pages: {
      [`${CORPUS_ORIGIN}/`]: page(
        "Atelier Dimostrativo",
        `<main><h1>Laboratori creativi</h1><p>Scopri le nostre attività dimostrative.</p></main>${footer}`,
      ),
      [`${CORPUS_ORIGIN}/privacy`]: privacyPage,
    },
    collection: { status: "complete", coverage: "partial", pages: 2 },
    expected: { ...collectedPrivacy, applicability: { eu: "target_market", gb: "operator" } },
    rationale:
      "Link riconosciuto nel footer e pagina interna analizzata: reperibilità tecnica osservata per mercato UE e sede GB.",
  },
  {
    id: "alternative-label",
    title: "Etichetta alternativa",
    geography: eu,
    pages: {
      [`${CORPUS_ORIGIN}/`]: page(
        "Atelier Dimostrativo",
        '<main><h1>Benvenuti</h1></main><footer><a href="/protezione-dei-dati">Protezione dei dati</a></footer>',
      ),
      [`${CORPUS_ORIGIN}/protezione-dei-dati`]: privacyPage,
    },
    collection: { status: "complete", coverage: "partial", pages: 2 },
    expected: {
      ...collectedPrivacy,
      applicability: applicableEu,
      privacy: "potential_concern",
      indexStatus: "not_observed",
      preferredUrl: null,
      privacyRationale: "sole pagine analizzate",
    },
    rationale:
      "La pagina viene analizzata ma né etichetta né percorso contengono indicatori privacy supportati: falso negativo di riconoscimento noto, non prova di assenza del documento.",
  },
  {
    id: "external-privacy",
    title: "Informativa esterna",
    geography: { operatorCountry: "GB", targetMarkets: [{ kind: "country", countryCode: "GB" }] },
    pages: {
      [`${CORPUS_ORIGIN}/`]: page(
        "Atelier Dimostrativo",
        '<main><h1>Attività</h1></main><footer><a href="https://documents.example/privacy">Privacy Policy</a></footer>',
      ),
    },
    collection: { status: "complete", coverage: "partial", pages: 1 },
    expected: {
      ...collectedPrivacy,
      applicability: { eu: "outside_scope", gb: "operator" },
      privacy: "manual_review_required",
      indexStatus: "referenced_only",
      preferredUrl: "https://documents.example/privacy",
      privacyRationale: "collegamento esterno",
    },
    rationale:
      "Il collegamento esterno viene registrato senza visitarlo; il contenuto non è verificato.",
  },
  {
    id: "privacy-not-observed",
    title: "Informativa non osservata",
    geography: eu,
    pages: {
      [`${CORPUS_ORIGIN}/`]: page(
        "Atelier Dimostrativo",
        "<main><h1>Laboratori</h1><p>Presentazione delle attività.</p></main><footer>Atelier Dimostrativo</footer>",
      ),
    },
    collection: { status: "complete", coverage: "partial", pages: 1 },
    expected: {
      ...collectedPrivacy,
      applicability: applicableEu,
      privacy: "potential_concern",
      indexStatus: "not_observed",
      preferredUrl: null,
      privacyRationale: "sole pagine analizzate",
    },
    rationale:
      "La coda limitata è completa ma non contiene candidati: solo possibile problema nelle pagine analizzate.",
  },
  {
    id: "contact-form",
    title: "Modulo di contatto",
    geography: eu,
    pages: {
      [`${CORPUS_ORIGIN}/`]: page(
        "Contatta Atelier Dimostrativo",
        `
        <main><h1>Scrivici</h1><form action="/send-message" method="post">
          <label>Nome<input type="text" name="name" required></label>
          <label>Email<input type="email" name="email" required></label>
          <label>Messaggio<textarea name="message" required></textarea></label>
          <button type="submit">Invia</button>
        </form></main>${footer}`,
      ),
      [`${CORPUS_ORIGIN}/privacy`]: privacyPage,
    },
    collection: { status: "complete", coverage: "partial", pages: 2 },
    expected: {
      ...collectedPrivacy,
      applicability: applicableEu,
      contact: "no_concern_observed",
      forms: 1,
      contactRationale: "stessa pagina",
    },
    rationale:
      "Nome/email e messaggio identificano prudentemente il form; il footer documenta soltanto un riferimento sulla stessa pagina, non consenso o adeguatezza giuridica.",
  },
  {
    id: "false-contact",
    title: "Falso contatto",
    geography: eu,
    pages: {
      [`${CORPUS_ORIGIN}/`]: page(
        "Cerca un laboratorio",
        `
        <main><h1>Cerca nel catalogo</h1><form action="/search" method="get">
          <label>Ricerca<input type="search" name="q"></label>
          <button type="submit">Cerca</button>
        </form></main>${footer}`,
      ),
      [`${CORPUS_ORIGIN}/privacy`]: privacyPage,
    },
    collection: { status: "complete", coverage: "partial", pages: 2 },
    expected: {
      ...collectedPrivacy,
      applicability: applicableEu,
      forms: 1,
      contactRationale: "ricerca escluso",
    },
    rationale:
      "Un campo search non è un modulo di contatto: nessun obbligo di consenso viene dedotto e la action non viene inviata.",
  },
];
