# Architettura

Il [contratto HTTP scansioni v1](scan-api-v1.md) definisce DTO e presenter puri
per gli endpoint v1, implementati in `apps/web` ma disabilitati per default e
collegati a PostgreSQL solo quando abilitati.

## Confini e dipendenze

| Modulo       | Responsabilità                                                 | Dipendenze interne                        |
| ------------ | -------------------------------------------------------------- | ----------------------------------------- |
| web          | Presentazione e future API; nessuna richiesta al sito inserito | shared, ui                                |
| worker       | Composizione run-once su coda/fixture offline                  | scanner-core, shared, database            |
| scanner-core | Job, application service, report, trasporto e collector        | shared, rules, database (porta tipizzata) |
| rules        | Valutazioni pure con applicabilità esplicita                   | shared                                    |
| database     | Porta repository, memoria, PostgreSQL e migrazioni separate    | shared                                    |
| shared       | Schemi e tipi di dominio, environment, policy URL              | Nessuna                                   |
| ui           | Primitivi React essenziali                                     | Nessuna                                   |

Ogni workspace espone solo il proprio export pubblico. I pacchetti compilano ESM
e dichiarazioni TypeScript in `dist` con tsc. Gli import relativi usano `.js` per
funzionare nel worker Node compilato; Next.js usa la risoluzione Bundler. Turbo
compila `^build` prima di build, typecheck e test dipendenti. Non sono richiesti
alias TypeScript che funzionino solo nell'editor.

TypeScript strict e configurazione ESLint/Prettier comuni sono alla root.
Next usa App Router, componenti server e PostCSS per Tailwind 4; niente file di
configurazione Tailwind 3 o `next lint`. I soli componenti UI sono `Button` e `Field`.
Non sono caricati font, immagini o script remoti.

## Flusso futuro e stato attuale

Futuro: input validato → creazione job → coda → worker → raccolta evidenze tramite
adapter protetto → selezione/versionamento regole → valutazioni → report persistito.
Oggi sono implementati i contratti di questi confini, `createScanJob`, `evaluateRule`,
`evaluateCatalog`, `assembleScanReport` ed `evaluateScanEvidence`. La porta `EvidenceCollector` ha implementazioni
per il trasporto HTTP e per HTML statico con navigazione limitata; nessun endpoint web riceve URL e nessuna coda collega
la homepage al worker.

Il worker carica l'eventuale `.env` locale con l'API Node, valida configurazione,
valuta fixture sintetiche locali di regole e raccolta HTML attraverso scanner-core, stampa versione del
catalogo, conteggi e limiti senza URL o segreti ed esce. Il default resta in memoria.

Con `WORKER_RUN_DAEMON=true` e `SCAN_NETWORK_ENABLED=true` il worker esegue un
loop persistente esclusivamente su PostgreSQL (`SCAN_REPOSITORY=postgresql`,
mai fallback in memoria): claim atomico a concorrenza 1, fasi monotone, una sola
sessione di trasporto per scansione con i budget SSRF definiti, heartbeat della
lease senza rinnovi sovrapposti, backoff limitato su coda vuota ed errori
repository transitori, log strutturati minimi (job ID/stato, mai URL o segreti).
Su SIGINT/SIGTERM smette di acquisire, interrompe il job attivo via
`AbortController`, chiude il pool e termina; il job resta recuperabile alla
scadenza della lease. Entrambi gli opt-in sono obbligatori e i default sono
disabilitati: l'isolamento egress/firewall del processo resta un requisito
infrastrutturale ancora aperto prima di qualsiasi uso pubblico.

### Pool PostgreSQL condiviso del web

