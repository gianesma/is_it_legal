# Architettura

Il [contratto HTTP scansioni v1](scan-api-v1.md) definisce DTO e presenter puri
per gli endpoint futuri. Nessuna route è attiva e nessuna API è collegata al database.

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

`scanner-core.evaluateScanEvidence` assembla il report senza contenere il catalogo
né importare client di rete dal proprio ingresso principale. Il worker usa soltanto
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
- `html/policy.ts`: indicatori IT/EN, priorità, esclusioni di navigazione e redazione.
- `html/parser.ts`: funzione pura `parseHtmlDocument(document, context)`, DOM transitorio
  e osservazioni strutturate. Niente rete o clock implicito. Le destinazioni da
  accodare sono SecureHttpUrl opachi con serializzazione redatta, non evidenze grezze.
- `html/collector.ts`: coda ordinata, una richiesta GET alla volta, metadati di
  trasporto associati alle pagine e riepilogo esplicito dei limiti. Clock iniettato
  per tutte le nuove evidenze; ID stabili da hash del job e ordinali deterministici.
- `shared/html.ts`: schemi specializzati dello stesso ObservedEvidence e limiti
  di estrazione. Nessun nuovo modello concorrente di report.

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
Valuta ora le due condizioni documentali del catalogo 1.1.0 per UE e GB.
Più evidenze di trasporto passate al catalogo richiedono
selezione umana, come già previsto; non si cambia questa semantica retroattivamente.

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
Il worker stampa anche le quattro nuove valutazioni della fixture HTML locale
(candidata privacy interna e modulo email/messaggio), poi termina.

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
L'ambito attuale è l'intera istanza repository: nessun utente/tenant o account.
Prima di un'API pubblica servirà una policy di ambito, autorizzazione e retention.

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
