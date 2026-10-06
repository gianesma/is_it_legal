# site-compliance-scanner

Base TypeScript per una piattaforma di audit tecnico informativo di siti web
pubblici. Mostrerà evidenze osservate, regole applicate, confidenza, rischi potenziali,
suggerimenti e verifiche umane. Non fornisce consulenza o certificazione legale.

La pagina iniziale funziona; l'URL non è inviato. Il worker valida la configurazione,
accoda ed esegue un job con fixture locali sintetiche e termina. È disponibile un trasporto HTTP reale come libreria Node, con
collector di trasporto e HTML statico a navigazione limitata. Nessun crawler completo, nessuna scansione
dall'interfaccia pubblica. La persistenza PostgreSQL e l'autenticazione senza password (disattivata
per default, senza provider email reale) esistono come librerie e route server, non come interfaccia.

## Setup locale

Usare preferibilmente Node.js 22 LTS (22.12 o successivo nella linea 22).
La base è verificata anche con Node 20.19.0 presente nell'ambiente iniziale;
`engines` dichiara i requisiti tecnici, non il ciclo di supporto di Node.
Il package manager è fissato a pnpm 10.34.5.

```sh
npm install --global pnpm@10.34.5
pnpm install --frozen-lockfile
pnpm dev
```

Aprire `http://localhost:3000`; interrompere con Ctrl+C. L'installazione globale
è opzionale: senza pnpm nel PATH usare `npm exec --yes --package=pnpm@10.34.5 -- pnpm <comando>`.
Non serve PostgreSQL per installazione, controlli, build o pagina iniziale.

Non sono richieste variabili d'ambiente. `.env.example` documenta i valori facoltativi.
Per il worker, copiarlo in `apps/worker/.env`; per future variabili server web,
in `apps/web/.env.local`. I comandi pnpm del worker vengono eseguiti nella sua directory.
Non copiare credenziali nel client o in variabili `NEXT_PUBLIC_*`.
`DATABASE_URL` resta facoltativa e non causa connessioni. Ogni futuro adapter dovrà
richiederla esplicitamente prima dell'uso. I parser Zod rifiutano valori invalidi
e riportano solo i nomi dei campi, mai i valori.

## Comandi

| Comando                 | Funzione                                                           |
| ----------------------- | ------------------------------------------------------------------ |
| `pnpm dev`              | Compila i pacchetti richiesti e avvia solo Next.js                 |
| `pnpm build`            | Compila tutti i pacchetti, worker e web                            |
| `pnpm lint`             | ESLint condiviso e regole Next.js                                  |
| `pnpm typecheck`        | Controlli strict dei sette workspace, inclusi i test               |
| `pnpm test`             | Vitest su sicurezza, environment, dominio e regole                 |
| `pnpm format`           | Formatta sorgenti, configurazioni e documenti                      |
| `pnpm format:check`     | Verifica Prettier senza modifiche                                  |
| `pnpm worker:check`     | Compila e valuta la fixture offline con l'entry dedicata, poi esce |
| `pnpm test:database`    | Suite PostgreSQL reale del pacchetto database (opt-in)             |
| `pnpm test:integration` | Suite PostgreSQL reale dell'autenticazione web (opt-in)            |
| `pnpm check:all`        | `pnpm check` più le due suite reali e `pnpm worker:check`          |

`pnpm check` esegue in sequenza formato, lint, typecheck, test e build. Le due
suite con PostgreSQL reale non partono senza il database di test dedicato e
vanno eseguite solo su di esso.

I pacchetti esportano JavaScript e dichiarazioni da `dist`; Turbo ne rispetta le
dipendenze. Dopo modifiche a un pacchetto condiviso durante `pnpm dev`, eseguire
`pnpm exec turbo run build --filter=@site-compliance/shared`
oppure riavviare `pnpm dev`. Per una libreria diversa cambiare il filtro.

## Organizzazione

```text
apps/
  web/                 Next.js App Router, React e Tailwind
  worker/              Node.js TypeScript, senza scansione reale
packages/
  shared/              Contratti Zod, URL, env e costanti
  scanner-core/        Orchestrazione, trasporto HTTP protetto e collector
  rules/               Catalogo tecnico, applicabilità e valutazione deterministica
  database/            Repository in memoria e PostgreSQL, migrazioni SQL
  ui/                  Button e Field
docs/
  product-scope.md
  architecture.md
  compliance-model.md
  security.md
```

