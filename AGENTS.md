# site-compliance-scanner

## Obiettivo e limiti

Piattaforma per audit tecnici informativi di siti pubblici. Separare sempre fatti
osservati, prove, valutazioni delle regole e suggerimenti. L'assenza di evidenze non
dimostra conformità. Non presentare risultati come consulenza, certificazione o
verdetto legale. Nome provvisorio centralizzato in `packages/shared/src/index.ts`.

Il trasporto HTTP reale è disponibile come libreria Node; homepage e avvio worker
non avviano scansioni. Non aggiungere autenticazione, pagamenti, servizi AI, email,
integrazioni esterne o credenziali senza un compito che li richieda.

## Struttura

- `apps/web`: Next.js App Router, pagina provvisoria e future API.
- `apps/worker`: processo Node separato; valida la configurazione, esegue un job offline, verifica la coda vuota ed esce.
- `packages/shared`: schemi Zod, tipi derivati, URL ed environment.
- `packages/scanner-core`: orchestrazione, trasporto HTTP Node protetto, collector di trasporto e HTML statico limitato.
- `packages/rules`: catalogo tecnico versionato, applicabilità e valutazione pure; nessuna regola legale.
- `packages/database`: port repository con adapter in memoria e PostgreSQL Node-only; migrazioni separate dal runtime.
- `packages/ui`: componenti React essenziali.
- `docs`: ambito, architettura, modello di conformità e sicurezza.

## Convenzioni

TypeScript strict, ESM, `import type`, niente `any` e niente cast per aggirare errori.
Nei pacchetti Node usare estensioni `.js` negli import relativi TypeScript. Importare
altri workspace solo dal loro export pubblico `@site-compliance/*`, mai da `src`.
Validare input non fidati con Zod; derivare i tipi dagli schemi. Configurazione env
solo tramite parser condivisi e solo sul server. Non registrare valori segreti.
Non aggiungere dipendenze di produzione senza una motivazione concreta.
Aggiornare documentazione e test quando cambiano contratti, regole o sicurezza.
Una regola richiede ID, versione, giurisdizione, fonte e intervallo di validità.
Non modificare retroattivamente versioni già utilizzate nei report.

## MVP deterministico senza AI

Nessuna AI durante le scansioni: niente SDK/provider LLM, modelli locali, prompt,
embedding, database vettoriali, classificazioni AI o variabili env AI, neppure
tramite dipendenze indirette. I valutatori sono funzioni pure, senza rete, clock
implicito o casualità. Passare timestamp espliciti. Una futura analisi opzionale
separata richiederà una decisione architetturale; non predisporre codice vuoto.
Usare `evaluateCatalog` o `evaluateScanEvidence` per il percorso completo.
Il catalogo storico 1.0.0 contiene soltanto quattro baseline di trasporto.
Il default di evaluateScanEvidence è 1.1.0: quattro controlli documentali UE/GB
di reperibilità privacy e riferimento nella pagina di un possibile form di contatto,
non adeguatezza giuridica. Il resolver e il motore generico restano 1.0.0.
Calcolare buildSiteEvidenceIndex una sola volta; rules non dipende da scanner-core.
Il vecchio hash resta invariato con snapshot del contratto esteso; nuovi cambiamenti
richiedono nuove versioni, mai aggiornamenti degli hash pubblicati. `worldwide`
espande gli ambiti supportati e conserva un avviso di revisione, non copertura mondiale.
Non nascondere esiti inconcludenti, manuali o errori nel riepilogo.
Il lock in `packages/rules/publications` vincola metadati, logica e contratti:
dopo la pubblicazione, nuove semantiche richiedono nuove versioni e snapshot
conservati, non l'aggiornamento del vecchio hash per far passare i test.

## Comandi dalla root

`pnpm install --frozen-lockfile`, `pnpm dev`, `pnpm build`, `pnpm lint`,
`pnpm typecheck`, `pnpm test`, `pnpm format`, `pnpm format:check`, `pnpm worker:check`.
Turbo compila le dipendenze prima dei controlli; non lanciare test dei singoli
workspace su un checkout pulito senza prima compilarne le dipendenze.
Non lasciare server attivi al termine, non fare deploy o commit senza richiesta.

## Sicurezza dello scanner

Leggere `docs/security.md` prima di aggiungere accesso di rete. Accettare solo URL
HTTP(S) pubblici, senza credenziali. Bloccare localhost, loopback, reti private,
link-local, metadata endpoint e indirizzi speciali. Validare tutte le risposte A/AAAA
e ogni redirect. Il controllo URL o DNS da solo non impedisce SSRF: servono IP
vincolato alla connessione, controllo del peer e isolamento egress, anche per ogni
sottorisorsa del futuro browser. Le richieste reali passano esclusivamente da
`@site-compliance/scanner-core/transport`: export Node-only, mai dal client o da
`apps/web`. Nessun `fetch` diretto. Non esportare porte di test o opzioni che
aggirino la policy. Una sessione di trasporto per scansione; non ricrearla per
azzerare i budget. Solo GET/HEAD, niente header arbitrari o credenziali.
Imporre limiti a tempo, byte decompressi, pagine, richieste e redirect; concorrenza
e rate limiting anche globali/per origine. Non autenticarsi, compilare o inviare
moduli. Nessun traffico verso i siti dai test unitari.