Il confine HTTP usa un solo pool/repository per processo web, inizializzato
lazy alla prima richiesta abilitata e deduplicato tramite promise condivisa
(stato su `globalThis` tipizzato, compatibile con l'hot reload di sviluppo);
nessuna connessione durante import, build o con `SCAN_API_ENABLED=false`.
I fallimenti di inizializzazione azzerano lo stato per un retry e le richieste
rispondono `503` senza dettagli. Il pool non viene mai chiuso per singola
richiesta: esiste un `dispose` idempotente riservato a test/smoke e shutdown
controllato. I limiti del pool restano quelli conservativi esistenti
(`max` 4, connection timeout 5 s, idle 10 s) senza nuove variabili env. Il
pool del worker resta separato da quello del web.

### Smoke test end-to-end locale

`pnpm smoke:e2e` verifica l'intero flusso completamente offline: API HTTP reale
su `127.0.0.1` (porta dinamica), PostgreSQL reale, worker come processo daemon
reale. Usa esclusivamente l'executor fixture locale deterministico
(`WORKER_FIXTURE_EXECUTOR=true`, rifiutato in produzione) e un database
dedicato temporaneo `scan_smoke_*` creato e cancellato dal test stesso; non
tocca database preesistenti e non effettua richieste Internet. Richiede
PostgreSQL locale attivo con la configurazione di test (`TEST_DATABASE_URL`,
`ALLOW_TEST_DATABASE_RESET=1`). Questa modalità è distinta dalla modalità di
rete reale, che resta esclusa finché `SCAN_NETWORK_ENABLED=true` e l'isolamento
egress non saranno verificati.

## Decisioni deliberate

- PostgreSQL persiste il lifecycle tramite pg, senza ORM. Schema SQL, vincoli,
  indici e migrazioni sono separati dal runtime, descritti in [database.md](database.md).
- Zod è una dipendenza runtime per validare input, report ed env e derivarne i tipi.
- ipaddr.js centralizza il parsing/classificazione IPv4/IPv6, evitando una policy
  basata solo su regex. Sono comunque obbligatori pinning ed egress isolation.
- HTTP/TLS/DNS usano esclusivamente moduli nativi Node, senza dipendenze aggiuntive.
  Nessun browser automation, SDK AI o provider esterno.
- I selettori sono segnaposto; codici paese validati nel formato alpha-2, non ancora
  contro un catalogo ISO completo. Il registro di applicabilità supporta UE27 e GB
  soltanto per il matching degli ambiti, senza implicare copertura normativa.
- Nessuna mappatura automatica tra paese del gestore, mercato e legge applicabile.
- Il nome provvisorio di prodotto è una costante; i nomi dei workspace sono tecnici.

## Configurazione e verifica

Parser distinti per web, worker e database; nessuna credenziale nel client. Valori
di concorrenza worker e rate limiting globale sono validati ma non applicati senza
coda/scheduler. Il trasporto applica invece i budget e la concorrenza della singola
sessione. Il worker può partire senza un database.

Il comando one-shot locale richiede sempre la dichiarazione esplicita di URL, sede legale
e mercati: nessun valore predefinito, nessuna deduzione dal dominio o dal contenuto
raccolto, nessun completamento dei mercati dalla sede e nessuna ricerca esterna. I codici
seguono gli stessi schemi del POST API, `worldwide` conserva la semantica e le
incompatibilità del contratto condiviso e una dichiarazione assente o non valida fallisce
prima di allowlist, DNS, pool e rete. La submission validata e risolta è quella persistita
e usata per applicabilità, idempotenza e report; il dry-run la valida per intero senza
rete, pool o repository.

La CI usa Node 22 e pnpm fissato in packageManager, installazione frozen,
Prettier, ESLint, typecheck, Vitest e build Next/worker. I test usano evidenze e
resolver sintetici: nessun sito pubblico è interrogato. Solo la suite separata
`test:database` richiede PostgreSQL; la CI usa un service 18.6 con healthcheck.
I limiti SSRF ancora da implementare sono elencati in [security.md](security.md).

## Confine Node di rete

`src/transport/index.ts` è esposto solo come subpath `/transport` con condizione
`node` e `browser: null`. Non viene importato dal barrel principale, né dal web.
`contracts.ts` definisce SecureHttpUrl, SecureHttpRequest, SecureHttpResponse,
SecureHttpTransport, SecureTransportError e metadati filtrati. Nessun contratto
di trasporto viene cambiato dal motore delle regole.

`engine.ts` orchestra policy, budget per sessione, redirect e consumo del corpo.
`native.ts` è l'unica implementazione che apre DNS/socket: Resolver resolve4/resolve6,
TCP verso IP letterale, verifica peer, eventuale TLS e nuovo Agent HTTP che
restituisce esclusivamente il socket già verificato. `control.ts` gestisce deadline,
cancellazione e confronto indirizzi. Non c'è una seconda risoluzione HTTP autonoma.

`ports.ts` descrive le dipendenze IO interne, non esportate dal package. I test
sostituiscono queste dipendenze oppure i moduli DNS/TCP/TLS, senza cambiare la policy
pubblica. Un ulteriore livello di test usa il parser HTTP reale su socket in memoria,
senza listener o porte locali. Le factory pubbliche non accettano override di rete.

`collector.ts` implementa EvidenceCollector senza salvare il corpo. La catena di hop
usa campi scalari `hop.N.*`, compatibili con ObservedEvidence.data; ID randomUUID,
collector `http-transport@1.0.0`, timestamp e metadati parziali in caso di errore.
L'indicatore `coverage: partial` riguarda l'audit complessivo; `data.partial`
distingue raccolta HTTP completata da interrotta. Un errore prima dell'avvio non
genera evidenze inventate. Il collector non valuta regole: la valutazione avviene
separatamente sui suoi dati già raccolti.

L'istanza di trasporto mantiene budget e deadline dall'inizio della prima richiesta.
Non deve essere condivisa tra job né ricreata per aggirare i limiti dello stesso job.
Il collector crea una sessione per invocazione. I socket sono chiusi a ogni hop,
anche dopo errori o cancellazione; non esiste un pool o una sessione autenticata.

## Motore deterministico e decisione: nessuna AI a runtime

L'MVP funziona interamente senza AI nelle scansioni. Non sono presenti provider,
SDK LLM, modelli locali, prompt runtime, embedding, archivi vettoriali, env AI o
classificazioni generate da modelli. Una futura analisi opzionale dovrà essere
separata dalle evidenze e dalle valutazioni deterministiche; oggi non esistono
interfacce o implementazioni speculative per tale analisi.

`packages/rules` dipende solo da shared, non da Node networking, Next.js o database:

1. `catalog.ts` valida e congela metadati e associazioni con i valutatori.
2. `applicability.ts` risolve stato, validità e ambito dichiarato usando il registro
   geografico versionato. Non deduce leggi applicabili dal paese.
3. `engine.ts` valida job/evidenze, congela copie degli input, ordina le regole per
   ID e usa timestamp espliciti; nessun clock, UUID, retry o accesso di rete.
4. `technical.ts` interpreta esclusivamente `http-transport@1.0.0`, con verifica
   di origine e coerenza della catena. Disponibilità dei campi e precondizioni
   specifiche sono controllate dai singoli valutatori, oltre ai tipi di evidenza
   richiesti dal motore. Nessun dato mancante viene simulato.
5. Il report 1.1.0 conserva applicabilità, versioni, riferimenti, conteggi per stato,
   rischio tecnico massimo e incertezze. Gli schemi verificano la coerenza del riepilogo.
6. `consent.ts` pubblica il catalogo additivo 1.2.0 (otto regole vincolate più quattro
   regole di consenso UE27/GB) e replica byte per byte le closure documentali bloccate;
   `consent-evaluation.ts` contiene solo logica pura e prudente sul flusso
   `html-consent`, senza IO, clock o ordine-dipendenza.
7. `business.ts` pubblica il catalogo additivo 1.3.0 (dodici regole vincolate più
   quattro regole aziendali UE27/GB) e replica byte per byte le closure documentali e
   di consenso; `business-evaluation.ts` contiene solo logica pura e prudente sul
   flusso `html-business`, con la sede come unico segnale prudente di pertinenza.
8. `contact-form.ts` pubblica il catalogo additivo 1.4.0 (sedici regole vincolate più
   quattro regole contact-form UE27/GB e una baseline tecnica globale condivisa sulla
   configurazione di invio) e replica byte per byte le closure documentali, di
   consenso e aziendali; `contact-form-evaluation.ts` contiene solo logica pura e
   prudente sul flusso `html-contact-form`: sono valutati solo i moduli classificati
   contact o support e nessun esito dipende dall'ordine delle evidenze.

`scanner-core.evaluateScanEvidence` assembla il report senza contenere il catalogo
né importare client di rete dal proprio ingresso principale. L'ingresso additivo
`@site-compliance/scanner-core/consent.evaluateConsentScanEvidence` estende la stessa
orchestrazione al catalogo 1.2.0 senza toccare il barrel bloccato, che resta l'unico
percorso di replay 1.0.0/1.1.0. Il worker usa soltanto
fixture dichiaratamente sintetiche locali; non legge URL da CLI,
non espone endpoint e non rende operativo il pulsante web.

Il catalogo è codice attendibile revisionato, non un sistema di plugin arbitrari:
le funzioni JavaScript di terzi non sono isolate da una sandbox. I test controllano
import runtime, dipendenze ammesse, assenza di IO/AI e clock implicito nel motore;
un lock SHA-256 dei sorgenti normalizzati LF impedisce cambiamenti silenziosi alla
prima versione pubblicata. Non è una firma né sostituisce la code review.
La raccolta può produrre timestamp e ID nuovi; la riproducibilità riguarda la
valutazione delle medesime evidenze, versioni e timestamp forniti.

## HTML statico: quarto incremento

Ingresso separato `@site-compliance/scanner-core/html`, Node-only e non riesportato
dal barrel principale. `createStaticHtmlCollector({ clock, transport? })` implementa
EvidenceCollector. Il trasporto predefinito è la factory sicura, una nuova sessione
per invocazione `collect`. L'iniezione accetta un trasporto attendibile con la stessa
API per composizione e fixture: non è una modalità per autorizzare reti private.
Non condividere o ricreare sessioni nello stesso job per azzerarne i budget.

Responsabilità:

- `transport`: DNS/socket/TLS, budget, streaming e callback sincrona `consumeDocument`.
  Solo per l'ultima risposta HTML viene allocato un buffer massimo 2 MiB; nessun
  corpo di redirect viene consegnato. Controlli prima di ogni copia, azzeramento in
  finally. `SecureHttpResponse` ed errori restano privi di corpo e URL completi.
  MIME/charset sono etichette filtrate, non header arbitrari. SHA-256 del corpo è
  disponibile nella callback; il buffer non deve essere trattenuto dal consumatore.
  `narrowScanLimits` ammette soltanto budget restringenti (mai superiori ai default,
  chiavi sconosciute rifiutate): il collector HTML e la factory sicura li accettano
  come opzione, usata dal comando one-shot locale, senza toccare file pubblicati.

La composizione web (`scan-api/compose.ts`) costruisce il repository PostgreSQL con
le quote di creazione derivate dall'ambiente validato (`scanQuotaConfigFromEnv`):
disattivate per default e per bypass locale/test, obbligatorie in produzione con
l'API attiva. I due adapter (memory e PostgreSQL) condividono lo stesso contratto
di quota, verificato dagli stessi test.

- `html/policy.ts`: indicatori IT/EN, priorità, esclusioni di navigazione e redazione.
- `html/consent.ts`: vocabolario IT/EN di token e azioni di consenso. Solo parole di
  elenchi chiusi, mai valori grezzi di attributi o testi di pagina.
- `html/candidates.ts`: matcher per fonte del flusso di consenso. Riusa vocabolario,
  priorità e redazione di `policy.ts` e non tocca il matcher pubblicato dei link.
- `html/business.ts`: vocabolario IT/EN chiuso e classificatori di presenza del
  flusso aziendale (forma societaria, identificativi, indirizzo, contatti, registri).
  Solo token, forme e componenti tipografici: mai un valore conservato o hashato.
- `html/parser.ts`: funzione pura `parseHtmlDocument(document, context)`, DOM transitorio
  e osservazioni strutturate. Niente rete o clock implicito. Le destinazioni da
  accodare sono SecureHttpUrl opachi con serializzazione redatta, non evidenze grezze.
- `html/collector.ts`: coda ordinata, una richiesta GET alla volta, metadati di
  trasporto associati alle pagine e riepilogo esplicito dei limiti. Clock iniettato
  per tutte le nuove evidenze; ID stabili da hash del job e ordinali deterministici.
- `shared/html.ts`: schemi specializzati dello stesso ObservedEvidence e limiti
  di estrazione. Nessun nuovo modello concorrente di report.
- `shared/consent-evidence.ts`: flusso additivo `html-consent@1.0.0` con i propri
  limiti e la validazione che compone quella pubblicata. Ignorato dai cataloghi
  1.0.0/1.1.0; letto soltanto dal catalogo 1.2.0.
- `shared/business-evidence.ts`: flusso additivo `html-business@1.0.0` (segnali di
  presenza, mai valori) e indice aziendale con priorità pagina → riferimento interno
  → esterno. Ignorato dai cataloghi 1.0.0–1.2.0; letto soltanto dal catalogo 1.3.0.
- `html/contact-form.ts`: vocabolario IT/EN chiuso e classificatori prudenti del flusso
  dei moduli di contatto (finalità apparente del modulo, categoria dei campi, finalità
  apparente di checkbox e radio, categorie generiche di antiautomazione). Solo nomi di
  elenchi chiusi: mai un nome tecnico di campo, un valore, un testo di label o una chiave.
- `shared/contact-form-evidence.ts`: flusso additivo `html-contact-form@1.0.0` con i
  propri limiti e la validazione che compone quella aziendale, più l'indice puro con
  priorità riferimento dentro il form → riferimento nella pagina osservata. Ignorato
  dai cataloghi 1.0.0–1.3.0; letto soltanto dal catalogo 1.4.0.

La prima richiesta può seguire redirect sicuri verso altra origine. La sua origine
finale diventa vincolante per tutte le successive richieste. Ogni redirect successivo
passa da `allowRedirect` prima di DNS/connessione alla destinazione; SSRF rimane
obbligatoria anche se la callback approva. Sono esclusi anche redirect a query,
azioni o action di form già note. Nessun retry o tentativo alternativo.

Coda: privacy → cookie → note legali/societarie → termini → contatti → altri link;
parità risolta con confronto lessicografico di URL normalizzati, senza locale.
Gli URL vengono deduplicati dopo la rimozione dei fragment. WHATWG URL normalizza
host, dot-segment e porte predefinite; la policy condivisa rimuove il punto finale
del nome host. `/privacy` e `/privacy/` restano distinti, così come maiuscole del
path ed escape non equivalenti. Nessuna rimozione aggressiva di segmenti o query:
gli URL con qualsiasi query sono registrabili ma non visitati, incluso l'input
iniziale. Nessuna equivalenza fra sottodomini, schemi o porte non predefinite.

Il primo `<base href>` risolvibile secondo policy viene usato; se il primo è
invalido/non pubblico, si mantiene l'URL finale e si segnala baseIgnored (non si
passa al secondo). Una base esterna può produrre candidati esterni, mai visite.
Le action vengono solo osservate e rimosse dalle destinazioni note; anche un anchor
che punta a un'action nota non viene seguito. Nessun metodo POST o invio di GET
con campi. Un URL GET può comunque avere effetti lato server non riconoscibili:
la denylist non dimostra innocuità di endpoint arbitrari.