Leggere [AGENTS.md](AGENTS.md), [architettura](docs/architecture.md) e
[sicurezza](docs/security.md) prima di estendere il motore.
La CI installa dal lockfile ed esegue formato, lint, typecheck, test e build.

## Versioni e compatibilità

Versioni fissate nei manifest e risolte in `pnpm-lock.yaml`: Next.js 16.3.5,
React 19.3.0, Tailwind 4.3.3, Turbo 2.10.13, TypeScript 5.9.3, Vitest 4.1.11,
Vite 7.3.6, ESLint 9.39.4, Prettier 3.9.8, Zod 4.6.5, ipaddr.js 2.5.0 e parse5 8.0.1.
Verificabili con `pnpm list -r --depth 0`.

TypeScript 5.9 rispetta il peer range di typescript-eslint 8.70.0 (<6.1).
Vitest 4 e Vite 7 supportano il Node installato. ESLint 9 è segnalato come fuori
supporto dal registro: rimane una dipendenza di sviluppo per compatibilità con i
plugin import/react/jsx-a11y di eslint-config-next 16.3.5, che rifiutano ESLint 10
con `strictPeerDependencies`. Aggiornarli insieme quando compatibili, senza
disattivare il controllo dei peer. Lo script postinstall di `unrs-resolver` non è
autorizzato; il resolver usa i binari opzionali distribuiti dal pacchetto, verificati
dal lint. Nessuna approvazione indiscriminata degli script d'installazione.