## Istruzioni locali dell'ambiente corrente

Riferimento fornito dall'utente: `@C:\Users\gioes\.codex\RTK.md`.
In questo ambiente i comandi shell devono usare `rtk` (anche tramite percorso
assoluto se non è nel PATH). È una convenzione locale, non una dipendenza del progetto.

## Trasporto ed evidenze

Il trasporto usa DNS A/AAAA esplicito, socket con IP vincolato e verifica del peer
prima di HTTP/TLS; Host, SNI e identità del certificato restano quelli originali.
Ogni redirect usa un nuovo socket e una nuova risoluzione. Non introdurre pool,
proxy automatici, decompressione o retry su IP alternativi senza riesame di sicurezza.
I budget DEFAULT_SCAN_LIMITS sono applicati per sessione. Quote globali e per origine,
concorrenza tra worker e isolamento egress restano responsabilità infrastrutturali.
Il codice non sostituisce firewall o isolamento di rete.

Il collector di trasporto non salva HTML, cookie, header grezzi o dettagli completi dei certificati.
Conserva URL ridotti all'origine, presenza HSTS, stato, TLS, date e byte letti.
Non loggare input, errori nativi, socket o request object. Usare errori pubblici
a codice stabile: nessuna causa originale o stack. Anche i log infrastrutturali
devono rispettare la minimizzazione. Non avviare scansioni da argomenti CLI.

## Collector HTML statico

Leggere le sezioni HTML di docs/security.md e docs/architecture.md. L'API Node-only
`@site-compliance/scanner-core/html` non deve essere importata dal web. Usare una sola
sessione di trasporto per tutta la raccolta; clock esplicito e nessuna rete fuori
dal trasporto. `allowRedirect` può solo restringere, mai autorizzare una destinazione
SSRF. `consumeDocument` è sincrona e riservata a codice attendibile: non conservare
o loggare buffer, DOM, oggetti callback o URL di navigazione non redatti.

Origine = destinazione finale della prima richiesta; pagine successive solo stessa
origine, anche attraverso redirect. Massimo 10 pagine/50 richieste; una alla volta.
Non seguire query, azioni, autenticazione, carrello, ricerca, download o action dei
form note. Non eseguire JS/CSS/iframe, non scaricare sottorisorse, non inviare form.
Usare parse5, non regex per HTML generale. Candidati IT/EN centralizzati: parole
chiave non dimostrano correttezza documentale o obblighi. Nessuna nuova regola
documentale senza revisione e versione propria; catalogo 1.0.0 e lock invariati.

`html-static@1.0.0` specializza ObservedEvidence con payload scalari in shared/html.ts.
Validare anche i riferimenti con htmlCollectionEvidenceSchema. Non aggiungere HTML,
valori dei campi, token hidden o sorgenti inline alle prove. Conservare conteggi,
troncamenti, limiti ed errori senza presentarli come copertura completa del sito.

## Application layer e job

Usare il subpath Node-only `scanner-core/application`, con repository, executor,
ID, token di acquisizione e clock iniettati. I contratti additivi sono in
shared/scan-lifecycle.ts: non riscrivere quelli storici vincolati ai cataloghi.
Il repository è l'unico confine delle transizioni atomiche; niente aggiornamenti
generici dello stato. Il token resta interno, le fasi sono monotone e completed
richiede il salvataggio del report. Errori pubblici solo a codice e messaggio
fisso: non loggare job completi o cause native. La memoria non offre durabilità
o garanzie distribuite. Il worker run-once usa solo fixture, mai input CLI per
scansioni arbitrarie; nessuna API pubblica o scansione reale abilitata.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:

- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).

Formatting: run `pnpm format` after graph updates. Published/versioned graph JSON,
HTML, labels, manifests, reports and saved dated outputs remain in Prettier checks;
do not hand-edit generated content. Only `/graphify-out/cache/` and the three
intermediate extraction files `.graphify_ast.json`, `.graphify_cached.json`,
`.graphify_detect.json` are excluded. These are machine-generated working data,
even where already tracked; no files are removed from Git by this convention.
The installed cache layout uses the graph output root; relocating all Graphify
output is unnecessary and would disrupt existing paths/hooks. Maintained hooks,
skills and instructions stay formatted, not ignored. Do not ignore all of graphify-out.