### Parser scelto e limiti

Non era presente un parser HTML nel workspace. Aggiunto solo `parse5@8.0.1`
(dipendenza transitiva `entities@8.1.0`, entrambe nel lockfile), parser HTML5 ESM
con tipi inclusi, senza browser, rete o esecuzione JS. API verificate nei file
installati: parse, defaultTreeAdapter e callback di errore. La dipendenza diretta
occupa circa 337 KB non compressi; non serve un framework DOM/browser completo.
Riferimenti: [documentazione parse5](https://parse5.js.org/) e [repository](https://github.com/inikulin/parse5).

Solo text/html e byte UTF-8 validi o US-ASCII. Header charset precede meta; in
assenza di entrambi si assume UTF-8, dichiarato nelle evidenze. XHTML/XML e altre
codifiche restano non analizzabili. HTML recuperato da parse5 è partial, anche
quando l'errore è il doctype mancante. Risposte fuori 2xx non vengono interpretate.
Gli errori di parser non espongono frammenti o messaggi originali.

Adapter limitato a 20.000 operazioni di creazione/inserimento DOM e profondità 256;
gli attraversamenti sono iterativi. Questi limiti e i 2 MiB non sono un limite
hard di CPU: il parsing sincrono non è interrompibile a metà da AbortSignal.
Il trasporto ricontrolla cancellazione/deadline dopo la callback; l'infrastruttura
deve imporre quote CPU/memoria e isolamento del worker.

Il worker aggiunge una fixture locale di due pagine, usando soltanto l'API del
collector e un trasporto simulato. Non conosce il parser e non invia richieste.
Valuta ora i cataloghi storici in replay esplicito e il default risolto 1.4.0
attraverso il dispatcher senza fallback: una versione sconosciuta fallisce come
errore pubblico sanitizzato.
Più evidenze di trasporto passate al catalogo richiedono
selezione umana, come già previsto; non si cambia questa semantica retroattivamente.

## Evidenze statiche per Cookie Policy e consenso

Incremento di sola raccolta: la pubblicazione 1.1.0 vincola per hash
`shared/html.ts`, `html/policy.ts`, `html/evidence-index.ts` e
`transport/contracts.ts`, e quegli hash non si aggiornano per accomodare cambiamenti
futuri: le osservazioni di consenso vivono quindi in un secondo flusso additivo,
non in un'estensione degli schemi pubblicati. Il catalogo 1.2.0 (sezione successiva)
è l'unico che valuta questo flusso, senza modificare schemi, lock o replay.

Due flussi separati. I record `html-static@1.0.0` restano identici a prima: il
matcher dei link è ancora `candidateFor` (testo visibile più percorso dell'href) e il
record di pagina non ha campi nuovi. I record `html-consent@1.0.0` — candidati Cookie
Policy, contenitori, azioni, indicatori CMP e un riepilogo per pagina — sono
ObservedEvidence validi, con dati scalari (gli elenchi sono stringhe delimitate da
virgola) e riferimenti espliciti ai record `html-static` (`pageEvidenceId`,
`linkEvidenceId`, `resourceEvidenceId`, `containerEvidenceId`). Ogni consumatore
pubblicato — regole documentali, indice delle evidenze, stato terminale — ignora i
collector diversi da `html-static`: le tracce 1.1.0 e l'esito del job restano
invariati per lo stesso insieme di osservazioni, e
`consentCollectionEvidenceSchema` compone la validazione pubblicata con i nuovi
riferimenti invece di allentarla. Il trasporto non espone header cookie e non è stato
ampliato: nessuna presenza o conteggio di `Set-Cookie` è raccolto, e il limite resta
dichiarato tra le limitazioni del collector.

Candidati Cookie Policy: `html/candidates.ts` riusa vocabolario, priorità e redazione
esistenti (`DOCUMENT_INDICATORS`, `CANDIDATE_PRIORITY`, `redactHtmlUrl`,
`navigationExclusion`) e aggiunge la fonte che ha prodotto il match: testo visibile,
`aria-label`, `title`, alt dell'immagine e percorso dell'href. Il campo `sources`
dichiara quali fonti hanno deciso il candidato, senza conservarne il contenuto. Un
controllo di impostazioni ("Preferenze cookie", "Gestisci il consenso") è escluso dai
candidati documentali e registrato come azione di preferenze: una voce di navigazione
non diventa una Cookie Policy. Un link con sola icona e alt "Cookie" è quindi
osservato come candidato senza cambiare i record `link` letti dal catalogo.

Contenitori e azioni: un contenitore statico è candidato solo se un attributo ammesso
(id, class, aria-label, nome di un `data-*`) o un elemento strutturale (dialog, role
dialog/alertdialog, aria-modal) contiene un token del vocabolario consent/banner/
cookie/cmp/gdpr, e se esiste almeno un controllo visibile. Dei valori si conservano i
soli token, mai il valore grezzo. Il contenitore più esterno vince; i sottalberi
nascosti (hidden, aria-hidden, template, noscript) non vengono letti, mentre la radice
riporta la propria visibilità dichiarata. Delle azioni si riconoscono accetta,
rifiuta, preferenze/impostazioni e chiudi con un vocabolario IT/EN conservativo:
parole generiche ("continua", "ok") classificano solo un'etichetta che coincide con la
parola, le frasi multi-parola possono essere contenute, il rifiuto ha priorità
sull'accettazione e fuori da un contenitore l'etichetta deve contenere essa stessa un
token di consenso. Etichette identiche sono deduplicate.

Indicatori CMP: un suggerimento nasce soltanto dagli URL di script, iframe o link
esterni e contiene gli stessi token generici, l'elemento e la relazione, senza nome di
fornitore né URL. Lo script inline non viene mai letto: resta conteggiato e hashato
come prima.

Limiti di raccolta: 200 candidati Cookie Policy, 200 contenitori esaminati, 10
contenitori conservati, 20 controlli per contenitore, 20 azioni isolate, 30
suggerimenti, 8 token per suggerimento, 24 segnali per contenitore. Il superamento è
dichiarato nel record di riepilogo `consent_page`; poiché la pagina non può
nascondere di essersi fermata prima, il record pubblicato continua a riportare
`truncated` e `analysisStatus: "partial"`, una direzione conservativa che non
introduce mai un giudizio. Un banner osservato non è conforme, "accetta/rifiuta" non
dimostra un consenso valido, un'assenza statica non prova un'assenza reale.
Corpus offline di otto casi in `html/fixtures/consent-corpus.ts` — policy interna,
riferimento esterno, scelte complete, solo accetta, falso positivo di navigazione,
markup ambiguo, CMP statico, raccolta incompleta — più test del vocabolario, delle
fonti dei candidati e dei limiti.

## Integrazione documentale 1.1.0

`evaluateScanEvidence` calcola `buildSiteEvidenceIndex` una sola volta e passa la
vista derivata a `@site-compliance/rules/documents.evaluateDocumentCatalog`.
Il barrel scanner importa soltanto il selettore puro, non collector, parser o
client di trasporto. Il selettore riusa la redazione Node già esistente; il rules
package continua a dipendere soltanto da shared, senza importare scanner-core.
I tipi dell'indice sono ora derivati dagli schemi Zod in shared e riesportati
dall'API precedente: nessun secondo modello di selezione.

Il confine rules valida indice, evidenze specializzate e riferimenti; l'indice è
una vista interna attendibile, non un input di un endpoint pubblico. Non sono
accettate evidenze HTML manuali o versioni di collector sconosciute. La selezione
non viene ripetuta dai quattro valutatori. Le alternative restano nell'indice e
nei riferimenti del report, senza introdurre un formato di report concorrente.

`documents.ts` definisce fonti, scope e catalogo; `document-evaluation.ts` contiene
solo logica pura sulla reperibilità privacy e sui form. Il motore e il resolver
geografico esistenti sono riutilizzati senza modificarli. Il catalogo nuovo mantiene
le quattro funzioni tecniche precedenti e aggiunge quattro valutazioni distinte
UE/GB. Nessun download delle fonti durante scansioni, nessuna AI a runtime.

Il formato report resta 1.1.0; il catalogo è 1.1.0, engine/registro restano 1.0.0.
L'unico contratto storico ampliato ha uno snapshot vincolato al vecchio hash;
manifest e logica del catalogo 1.0.0 sono conservati. La selezione esplicita
`catalogVersion: "1.0.0"` conserva il replay tecnico e la fixture precedente.
Il worker stampa anche le valutazioni documentali e di consenso della fixture HTML
locale (candidata privacy interna e modulo email/messaggio), poi termina.

## Catalogo 1.2.0 e baseline di consenso statica

`packages/rules/consent.ts` pubblica quattro regole additive — per UE27 e GB:
`consent.eu|gb.cookie-policy-findability` e `consent.eu|gb.consent-interface-review` —
insieme alle otto regole vincolate, in un catalogo 1.2.0 valutato da
`evaluateConsentCatalog(input, indice)`. Lo schema del catalogo (bloccato) limita le
categorie a baseline tecnica e documentale: le regole di consenso riusano
`documentary_baseline` perché le loro fonti sono norma e guida ufficiale, mai
riferimenti tecnici inventati. Norma e guida sono separate nei metadati
(GDPR art. 12-13, 4(11) e 7; ePrivacy 2002/58 art. 5(3); EDPB 05/2020 per UE27;
PECR 2003 reg. 6 e guida ICO per GB); l'interpretazione tecnica vive in descrizione,
limiti e rationale, e nessuna fonte è consultata a runtime. Le guide sono documenti
viventi: i riferimenti lo dichiarano e la regola resta una baseline tecnica con
revisione legale esplicita.

Semantica prudente, per entrambe le regole e per entrambi i mercati, senza dipendenza
dall'ordine delle evidenze (aggregazioni su insiemi ordinati):

- reperibilità: pagina interna analizzata → `no_concern_observed` con contenuto
  espressamente non verificato; solo collegamento interno/esterno →
  `manual_review_required`; nessun candidato con raccolta completa →
  `potential_concern` con rischio e confidenza `low`; raccolta incompleta o troncata
  → `inconclusive` (evidenze insufficienti); errore di raccolta → `technical_error`;
- interfaccia: banner con accetta+rifiuta/preferenze → sempre
  `manual_review_required`, mai un esito positivo; solo accetta → revisione manuale
  con avviso esplicito di assenza di controllo alternativo; hint CMP senza interfaccia
  → revisione manuale; nessun banner/CMP → `no_concern_observed` che non deduce né
  violazione né assenza di cookie non essenziali (mancano JavaScript, CSS, traffico
  e `Set-Cookie`).

L'ingresso additivo `@site-compliance/scanner-core/consent.evaluateConsentScanEvidence`
assembla il report con lo stesso schema 1.1.0 (il catalogo 1.2.0 non cambia lo schema
del report) e limitazioni aggiornate. Il barrel bloccato resta l'unico ingresso per il
replay esplicito 1.0.0/1.1.0, che ignora il flusso `html-consent` e produce gli stessi
risultati storici. Le closure documentali incluse nel catalogo 1.2.0 sono una replica
byte-identica di quelle bloccate, sorvegliata dai test di uguaglianza di sottoinsieme
tra i due cataloghi.

`publications/1.2.0.json` vincola per SHA-256 la superficie 1.1.0 intatta (stessi byte
e ordine) più i nuovi sorgenti semantici (`shared/consent-evidence.ts`,
`rules/consent.ts`, `rules/consent-evaluation.ts`, `scanner-core/consent/index.ts`);
nessun byte o hash delle pubblicazioni 1.0.0/1.1.0 è cambiato e i tre lock sono
verificati insieme. Il corpus di otto casi è riusato nei test di catalogo:
applicabilità per sede/mercati (worldwide espande solo UE27/GB con l'avviso
esistente), matrice degli esiti, raccolta incompleta, falsi positivi di navigazione,
determinismo, lock e replay.

## Catalogo 1.3.0 e baseline aziendale statica

`packages/rules/business.ts` pubblica quattro regole additive — per UE27 e GB:
`business.eu|gb.corporate-info-findability` e `business.eu|gb.corporate-indicators-review`
— insieme alle dodici regole vincolate, in un catalogo 1.3.0 valutato da
`evaluateBusinessCatalog(input, indice documentale, indice aziendale)` sul flusso
`html-business@1.0.0` (segnali di presenza: riferimenti a note legali, forma
societaria, identificativi, indirizzo, contatti, riferimenti a registri; mai un
valore conservato o hashato). L'indice `buildBusinessEvidenceIndex` mantiene la
priorità pagina raccolta → riferimento interno → esterno, con ogni alternativa e le
sue fonti.

Semantica prudente, per entrambe le regole e per entrambi i mercati, senza
dipendenza dall'ordine delle evidenze:

- reperibilità: pagina interna analizzata con più categorie coerenti →
  `no_concern_observed` con completezza, autenticità e titolarità espressamente non
  verificate; solo link interno/esterno o segnali deboli/distribuiti →
  `manual_review_required`; segnali aziendali rilevanti senza pagina informativa →
  `potential_concern` soltanto con raccolta completa, rischio e confidenza `low`;
  nessun segnale → `no_concern_observed` che non deduce natura privata o non
  commerciale; segnali soltanto esclusi (segnaposto, copyright, riferimenti
  d'ordine) → non contano come prova e richiedono revisione manuale; raccolta
  incompleta → `inconclusive`; errore → `technical_error`;
- indicatori: ogni indicatore osservato → `manual_review_required` (nessun singolo
  VAT ID, indirizzo, email o registro prova conformità; lookup e autenticità dei
  registri restano fuori ambito); nessun indicatore → `no_concern_observed` senza
  deduzione di natura privata o non commerciale.

Applicabilità prudente: la sola sede UE/GB può rendere pertinente la baseline; il
solo mercato destinatario o `worldwide` seleziona la regola per revisione ma non
dimostra stabilimento, forma giuridica o natura commerciale, quindi il valutatore
restituisce `manual_review_required` e mai un esito certo. Tipo di operatore, forma
societaria e attività restano sconosciuti: nessun campo è dichiarato sempre
obbligatorio. Fonti: soltanto testi ufficiali verificabili — Direttiva 2000/31/CE
art. 5(1) con il suo ambito limitato ai prestatori di servizi della società
dell'informazione (recepimento nazionale variabile e non determinato
automaticamente: revisione legale necessaria) per UE27; Electronic Commerce (EC
Directive) Regulations 2002, regulation 6, per GB. L'interpretazione tecnica vive
in descrizione, limiti e rationale; nessuna fonte è consultata a runtime.

`publications/1.3.0.json` vincola per SHA-256 **soltanto la nuova superficie
semantica** (`shared/business-evidence.ts`, `rules/business.ts`,
`rules/business-evaluation.ts`, `scanner-core/business/index.ts` e
`scanner-core/business/evaluate.ts`); le pubblicazioni 1.0.0/1.1.0/1.2.0 continuano
a vincolare i propri file, nessun byte o hash precedente è cambiato e i quattro
lock sono verificati insieme. Il corpus di nove casi è riusato nei test di
catalogo: matrice degli esiti, applicabilità per sede/mercato/worldwide,
determinismo, falsi positivi, lock e replay.

## Flusso additivo dei moduli di contatto

`packages/scanner-core/src/html/contact-form.ts` osserva i moduli già raccolti nella stessa
traversata del parser: nessuna seconda passata sul DOM, nessuna duplicazione della scoperta
dei campi e nessun riuso degli identificativi bloccati — gli ordinali del flusso sono propri
(`contact:form:N`, `contact:form:N:field:i`, `contact:form:N:checkbox:i`,
`contact:reference:i`). I record `html-contact-form@1.0.0` compongono gli schemi pubblicati:
la validazione dell'intera raccolta estende quella aziendale, che a sua volta estende
consenso e HTML, quindi un record di questo flusso non può riferirsi a una pagina, a un form
o a un link inesistente, né a una risorsa di un'altra pagina o di un altro job.

Classificazione prudente e deterministica dalla sola dichiarazione del modulo: percorso
dell'action, parole dell'identificativo e label dei propri controlli di invio. Le label dei
campi dati non contribuiscono, così una checkbox di newsletter o di marketing dentro un
modulo di contatto non riclassifica il modulo. Ordine: password osservata → accesso;
esclusioni di vocabolario per priorità (checkout, accesso, ricerca, newsletter, commenti);
diciture di contatto → contatto; diciture di supporto → supporto; campo messaggio →
contatto; verbo di invio generico con un campo email → contatto; altrimenti escluso con
motivo apparente `not_a_contact_form`. L'ambiguità non viene mai risolta a favore del
contatto.

Osservazioni per modulo e per controllo: categoria dei campi (nome, email, telefono,
messaggio, file, altro), `required`, presenza di un `autocomplete` significativo, tipo di
associazione label (`explicit`, `wrapping`, `none`, `ambiguous`) e associazione aria
(`aria_label`, `aria_labelledby`, `none`); metodo GET/POST e sola relazione dell'action
(stessa origine, esterna, assente); checkbox e radio con `required`, `checked` statico e
finalità apparente (presa visione privacy, marketing, termini, ambigua), incluse le
finalità accorpate nello stesso controllo; riferimenti a Privacy Policy o termini osservati
dentro il form o sulla pagina; presenza generica di CAPTCHA/antispam. Un riepilogo per
pagina dichiara osservati e conservati, fonti, troncamento e completezza del flusso senza
toccare la copertura del record di pagina bloccato.

Minimizzazione: nessun valore, nome tecnico di campo, token nascosto, testo libero, email,
telefono, azione completa o chiave CAPTCHA viene conservato; nessun modulo viene inviato e
nessun JavaScript viene eseguito. `checked` nel markup è un solo segnale statico e una label
o un link vicino non sono un consenso: da una checkbox, da una label o da un riferimento non
si deduce alcun consenso valido. L'assenza di un modulo non prova un'assenza reale: la
classificazione resta una finalità apparente, `not_observed` significa soltanto "non trovato
nelle pagine raccolte" e la copertura incompleta resta dichiarata.

L'indice `buildContactFormEvidenceIndex` è puro e deterministico: per ogni categoria
conserva la candidata preferita e ogni alternativa con fonti, termini di vocabolario chiuso
e motivi, e le osservazioni di campi e controlli restano raggiungibili dal candidato del
proprio modulo. Nessun catalogo legge questo flusso: `publications/1.0.0`–`1.3.0` restano
byte-identiche, la versione di catalogo predefinita non cambia e i quattro cataloghi
pubblicati producono gli stessi risultati con o senza le nuove evidenze.

## Percorso della versione: default 1.3.0 e dispatch del worker

La risoluzione avviene in `shared/scan-lifecycle.ts` (fuori da ogni manifest
pubblicato): `supportedCatalogSchema` ammette `1.0.0`, `1.1.0`, `1.2.0`, `1.3.0` e
`scanSubmissionSchema` applica il default `1.3.0` prima della creazione del job.
La versione risolta è quindi persistita prima del fingerprint: partecipa a
`canonicalSubmissionKey`, resta stabile durante coda, replay e futuri aggiornamenti,
e i job storici conservano la propria versione. Lo schema del body HTTP
(`createScanBodyV1Schema`) compone la stessa submission, quindi il default vale
anche per il POST senza versione; una versione sconosciuta produce `400
unsupported_catalog` sanitizzato. La UI pubblica non ha un selettore di catalogo e
non ne riceve uno: l'utente normale usa sempre il default corrente.

Il dispatch avviene nel modulo additivo `apps/worker/src/evaluate.ts` (nessun file
pubblicato è stato modificato): `1.3.0` usa l'ingresso additivo
`@site-compliance/scanner-core/business`; `1.2.0` usa
`@site-compliance/scanner-core/consent`; `1.0.0` e `1.1.0` restano sull'ingresso
bloccato `evaluateScanEvidence`, che è l'unico replay storico; una versione
sconosciuta lancia `ScanExecutionError("unsupported_catalog")` senza fallback verso
un altro catalogo. L'executor reale e la fixture offline del worker condividono il
dispatcher. La migrazione forward-only `005_business_catalog.sql` estende il solo
vincolo DB realmente incompatibile (il CHECK di `catalog_version` ammette `1.3.0`
per i nuovi job) senza modificare 001–004 e lasciando intatte le righe storiche.

Nel riepilogo UI, `summarizeScanResource` non presenta mai la baseline come
verifica legale: per il controllo di interfaccia di consenso con
`no_concern_observed` l'etichetta diventa "Nessun banner/CMP osservato
staticamente" con nota di copertura limitata e verifica dinamica; per le regole
aziendali con `no_concern_observed` diventa "Nessun rilievo osservato
staticamente" con nota di copertura limitata e revisione legale. Gli esiti del
catalogo e i conteggi restano invariati: cambia solo la presentazione.

## Application layer asincrono

`@site-compliance/scanner-core/application` è un ingresso Node-only separato:
non modifica l'ingresso scanner bloccato dai catalog lock. Offre
`createScanApplication({ repository, executor, id, claimToken, clock })` con
`submit(input)`, `read(id)` e `runNext()`. Nessun executor di rete predefinito.
Il risultato è `{ ok, value }` oppure un errore pubblico con campi invalidi sicuri.
Per `runNext`, `ok: true` significa operazione gestita: il job restituito può
essere fallito; `value: null` significa coda vuota. Nessun polling o retry automatico.

`shared/scan-lifecycle.ts` estende lo stesso ScanJob tramite `managedScanJobSchema`:
richiesta canonica, catalogo fissato, `updatedAt`, tentativo, fase, report oppure
errore. Non cambia contratti di report o cataloghi 1.0.0/1.1.0. Si riutilizzano gli
stati già esistenti: `completed` e `partial` sono entrambi successi di esecuzione
con report (il secondo preserva i limiti della raccolta); non si introduce `succeeded`.

```text
queued / waiting
  -> running / validating_target
  -> running / collecting_evidence
  -> running / evaluating
  -> running / finalizing
  -> completed oppure partial / completed, con report

running / qualsiasi fase attiva -> failed / stessa fase, con errore pubblico
```

Non si salta una fase e non si torna indietro; ripetere la stessa fase è innocuo.
Un job terminale non viene riacquisito. Il tentativo passa da 0 a 1 alla claim e
incrementa ad ogni recupero di una lease scaduta, mantenendo la fase raggiunta.
La fase `validating_target` non significa DNS già verificato: qui sono disponibili
solo la validazione sintattica e il controllo del target dell'adapter offline.
La verifica di connessione resta responsabilità esclusiva del trasporto sicuro.
Non si pubblicano percentuali inventate.

La submission riutilizza scanRequestSchema e la policy URL senza DNS/IO. Normalizza
URL come già previsto, ordina/deduplica mercati e trattamenti dichiarati, rifiuta
worldwide insieme a mercati espliciti. Non equipara slash finali o query ordinate
diversamente. Paesi restano nel formato alpha-2 maiuscolo, non un catalogo ISO
completo. Catalogo predefinito 1.1.0, selezionabile 1.0.0, fissato prima della coda.

Idempotenza: chiave opzionale del chiamante; stessa chiave e richiesta canonica
(incluso catalogo) restituiscono lo stesso job, anche terminale. Una richiesta
diversa produce conflitto. Senza chiave ogni invio è nuovo, anche a URL identico.
La chiave resta globale nella singola istanza repository: l'ambito client
(`clientScopeHash`) governa lettura e proprietà, non la deduplica. Prima di
un'API pubblica servirà comunque una policy di retention e di autorizzazione.

La porta ScanRepository preesistente è evoluta, non duplicata. Il vecchio updateJob
generico, mai usato da adapter, è sostituito da claim/updatePhase/completeJob/failJob;
findJob e findReport restano. Create gestisce atomicamente anche l'idempotenza;
claimNext ordina per creazione e poi ID. Un token di claim resta fuori dal job
pubblico e deve corrispondere per ogni scrittura del worker. Job e report vengono
validati e salvati insieme, senza finestra “completato ma report assente”. Il report
deve riferire job, richiesta canonica, date e catalogo corretti. Ogni lettura o
scrittura restituisce copie isolate, inclusi oggetti annidati.

L'adapter Map non effettua await fra lettura/verifica/scrittura. L'atomicità vale
solo nello stesso processo/istanza: non è una coda distribuita né durevole. Le lease
usano un clock iniettabile; PostgreSQL usa esclusivamente il clock del database.
Se falliscono sia la scrittura del report sia quella di fallimento, il servizio
restituisce un errore operativo e il job potrà essere recuperato dopo scadenza.
Errori dell'executor e clock gestibili vengono finalizzati con errore pubblico;
notifiche tardive non possono mutare job terminali.

Il worker compone repository in memoria ed executor offline sulle fixture HTML
esistenti. Inserisce un job fisso, chiama runNext una volta e verifica la coda
vuota, stampa solo riepiloghi ed esce. Nessun argomento CLI avvia scansioni; l'adapter
rifiuta destinazioni diverse da quella fittizia prevista senza fallback di rete.
Scanner usa la porta database e worker ne compone l'adapter. L'ingresso separato
`database/postgres` importa pg e non è disponibile nel browser. La selezione
persistente richiede configurazione esplicita e non inserisce job fixture.

PostgreSQL usa UNIQUE/ON CONFLICT per l'idempotenza, CTE con FOR UPDATE SKIP LOCKED
per claim/recovery e row lock con confronto del token e clock_timestamp per ogni
mutazione. Richieste e risultati sono JSONB validati; vincoli e trigger SQL
proteggono stati, ownership e fasi. Le migrazioni ordinate sono atomiche sotto
advisory lock, con checksum immutabili. Entrambi gli adapter condividono transizioni
pure e test comportamentali. Dettagli e limiti in [database.md](database.md).
Web/API restano separati da collector e rete. Nessuna AI nel runtime.

### Account provider-neutral e proprietà delle scansioni

La fondazione provider-neutral di account e proprietà è arrivata con un incremento
dedicato: nessun pagamento o entitlement commerciale, nessun attributo del
provider. L'autenticazione è stata aggiunta sopra questa fondazione come
adapter, in un incremento successivo (vedi "Autenticazione senza password");
l'entitlement del report è arrivato dopo ancora (vedi "Preview gratuita ed
entitlement del report"), sempre neutro rispetto al provider di pagamento.

`shared/account.ts` definisce l'identificatore interno opaco, l'identità esterna
`(provider, subject)` e gli esiti strutturati e sanificati di creazione,
risoluzione e claim. L'account è interno: si memorizza soltanto l'identificatore
generato dall'applicazione, mai email, password, codici OTP o profili Paddle.
L'identità esterna è un fatto di risoluzione, non un attributo del job.

`shared/scan-ownership.ts` definisce il **principal discriminato** — anonimo con
`clientScopeHash`, oppure account con `accountId` — e la **singola** funzione di
policy `canAccessScan(principal, ownership)`. Un anonimo raggiunge esattamente il
proprio ambito purché il job non sia posseduto; un account raggiunge solo i job
che possiede. La decisione di proprietà è centralizzata qui: `readForPrincipal`
è la lettura generica per principal, e le superfici di stato e report
(`readStatus`, `readReport`) la riusano invece di confrontare identificatori
per conto proprio, così la regola non viene duplicata né divergente. L'esito di
un diniego è sempre lo stesso `not_found`, senza distinguere "non esiste" da
"non tuo".

`createScanApplication` espone `readForPrincipal`, `readStatus`, `readReport`,
`authorizeReport`, `resolveAccount`, `findAccount` e `claimAnonymousScan`, più
`grantReportEntitlement` e `revokeReportEntitlement` riservati al codice interno
attendibile; `read(id, clientScopeHash?)` resta il percorso storico della
fondazione e non è più esposto alle route. La claim sposta la proprietà di una
scansione anonima
verso un account: è atomica, idempotente, non modifica richiesta, stato, fase,
report, lease, chiave idempotente o quota, è valida in ogni stato del ciclo di vita
e non ammette trasferimenti successivi tra account. Dopo la claim l'accesso anonimo
è negato e resta l'account proprietario. Ambito sbagliato, job inesistente e
account diverso producono tutti lo stesso `not_found`, quindi la claim non è un
oracolo di esistenza.

**Limite dichiarato**: il principal non compare in nessun header HTTP e nessun
header viene interpretato come identità. L'unico produttore di principal account è
l'adapter di autenticazione descritto sotto; ogni altra superficie resta anonima.
Provider e subject non compaiono in log, errori pubblici o report.

### Autenticazione senza password

L'autenticazione è un adapter sopra la fondazione, non una seconda nozione di
identità. La libreria fissata (Better Auth 1.7.7, plugin Email OTP ufficiale) è
confinata in `apps/web/src/lib/auth`: produce un identificatore di utente stabile
e apre sessioni revocabili lato server, sul pool PostgreSQL condiviso e senza
alcun ORM. Il resto del sistema non la vede.

Il ponte è `resolveAccount({ provider: "email-code", subject })`, risolto **dopo**
la prima verifica riuscita e non prima: una richiesta di codice non crea né
l'utente della libreria né l'account interno. La risoluzione è quella già
esistente, quindi due verifiche concorrenti della stessa identità producono un
solo account, e nessuna proprietà di scansione usa email, provider o subject come
chiave. Le tre nozioni restano separate: identificatore della libreria, identità
`(provider, subject)`, `accounts.id` opaco.

Le route pubbliche sono cinque (richiesta codice, verifica, lettura sessione,
logout, claim) e vivono sotto `/api/v1/auth` più la claim esistente. Il token di
sessione viaggia solo nel cookie `HttpOnly` e non compare mai in un corpo JSON;
l'origine è obbligatoria su ogni mutazione; le risposte di richiesta e verifica
sono indistinguibili tra indirizzo nuovo, esistente e invio fallito. L'invio è una
porta (`sendAuthenticationCode`) con il solo adapter catturante per i test:
nessun provider reale, nessuna email inviata. Configurazione disattivata per
default e validata prima di aprire pool, socket o sender. Dettagli, dati personali
conservati, protezioni, limiti residui e runbook di revoca in
[authentication.md](authentication.md).

### Preview gratuita ed entitlement del report

`shared/report-preview.ts` definisce la proiezione gratuita chiusa
(`reportPreviewSchema`, `strictObject` più refinement): `scanStatusV1Schema` non
ha un campo `report`, quindi la route di stato non può serializzare il report
completo per errore. `shared/commercial.ts` è il catalogo con una sola voce
(`full_report_single_v1`, EUR, 890 unità minori, `€8,90`, una tantum, un solo
report): prezzo e valuta servono soltanto alla presentazione e non sono mai
accettati dal client. `shared/entitlement.ts` contiene l'unica decisione di
accesso al contenuto completo, `decideReportAccess`: funzione pura e totale su
principal, ownership ed entitlement, con esiti `denied`,
`authentication_required`, `locked` (motivo `none`, `expired` o `revoked`) e
`unlocked`. L'entitlement di un altro account non è soltanto ignorato: non viene
proprio letto.

L'application layer calcola la decisione una sola volta in `authorizeReport` e la
espone come `readStatus` e `readReport`: la prima restituisce job, decisione e
preview (solo per scansioni terminali), la seconda l'unione `ReportRead`, con il
report completo solo in `unlocked`. `grantReportEntitlement` è l'unico ingresso
di scrittura, rifiuta ogni prodotto diverso da quello del catalogo e resta
raggiungibile soltanto da codice interno o da test: nessun endpoint pubblico,
nessuna route di amministrazione o debug, nessun bypass su `NODE_ENV`, nessun
endpoint che simuli il pagamento; un futuro webhook lo chiamerà dopo aver
verificato la propria firma. Lo stato `expired` non è persistito: deriva dal
clock PostgreSQL a ogni lettura, con lo stesso risultato osservabile di una
revoca.

Nel web `readFirst` prova i principal in ordine (account, poi anonimo), accetta
il primo esito utile e ripete la lettura soltanto quando l'application risponde
con il `not_found` non enumerabile; ogni altro esito è definitivo, quindi una
scansione raggiunta dall'account non ricade mai su una prova più debole.
`GET /api/v1/scans/{id}` e `GET /api/v1/scans/{id}/report` (con il PDF che riusa
lo stesso handler) sono le due superfici HTTP; il seam account è
`createAccountResolver`, importato dinamicamente dal gate web e neutro senza
autenticazione. La persistenza è la migrazione 012, descritta in
[database.md](database.md).

### Checkout Paddle: intento, notifica verificata e concessione

Il pagamento è l'unico percorso che può creare un entitlement, e quel percorso
non passa dal browser. Un tentativo di acquisto è una riga scritta dal server
_prima_ di chiamare il fornitore (`checkout_intents`, migrazione 013): account,
scansione, prodotto, fornitore, stato, e — una volta sola — l'identificatore di
transazione che il fornitore ha restituito. La riga è provider-neutral: nessuna
colonna contiene un indirizzo, un profilo o un dato di pagamento, e le chiavi
esterne verso account e scansioni sono `ON DELETE RESTRICT`, mai `CASCADE`, quindi
un tentativo non può cancellare né essere cancellato con ciò che gli sta intorno.
Gli stati sono sei (`pending`, `creating`, `ready`, `completed`, `failed`,
`expired`) e la macchina è imposta dal database con un trigger, non solo dal
codice: l'identità della riga è immutabile, `provider_transaction_id` si scrive una
volta sola da `NULL` e non si cancella, e `ready`/`completed` sono gli unici stati
che possono esistere con una transazione memorizzata.

Una sola riga riutilizzabile per account, scansione e prodotto (indice unico
`(account_id, scan_id, product_code)`): il secondo clic di un acquirente non apre
un secondo tentativo, perché l'`INSERT` senza conflitto non restituisce riga e la
richiesta viene risolta su quella esistente. L'identificatore di transazione è
unico per fornitore, quindi due tentativi non possono rivendicare lo stesso
pagamento. La finestra del tentativo (`CHECKOUT_INTENT_ATTEMPT_SECONDS`, 120
secondi) è la vita del lock di creazione concorrente: finché una riga `creating` è
più giovane, una seconda richiesta riceve "già in elaborazione"; oltre quella
finestra l'esito è sconosciuto e la riga diventa ambigua invece di essere
ritentata. Account e scansione di una concessione si leggono sempre dalla riga
interna, mai dalla custom data della notifica.

`POST /api/v1/scans/{scanId}/checkout` (`lib/checkout/checkout-api.ts`) è la metà
server-side di un acquisto, nell'ordine esatto del contratto: configurazione
validata; corpo letto e limitato (il contratto è l'oggetto vuoto — chiave
presente è rifiuto, non campo ignorato); account risolto dalla sessione
verificata; scansione dalla rotta; prodotto dal catalogo; entitlement già attivo
risposto `already_unlocked` senza aprire alcun tentativo; tentativo aperto o
riusato; **commit** dello stato `creating`; e solo allora la chiamata al
fornitore, una volta, senza ritentativi. L'entitlementId, l'account, la scansione
e il prezzo non sono mai letti dal client. La risposta pubblica è
`{apiVersion, status, transactionId, environment}`: nessuna chiave, nessun price
ID, nessuna custom data, nessun URL di checkout, nessuna risposta del fornitore.

`lib/checkout/paddle-client.ts` è l'unico codice del repository che possiede una
credenziale Paddle o apre un socket verso il fornitore. Parla il protocollo
ufficiale con primitive Node invece che con `@paddle/paddle-node-sdk` (3.10.0 al
momento della scrittura): quel client non accetta un trasporto iniettato — costruisce
il proprio e chiama il `fetch` globale, mentre ogni test di questo incremento deve
girare a rete zero — e il suo verificatore di webhook confronta l'HMAC con un
`===` e tiene solo l'ultimo `h1`, quindi non è né timing-safe né sicuro durante la
rotazione del segreto, che sono precisamente le due proprietà richieste. Il
protocollo è quindi implementato qui seguendo la documentazione pubblica di
Paddle, e nessuna libreria non ufficiale è usata. Il client non segue un
redirect (`redirect: "error"`: seguirne uno porterebbe la credenziale su un host
che questo codice non ha scelto), non ritenta, legge al massimo 32 KiB, ha un
timeout di 5 secondi, valida la risposta con schemi chiusi (stato `ready`, valuta
del catalogo, nessuna ricorrenza né periodo di fatturazione, un solo item, il
price ID configurato, quantità 1, custom data che nomina proprio questo
tentativo) e classifica l'esito in tre valori chiusi: `created`, `rejected` (4xx:
nulla è stato creato, il tentativo resta riutilizzabile) e `ambiguous` (timeout,
connessione rifiutata, 5xx o corpo illeggibile: una transazione può esistere).

`POST /api/v1/webhooks/paddle` (`lib/checkout/paddle-webhook.ts`) è l'unica
superficie che può concedere un entitlement. Non richiede sessione, non richiede
CSRF e non guarda cookie, origine o referrer: il suo chiamante è il fornitore, e
l'autenticazione è interamente la firma sul corpo grezzo. L'ordine è il
contratto: corpo grezzo letto una volta e limitato a 64 KiB prima di ogni altra
cosa; `Paddle-Signature` verificata su quei byte esatti con confronto
`timingSafeEqual` e senza uscita anticipata su **ogni** `h1` dell'header (durante
una rotazione il fornitore firma con entrambi i segreti, ed entrambi sono
candidati legittimi), tolleranza di 5 secondi come da SDK ufficiali; corpo
analizzato solo dopo la verifica. Firma assente, malformata, scaduta o errata è
un rifiuto, e nessun corpo non firmato raggiunge il database: il pool non viene
nemmeno inizializzato. Un IP allowlist non è e non sarà un sostituto della firma.