Configurazioni basate sulla documentazione ufficiale di
[Next.js ESLint](https://nextjs.org/docs/app/api-reference/config/eslint) e
[Tailwind PostCSS](https://tailwindcss.com/docs/installation/using-postcss).
Non è stato riutilizzato codice, branding o layout di altri prodotti.

## Trasporto HTTP e collector

L'ingresso pubblico è `@site-compliance/scanner-core/transport`, disponibile
soltanto con la condizione Node del package export; la risoluzione browser è negata.
La web-app non lo importa ed ESLint ne vieta l'importazione da apps/web.
Non è riesportato dall'ingresso principale di scanner-core.

API di libreria, da utilizzare nella futura orchestrazione controllata del worker:

```ts
import {
  createSecureHttpTransport,
  createTransportEvidenceCollector,
  SecureHttpUrl,
} from "@site-compliance/scanner-core/transport";

// Una sessione per scanJob, condivisa da tutte le sue richieste future.
const transport = createSecureHttpTransport();
// Quando il worker avrà autorizzato e schedulato il job:
const request = {
  url: SecureHttpUrl.parse(job.request.url),
  method: "GET" as const,
  signal,
};
// await transport.request(request);

// In alternativa, per la sola raccolta di trasporto, con sessione nuova per collect:
const collector = createTransportEvidenceCollector();
// await collector.collect(job, signal);
```

L'esempio è pseudocodice di integrazione, non un comando CLI operativo. `job` e
`signal` saranno forniti dall'orchestratore. Non eseguire entrambe le alternative
sullo stesso job senza una gestione condivisa del budget.

Il trasporto rifiuta DNS privato/misto, connessioni a peer inattesi, redirect
pericolosi, encoding diversi da identity e risposte oltre i budget. TCP usa
direttamente l'IP verificato; HTTP/TLS conservano Host e identità originali.
Nessun corpo, socket, stream o header grezzo viene restituito in SecureHttpResponse.
L'opzione consumeDocument consente al collector HTML di analizzare sincronicamente
un buffer temporaneo limitato e azzerato al termine; non è un artefatto conservabile.

Il collector conserva URL ridotti all'origine, catena di redirect, passaggio
HTTP→HTTPS osservato, stato, presenza HSTS, versione TLS, date essenziali del
certificato e byte letti. `data.partial` indica se la richiesta è stata interrotta;
`coverage` resta `partial` perché il sito non è stato analizzato integralmente.
Non è una valutazione normativa.

`pnpm test` include test offline con DNS/TCP/TLS simulati e parser HTTP Node
su socket in memoria. Nessun test usa Internet o autorizza reti private.
Vedere [sicurezza](docs/security.md) per limiti applicati e isolamento ancora
necessario. Il formato del collector di trasporto e il catalogo 1.0.0 sono invariati;
il trasporto ha due opzioni additive documentate sotto.

## Valutazione offline, senza AI

`pnpm worker:check` compila il percorso completo e valuta una fixture locale con
timestamp fissi: stampa `local_fixture_evaluated_no_scan`, catalogo 1.0.0 e quattro
controlli tecnici storici. Aggiunge catalogo 1.1.0 e quattro valutazioni documentali
UE/GB della fixture HTML di due pagine, con candidata privacy interna e form di contatto.
Non scansiona example.com, non legge URL dalla CLI e non resta attivo.
L'entry dedicata `check-entry.ts` non carica `.env` e non importa daemon, health,
executor o PostgreSQL: né la directory di lavoro né le variabili daemon/rete
dell'ambiente cambiano l'esito, che resta la stessa fixture con gli stessi default.
La valutazione è riproducibile e non usa SDK, modelli o servizi AI.

API pura dopo la raccolta, con job terminale `completed` o `partial`:

```ts
import { evaluateScanEvidence } from "@site-compliance/scanner-core";

// job, evidence e limitations sono dati già raccolti e validati, non URL da visitare.
const report = evaluateScanEvidence({
  job,
  evidence,
  evaluatedAt: "2026-09-19T09:02:00Z",
  limitations,
});
```

Il report 1.1.0 contiene versione del catalogo, applicabilità, riferimenti e stati
non determinabili. Sono ancora leggibili i report 1.0.0. Le baseline verificano
HTTPS finale, connessione TLS verificata, downgrade e presenza HSTS; non determinano
obblighi legali. Il matching geografico UE27/GB e `worldwide` non garantisce copertura
normativa. Dettagli e strategia di pubblicazione nel [modello](docs/compliance-model.md).

Il catalogo predefinito è 1.1.0: aggiunge soltanto reperibilità della candidata
privacy e presenza di un riferimento nella pagina di un possibile modulo di
contatto. Non verifica contenuto, validità del consenso, cookie o banner.
Usa l'indice multipagina calcolato una sola volta; fonti UE/ICO e data di revisione
2026-09-19 sono metadati fissi, mai richieste runtime. Per riprodurre il percorso
tecnico precedente passare `catalogVersion: "1.0.0"` a `evaluateScanEvidence`.
Non serve alcuna dipendenza o configurazione aggiuntiva.

I test includono il percorso collector → scanner-core → regole → report con IO
simulato, il worker locale, l'integrità del catalogo pubblicato e guardie contro
dipendenze AI/IO nel motore. Nessun test effettua richieste Internet.

## Collector HTML statico

Nuova API Node-only `@site-compliance/scanner-core/html`:

```ts
import { createStaticHtmlCollector } from "@site-compliance/scanner-core/html";

// Pseudocodice per il futuro worker autorizzato: nessuna CLI o API pubblica di scansione.
const collector = createStaticHtmlCollector({ clock: () => new Date().toISOString() });
// const result = await collector.collect(job, signal);
```

Nei test e nella fixture worker si inietta `transport: SecureHttpTransport`, senza
opzioni che disabilitino SSRF. Il percorso reale usa esclusivamente il trasporto
protetto, una sessione per raccolta. `parseHtmlDocument(document, context)` è il
parser puro; nessun modello AI, browser o codice remoto eseguito.

Le opzioni additive del trasporto sono `allowRedirect(target)` (sola restrizione,
sincrona) e `consumeDocument(document)` (consumo sincrono del corpo limitato, senza
conservazione). Senza queste opzioni il comportamento preesistente resta invariato.

La coda usa l'origine finale della homepage e priorità privacy/cookie/legal/terms/
contact, massimo 10 pagine/50 richieste. URL esterni solo registrati, query mai
seguite, action dei form note escluse. Nessun invio dei form o download di risorse.
HTML, valori di campi e script inline non compaiono nelle evidenze; restano hash,
metadati, candidati, strutture minimizzate, conteggi e motivi di mancata analisi.

È stato aggiunto `parse5@8.0.1` perché nel workspace non c'era un parser HTML:
parser HTML5 con tipi e una sola dipendenza transitiva (`entities@8.1.0`), senza
rete o browser. Versioni effettive nel lockfile; dettagli e assunzioni in
[architettura](docs/architecture.md), [sicurezza](docs/security.md) e
[modello delle evidenze](docs/compliance-model.md).

## Ciclo di vita asincrono offline

`@site-compliance/scanner-core/application` espone, solo in Node,
`createScanApplication({ repository, executor, id, claimToken, clock })`.
I metodi `submit`, `read` e `runNext` usano il port ScanRepository e un ScanExecutor
iniettato; nessun executor di rete è attivato implicitamente. Il repository
`createMemoryScanRepository` è esportato da `@site-compliance/database`.

`submit` accetta i campi ScanRequest più `catalogVersion` (default 1.1.0, anche
1.0.0 supportato) e `idempotencyKey` opzionale. Canonicalizza URL e mercati senza
rete; worldwide non si combina con mercati espliciti. La stessa chiave con
richiesta equivalente restituisce il job esistente, altrimenti un conflitto.
Senza chiave non si deduplica, neppure a URL identico. L'ambito attuale della
chiave è la singola istanza repository, non un utente autenticato.

Gli stati seguono i contratti esistenti: queued → running → completed/partial
oppure failed. Partial è un successo con report e copertura limitata, non un
errore. Stato e fase sono distinti; i risultati terminali non vengono riaccodati.
`runNext` restituisce null a coda vuota; un job failed restituito è un'esecuzione
gestita, mentre un errore operativo del servizio non garantisce finalizzazione.

`pnpm worker:check` verifica il percorso invio → acquisizione → collector HTML
offline → regole → report e aggiunge `queueFixture` all'output sintetico. Non
accetta URL CLI, non effettua rete e termina dopo la verifica della coda vuota.
La memoria è volatile e l'acquisizione atomica vale nella stessa istanza. Entrambi
gli adapter implementano lease, ownership, recupero e transizioni monotone.

## Persistenza PostgreSQL

`@site-compliance/database/postgres` espone pool e repository Node-only con
`pg@8.23.0`; `@types/pg@8.23.1` è solo per lo sviluppo. Richieste/report JSONB
validati convivono con colonne di scheduling, vincoli SQL e migrazioni forward-only
con SHA-256 e advisory lock transazionale. L'idempotenza concorrente usa UNIQUE
e ON CONFLICT; le claim usano FOR UPDATE SKIP LOCKED. Lease scadute sono recuperabili,
incrementano attempt e invalidano il vecchio owner, senza riacquisire job terminali.

Il default del worker rimane in memoria. Per scegliere PostgreSQL servono
`SCAN_REPOSITORY=postgresql` e `DATABASE_URL`; migrazioni esplicite prima del run-once.
Il worker acquisisce un solo job esistente, usa esclusivamente l'executor offline
e chiude il pool. Non inserisce job, non migra automaticamente, non abilita API/UI.

Comandi: `pnpm db:migrate`, `pnpm db:migrate:test`, `pnpm test:database` e
`pnpm check:all`. I test normali restano offline. La suite reale richiede
`TEST_DATABASE_URL` sul database esatto `site_compliance_scanner_test` e
`ALLOW_TEST_DATABASE_RESET=1`; pulisce esclusivamente gli oggetti del progetto in
quel database dedicato. La CI usa PostgreSQL 18.6 con healthcheck.

Docker/Compose e PostgreSQL locale non sono disponibili nell'ambiente di sviluppo
usato per questo incremento; nessun software di sistema è stato installato.
Schema, avvio su un server già disponibile, ruoli, lease, limiti, separazione tra
sviluppo/test/produzione e verifiche sono descritti in [docs/database.md](docs/database.md).

## Autenticazione senza password

Codice monouso via email e sessioni revocabili lato server, con Better Auth 1.7.7
(versione esatta, plugin Email OTP ufficiale) sopra il pool PostgreSQL condiviso:
nessun ORM, nessun pool per richiesta, nessuna migrazione automatica. È
disattivata per default (`AUTH_ENABLED=false`): senza opt-in non esiste route,
pool o sender. L'account interno resta opaco e l'email vive solo nel namespace di
autenticazione, mai in `scan_jobs`, report o log. **Nessun provider email reale è
configurato**: esiste solo l'adapter catturante dei test, e in produzione
l'autenticazione non può essere attivata senza un sender reale. Variabili in
`apps/web/.env.example`; architettura, dati personali, protezioni, limiti residui
e runbook di revoca in [docs/authentication.md](docs/authentication.md).