L'inbox (`paddle_webhook_events`) è append-only e conserva sei fatti —
fornitore, event ID, tipo allowlisted, `occurred_at`, `received_at`, digest
SHA-256 del corpo grezzo — più lo stato di elaborazione, l'istante della
decisione e un codice di risultato sanitizzato. Il corpo non è conservato, e non
esiste una colonna in cui potrebbe esserlo: niente email, indirizzo, nome,
dati fiscali, metodo di pagamento, IP, custom data completa o errore del
fornitore. La chiave primaria è `(provider, event_id)`, quindi il replay è deciso
dalla riga già presente e non da una seconda concessione.

La concessione avviene solo su `transaction.completed` e solo se tutte le
condizioni coincidono: firma valida; event ID non già processato; tipo esatto;
transaction ID uguale a quello memorizzato nell'intento; custom data che nomina
l'intento atteso; intento `ready` o `completed`; codice prodotto canonico; account
ancora proprietario della scansione; price ID esattamente quello configurato;
quantità 1; transazione realmente riscossa (`paid` o `completed`); valuta EUR;
nessun item ricorrente. L'importo non viene ricalcolato: la prova canonica è il
price ID, e quando il payload espone il prezzo unitario questo deve valere
esattamente 890 unità minori; dei totali calcolati dal fornitore si legge solo la
valuta, perché l'imposta dipende dalla configurazione del merchant of record e
ricalcolarla qui significherebbe inventare una formula fiscale. Nella stessa
transazione PostgreSQL l'evento viene registrato in modo idempotente, l'intento
bloccato e ricontrollato, l'entitlement concesso dal servizio esistente con
provider `paddle` e riferimento esterno pari al transaction ID, l'intento portato
a `completed` e l'evento marcato come processato: o tutto, o nulla. Un replay
restituisce ciò che è già stato concluso; un evento valido ma non gestito è
riconosciuto e ignorato senza concedere nulla; una notifica che anticipa il salvataggio
dell'identificatore non viene registrata affatto, così il ritentativo del
fornitore parte da uno stato pulito.

Il browser non può concedere accesso: checkout aperto, callback JavaScript di
successo, URL di ritorno, parametro di query o transaction ID inviato dal client
non producono alcun effetto, perché nessuno di essi può produrre una firma valida
e nessuno di essi è mai letto da questo percorso. La matrice degli attori è in
[security.md](security.md); la metà browser è descritta qui sotto.

### Checkout nel browser: Paddle.js, macchina a stati e attesa dell'entitlement

Il client completa il percorso senza aggiungere una seconda fonte di verità. Il
pulsante del pre-checkout chiama una rotta sola — `POST
/api/v1/scans/{scanId}/checkout`, quella dell'incremento precedente — e poi apre
la transazione che quella rotta ha creato o riutilizzato. Nessun valore del
percorso commerciale entra nel browser: né il prezzo, né il price ID, né la
chiave API, né il segreto del webhook.

`lib/scan-ui/checkout-overlay.ts` è l'unico modulo client che nomina il
fornitore, e la libreria non è importata staticamente: viene _caricata_ da un
`import()` dinamico valutato dentro `open()`, che gira solo dopo la pressione del
pulsante. Una pagina aperta, una scansione in corso o una preview in lettura non
scaricano nulla dal CDN del fornitore, e un report già sbloccato non carica mai la
libreria. L'istanza inizializzata è tenuta su `globalThis` con chiave
`ambiente:token`, così un Fast Refresh — che rivaluta il modulo — non inizializza
la libreria una seconda volta, mentre una configurazione diversa ottiene
un'istanza diversa. Un'inizializzazione fallita non viene memorizzata: il token
potrebbe semplicemente non essere utilizzabile in quel momento, e la pressione
successiva riprova. L'ambiente (`sandbox` o `production`) è dichiarato
esplicitamente prima dell'inizializzazione e mai dedotto dal prefisso del token o
da `NODE_ENV`; l'apertura chiede `displayMode: "overlay"`, `variant: "one-page"`,
tema chiaro e locale italiano, e non passa né `items`, né un price ID, né custom
data, né un customer, né un `successUrl` — un ritorno a questa pagina
significherebbe che la pagina può riconoscere un pagamento, e non può.

La macchina a stati del pagamento è una sola unione chiusa dentro il gradino
`checkout` del funnel (`lib/scan-ui/funnel.ts`): `pre_checkout`,
`creating_transaction`, `loading_checkout`, `checkout_open`,
`waiting_for_entitlement`, `unlock_delayed`, `unlocked`, `checkout_error`. Ogni
effetto parte da una transizione e non da un booleano: la richiesta di transazione
è avviata dalla pressione e non da un effetto su una fase — un effetto
rileggerebbe la fase che la richiesta stessa ha appena cambiato, e in sviluppo
girerebbe due volte, che è esattamente il doppione da non creare. La pressione è
rifiutata due volte: dal riferimento alla richiesta in volo e dalla stessa guardia
che la macchina applica all'evento che riceve.

Gli eventi che la libreria riporta sono informazioni non fidate, ridotti a quattro
fatti: `checkout.completed`, `checkout.closed`, un errore di pagamento e un
avviso. I loro payload non sono inoltrati, mostrati o registrati; il transaction ID
di un evento è confrontato una volta con quello aperto e poi dimenticato.
`checkout.completed` non concede nulla: chiude lo stato di pagamento, mostra
"Pagamento ricevuto, stiamo sbloccando il report" e avvia una lettura del server.
`checkout.closed` riporta al pre-checkout senza errore e senza avviare una seconda
transazione. Un errore diventa una frase italiana di questo build, mai un testo del
fornitore. Un avviso è ignorato finché la finestra è aperta — il pagamento può
ancora concludersi, e uno stato di errore qui rifiuterebbe proprio l'evento che lo
riporta — e diventa una indisponibilità sanificata solo quando non c'è più nulla
di aperto. Un evento che non è uno dei quattro è ignorato.

L'attesa che segue un pagamento è un'attesa sul server, non sul fornitore:
`watchScan` rilegge la proiezione commerciale già esistente ogni 2 secondi per un
budget complessivo di 60 secondi, si interrompe su smontaggio, navigazione, nuova
pressione ed entitlement attivo, e non crea né una scansione né una transazione.
Se il server dichiara l'entitlement, il report completo viene riletto e il paywall
è sostituito dal report con i suoi export; se la notifica tarda, la pagina dice
"Il pagamento è stato ricevuto, ma lo sblocco richiede più tempo del previsto.
Aggiorna lo stato tra qualche istante." e offre un solo comando, `Aggiorna stato`,
che è una lettura in più. Non suggerisce di pagare di nuovo, perché nulla è andato
perso.

Il documento della pagina di scansione porta una Content Security Policy propria
(`lib/csp.ts`, applicata da `src/proxy.ts` con matcher `/scans/:scanId`): nonce per
richiesta, `strict-dynamic`, nessun `unsafe-eval` in produzione, e le sole origini
Paddle necessarie — l'host dello script, quello del foglio di stile dell'ambiente,
il frame del checkout e i due endpoint di connessione. Un deployment senza
fornitore riceve una policy che non nomina alcun host di pagamento, e nessuna
altra pagina dell'applicazione riceve una policy o un'origine in più. La tabella
delle origini, con la ragione di ciascuna, è nel modulo stesso.

Il token client è l'unico valore Paddle ammesso nel browser, è pubblicabile per
definizione e arriva solo nella risposta della rotta di checkout, dopo che il
chiamante ha autenticato e dimostrato di possedere la scansione: non compare in un
log, non è restituito a un chiamante anonimo, non è letto da una rotta non
commerciale e non è mai scritto in `localStorage`, `sessionStorage`, cookie o
IndexedDB. All'apertura del checkout il fornitore riceve dati tecnici del browser,
l'indirizzo IP, il transaction ID e ciò che l'acquirente digita nella sua finestra;
i dati di pagamento sono gestiti direttamente da Paddle e questa applicazione non
riceve né conserva numero di carta, CVV o dettagli del metodo di pagamento.

**Nessun pagamento reale è stato eseguito.** Il percorso è coperto da test offline
con una libreria iniettata e da test browser con una libreria finta, e la
procedura per la prima prova in Sandbox è in [runbook.md](runbook.md).

### Semantica terminale e copertura tecnica

`deriveScanTerminalStatus(report)` in shared/scan-lifecycle.ts è pura, senza clock
o IO e indipendente dall'ordine delle evidenze. Si usa solo dopo la valutazione:
un report assente/invalido produce `failed`; un report valido produce `partial`
se dichiara già raccolta incompleta (`job.status`) o contiene segnali tecnici
strutturati di perdita, altrimenti `completed`. Non interpreta testi di reason,
limitations, rationale o coverageWarnings, né rischio, confidenza o esiti delle regole.

Segnali: summary HTML partial, URL pendenti, coda troncata, pagine osservate inferiori
ai tentativi; pagine partial/error/not_analyzable, errori di parsing, flag di
troncamento o conteggi conservati inferiori agli osservati; troncamenti di form,
campi e anchor; trasporto 1.0.0 interrotto o con codice errore non nullo. Budget
pagine/richieste/byte e problemi su pagine secondarie passano tramite questi campi,
non tramite riconoscimento dei messaggi. Riferimenti HTML invalidi rendono il report
inutilizzabile per la nuova finalizzazione. Schemi e lettura dei report storici,
cataloghi e lock restano invariati; nessun report precedente viene riscritto.

L'application service normalizza lo stato del nuovo report prima di salvarlo;
il contratto ManagedScanJob rifiuta completed in contraddizione con tali segnali.
Partial conserva il report e non contiene errore fatale; failed conserva solo
l'errore pubblico. Un errore non fatale già raccolto nelle evidenze non diventa
automaticamente fallimento: è l'executor a interrompere i casi fatali che impediscono
un report valido. Gli errori di validazione della submission restano rifiuti prima
della creazione del job, non job fittizi falliti.

Completed non significa copertura dell'intero sito o adeguatezza giuridica.
Privacy non osservata, possibili problemi, esiti manuali/non applicabili e perfino
un errore del singolo controllo non sono da soli limiti di raccolta. Il collector
attuale dichiara sempre coverage partial: l'executor la conserva nello stato del
report, anche quando il summary della sola coda limitata è complete. Non si elimina
questa dichiarazione automaticamente. Il worker offline rimane quindi partial.
