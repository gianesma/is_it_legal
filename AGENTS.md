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

- `apps/web`: Next.js App Router. Le route sono gusci sottili sopra la composizione in `src/lib/scan-api` e `src/lib/auth`; la seconda è disattivata per default. Con l'autenticazione attiva il fornitore email è un valore chiuso `none|resend`: `resend` invia davvero, `none` non invia nulla. Nessun invio reale è stato ancora eseguito né verificato.
- `apps/worker`: processo Node separato; valida la configurazione, esegue un job offline, verifica la coda vuota ed esce. `worker:check` usa l'entry dedicata `check-entry.ts`: non legge `.env`, non importa daemon, health, executor o PostgreSQL e ignora le variabili daemon/rete, quindi resta offline e termina da qualsiasi directory.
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
`pnpm check:all` aggiunge le suite che richiedono PostgreSQL reale
(`pnpm test:database`, `pnpm test:integration`) e `pnpm worker:check`; le due
suite PostgreSQL sono opt-in e non partono senza il database di test dedicato.
Turbo compila le dipendenze prima dei controlli; non lanciare test dei singoli
workspace su un checkout pulito senza prima compilarne le dipendenze.
`pnpm worker:check` è offline e terminante da qualsiasi directory: non dipende
da `.env` locali né dalle variabili d'ambiente del processo.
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

`html-contact-form@1.0.0` specializza ObservedEvidence con payload scalari in
shared/contact-form-evidence.ts; validare anche i riferimenti con
contactFormCollectionEvidenceSchema. Solo nomi di vocabolari chiusi: mai valori,
nomi tecnici, label, email, azioni complete o chiavi CAPTCHA. Il catalogo 1.4.0 è
il default risolto delle nuove richieste: cinque regole prudenti (quattro UE27/GB
su reperibilità privacy presso moduli contact/support e revisione statica delle
scelte marketing, più una baseline tecnica globale condivisa sulla configurazione
di invio, senza duplicazioni geografiche). I cataloghi 1.0.0–1.3.0 restano ciechi
al flusso; dispatcher esplicito senza fallback per versioni sconosciute; migrazione
006 forward-only; lo schema dei report storici resta invariato.

## Buona condotta del crawler

Ogni richiesta porta uno User-Agent applicativo stabile e validato
(`SCAN_USER_AGENT`; default `site-compliance-scanner/0.1.0`, mai un browser
comune; in produzione è richiesto il contatto HTTPS `(+https://...)` e i token
browser-like sono rifiutati). Con `SCAN_ROBOTS_ENABLED=true` il collector
recupera `/robots.txt` una sola volta per origine, prima della homepage, sulla
stessa sessione sicura (consuma i budget), con redirect soggetti ai controlli
SSRF/allowlist e nessun contenuto conservato. Semantica di matching completa
della RFC 9309, sviluppata sulla RFC senza consultazione runtime: il pattern
corrisponde al primo ottetto del path URI (§2.2.2), `*` in qualsiasi posizione
e di qualunque lunghezza, slash compresa (§5.1), `$` come ancoraggio dell'intero
pattern alla fine del path, nomi direttiva case-insensitive con valori
case-sensitive, gruppi multipli e più User-Agent uniti, `#` non percent-encoded
che avvia un commento ovunque nella riga (ABNF `EOL = *WS [comment] NL`, senza
spazio precedente richiesto) con `%23` che resta ottetto letterale del pattern,
Disallow vuota senza effetto, normalizzazione percent-encoding della RFC
(ottetti ASCII non riservati decodificati su entrambi i lati, riservati mai
decodificati, ottetti non-ASCII percent-codificati su entrambi i lati prima del
confronto, §2.2.1), regola più specifica (maggior numero di ottetti dello span
corrispondente) con parità a favore di Allow. Il matcher è un programma
dinamico rolling completo (KMP per segmento, nessuna scelta greedy, nessun
backtracking, nessuna regex/ReDoS): costo deterministico O(segmenti × (path +
pattern)) per regola, verificato esaustivamente contro un oracle di riferimento
su alfabeti piccoli (test differenziale). Restano escluse, e vengono ignorate
come consente la RFC, le direttive non di matching (Sitemap, Crawl-delay, ...).
Fail closed: UTF-8 invalido (anche spezzato tra chunk), pattern non
interpretabile, percent-encoding malformato nelle regole, righe/regole/pattern/
complessità oltre limite bloccano la scansione con codice tecnico sanitizzato.
Streaming: limite di parsing 500 KiB esatti (512000 byte, minimo RFC §2.5),
`Content-Length` oltre il limite rifiutato prima di leggere il body, body
chunked interrotto al primo chunk oltre soglia, parsing incrementale per riga
con decoder UTF-8 fatal — il body non viene mai conservato intero, solo la riga
corrente — byte letti conteggiati nel budget di sessione, connessione chiusa e
mai riusata; il fallback su trasporti senza hook additivo conserva il corpo
intero entro lo stesso limite. Limiti implementativi aggiuntivi, documentati
come tali e senza pretesa di conformità completa per file che li superano:
riga direttiva ≤ 4096 byte (post-commento), ≤ 1024 regole, pattern ≤ 1024 byte,
≤ 32 segmenti `*`, path candidato ≤ 4096 byte e budget di matching a priori
8 M operazioni — ogni superamento è fail-closed (file rifiutato o candidato
bloccato), mai interpretazione permissiva. 404/410 consentono,
401/403/429 bloccano senza retry, 5xx/timeout/TLS/DNS/redirect bloccato/file
malformato o oltre limite falliscono chiusi. Una pagina vietata non viene mai
richiesta (solo un conteggio in limitazione) e robots.txt non è autenticazione
né prova di autorizzazione. Pacing per origine con intervallo minimo validato
(`SCAN_PACING_MIN_INTERVAL_MS`, default 1000), clock/sleep iniettati e
cancellabili; concorrenza 1; nessun coordinamento distribuito tra worker in
questo incremento (limite documentato). Gate produttivo: con
`NODE_ENV=production` e scansione di rete/daemon abilitata, robots attivo,
User-Agent con contatto HTTPS e pacing > 0 sono obbligatori e la configurazione
incompleta è rifiutata prima di pool, DNS, socket o readiness; il bypass
(`SCAN_ROBOTS_BYPASS`) è solo locale/test ed è vietato in produzione.

## Coordinamento distribuito per origine

L'identità di origine è lo SHA-256 dell'origine canonica calcolato con le
utility URL esistenti (`originKeySha256`) prima di ogni persistenza: mai
origine, hostname o URL aggiuntivi, mai l'hash in API, log o report, e il
replay idempotente conserva la stessa origine. La migrazione forward-only 009
crea `scan_origin_leases` (owner token, scadenza, `next_allowed_at`); le righe
storiche pre-009 non hanno lease e vengono trattate come origine assente al
claim, serializzando prudentemente la transizione. Un solo owner attivo per
origine tra worker/processi/pool: claim job e acquisizione origin lease nella
stessa transazione; se la prima origine in coda è occupata il worker acquisisce
un job di un'altra origine (batch limitato, nessuno starvation né loop
aggressivo); origini diverse procedono in parallelo. Heartbeat rinnova job e
origin lease atomici; la perdita di una delle due ownership interrompe subito
senza persistere nulla. La finalizzazione terminale rilascia l'origin lease
nella stessa transazione e applica un cooldown configurabile e validato sul
clock PostgreSQL; dopo un crash la lease è recuperabile solo a scadenza, il
token stale non rinnova, non rilascia, non finalizza, e lo shutdown con job
running conserva la lease fino alla scadenza. Nessun advisory lock su
connessioni dedicate durante la scansione. Configurazione: durate
lease/cooldown/heartbeat validate e coerenti (`SCAN_ORIGIN_LEASE_MS`,
`SCAN_ORIGIN_COOLDOWN_MS`, `SCAN_HEARTBEAT_MS`; in produzione la rete richiede
repository PostgreSQL — mai fallback memory — e heartbeat strettamente
inferiore a entrambe le scadenze); il pacing intra-scan resta invariato. La
retention elimina solo origin lease rilasciate e molto oltre il cooldown, mai
lease attive; la readiness include la 009; i log portano soltanto
eventi/codici/conteggi, mai l'origin hash. L'adapter memory replica lo stesso
comportamento osservabile con clock iniettato (solo test/sviluppo).

## Health, readiness e osservabilità

Web: `GET /api/health/live` risponde senza toccare DB o configurazione;
`GET /api/health/ready` è pronto senza pool con la scan API disabilitata, altrimenti
verifica in sola lettura configurazione, pool condiviso e `schema_migrations`
(ordine e checksum attesi, mai applicati) con timeout breve. Risposte minimali
solo `{"status":"ok"}` / `{"status":"unavailable"}` (200/503, `Cache-Control:
no-store`, nessun cookie, nessun dettaglio). Worker: stato
`starting|ready|stopping|unavailable`, liveness distinta da readiness, health
server opzionale (`WORKER_HEALTH_ENABLED`, default off) solo loopback e mai
attivo in fixture/import/build/`worker:check`; durante lo shutdown la readiness
cala subito e server e pool vengono chiusi. Logger strutturato a schema chiuso
in `shared/observability.ts` con dipendenza iniettata: soli eventi minimi
(avvio/arresto, readiness, job claimed/terminal, codici sanitizzati, durata e
conteggi), mai URL, hostname, IP, cookie, hash di scope, credenziali, HTML,
evidenze o cause; nessun log per il polling riuscito ripetitivo. Il correlation
ID delle risposte API è generato internamente o accettato dall'header in entrata
solo nel formato stretto, ed è solo un'eco: mai usato come autorizzazione.

## Retention e cancellazione automatica

La retention è un comando di manutenzione PostgreSQL separato
(`pnpm --filter @site-compliance/database retention`), disabilitato per default e
con dry-run a soli conteggi aggregati. Policy: `completed|partial` senza
entitlement eliminabili dopo 7 giorni da `finished_at`
(`SCAN_RETENTION_UNPAID_REPORT_DAYS`, default 7, validato 1–3650; il vecchio
`SCAN_RETENTION_COMPLETED_DAYS` da 30 giorni è sostituito e non più letto),
`failed` dopo 7 con la propria policy separata, `queued|running` mai; contatori
quota solo a fine finestra più margine; migration history mai toccata. Batch con
`FOR UPDATE SKIP LOCKED`, selezione e cancellazione nella stessa transazione con
ricontrollo di stato e cutoff sul clock PostgreSQL; sweep concorrenti sicuri.
Cancellazione hard: report e idempotency record non recuperabili, GET → 404;
nessuna archiviazione o legal hold. La policy tiene conto degli entitlement:
`SCAN_RETENTION_ENTITLEMENT_DAYS` (default 365, validato 1–3650) è il periodo
acquistato di un entitlement attivo a partire dal grant; un entitlement scaduto
vale il proprio `expires_at`, uno revocato la scadenza originariamente concessa
(mai una cancellazione retroattiva), e nessuno stato scende sotto la finestra
gratuita. Un entitlement di un altro account o scansione non protegge il report;
le righe di entitlement sono eliminate nello stesso batch, prima della scansione
(le foreign key sono RESTRICT), quindi nessun fallimento di chiave esterna. Log
solo conteggi/durata/codici; pool chiuso ed uscita non-zero su errore. In
produzione la retention è un requisito operativo schedulato esternamente:
nessun processo periodico parte automaticamente da import/build/test.

## Quote distribuite sulla creazione

La creazione delle scansioni è limitata da tre quote atomiche nel repository
(memory e PostgreSQL, stesso contratto): quota per client anonimo
(`clientScopeHash`), quota per origine canonica (solo SHA-256 persistito) e limite
globale dei job `queued|running`. Replay idempotente e conflitto 409 non consumano
quote; solo la creazione effettiva consuma, nella stessa transazione del job
(PG: advisory lock di creazione + clock SQL; memory: clock iniettato). Migrazione
forward-only 007; nessun indirizzo IP raccolto o persistito. Quota superata →
429 RFC 7807 con `Retry-After` intero e `Cache-Control: no-store`, senza rivelare
quale quota; errore repository → 503 sanitizzato; nessun fallback permissivo.
In produzione `SCAN_API_ENABLED=true` richiede `SCAN_RATE_LIMIT_ENABLED=true`
(fail closed); il bypass è solo locale/test ed è rifiutato in produzione.
Cancellare il cookie aggira soltanto la quota client: origine e limite globale
restano attivi. Limiti conservativi documentati in `apps/web/.env.example`.

## Scansione one-shot controllata

Il comando locale `apps/worker` `one-shot` (entry `one-shot-entry.ts`, mai il daemon)
esegue una sola scansione reale su opt-in espliciti `SCAN_ONE_SHOT=true` e
`SCAN_NETWORK_ENABLED=true`, rifiutata in produzione. Destinazione HTTPS senza
credenziali né query, con hostname in un'allowlist esatta in un file separato non
committato; ogni redirect è rivalidato contro l'allowlist prima della connessione e
tutte le protezioni SSRF restano attive. Limiti solo restringenti (3 pagine,
10 richieste, 1 MiB/risposta, 3 MiB totali, 30 s, concorrenza 1) tramite
`narrowScanLimits`; nessun file pubblicato è modificato e il trasporto non è
duplicato né indebolito. `SCAN_ONE_SHOT_DRY_RUN=true` valida configurazione,
allowlist e budget senza rete. Log solo job ID, fase, conteggi e codici sanitizzati;
report persistito e valutato con il catalogo 1.4.0; cleanup garantito anche su errore.
Non abilitare mai `SCAN_API_ENABLED`, il daemon di rete o l'one-shot senza richiesta
esplicita e senza autorizzazione della destinazione.

URL, sede legale e mercati sono dichiarazioni dell'utente e vanno sempre richiesti
esplicitamente: tutti e tre obbligatori, nessun default, nessuna deduzione dal dominio o
dal contenuto, nessun completamento dai mercati alla sede. L'elenco dei mercati è di
codici paese separati da virgola oppure il solo token `worldwide`, con la semantica e le
incompatibilità del contratto condiviso: una sede o dei mercati mancanti, vuoti o non
validi falliscono prima di allowlist, DNS, pool e rete, e la submission validata e risolta
è quella persistita e usata per applicabilità, idempotenza e report. Non dedurre mai la
sede dal dominio e non eseguire ricerche accessorie — motori, WHOIS, registri, pagine
pubbliche — per "correggere" o completare questi valori: se mancano o non convincono,
l'azione corretta è chiedere all'utente che li dichiari, mai indovinarli. Il dry-run
valida l'intera submission senza rete, pool o repository e mostra solo i codici dichiarati
e un hostname redatto.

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

## Account provider-neutral e proprietà delle scansioni

Il principal è discriminato in shared/scan-ownership.ts: anonimo con
`clientScopeHash` oppure account con `accountId`. `canAccessScan` è l'unica
decisione di proprietà: le superfici (report, PDF, JSON, prompt AI) passano da
`readStatus`/`readReport`, che applicano la policy condivisa e non confrontano mai
identificatori per conto proprio; `readForPrincipal` resta la lettura generica con
principal discriminato. Ogni diniego è lo stesso `not_found`: non
distinguere "non esiste" da "non è tuo" e non enumerare job altrui. La claim
(`application.claimAnonymousScan`) è atomica e idempotente, valida in ogni stato
del ciclo di vita, non modifica richiesta, stato, fase, report, lease, chiave
idempotente o quota, non ammette trasferimenti successivi tra account e revoca
l'accesso anonimo. Provider e subject non compaiono in log, errori pubblici,
report o risposte. Persistenza: migrazione forward-only 010 (le 001–009 restano
byte-identiche), `accounts` + `account_identities` con PK `(provider, subject)`,
`scan_jobs.account_id` nullable con foreign key `ON DELETE RESTRICT`; le righe
storiche restano `NULL` e non vengono riscritte. Il ramo `account_id` del trigger
`enforce_scan_job_transition` ammette solo `NULL` → valore con tutte le altre
colonne identiche: nessun ORM e nessuna dipendenza nuova.

L'autenticazione è un adapter sopra questa fondazione, in
`apps/web/src/lib/auth`: Better Auth 1.7.7 con il plugin Email OTP ufficiale,
sul pool condiviso e senza ORM, disattivata per default. Il principal account è
prodotto **solo** da lì, dopo una verifica riuscita, tramite
`resolveAccount({ provider: "email-code", subject })`; nessun header HTTP viene
interpretato come identità e non va creata autenticazione fittizia altrove.
L'email resta confinata nel namespace `auth_*` (migrazione 011): non copiarla in
`scan_jobs`, report, log o metadati di pagamento, e non usarla come chiave di
proprietà. La consegna dei codici passa dall'adapter Resend (`RESEND_API_KEY`,
`AUTH_EMAIL_FROM`, endpoint fisso, `fetch` nativo iniettato nei test) solo se
`AUTH_EMAIL_PROVIDER=resend`, obbligatorio in produzione con l'autenticazione
attiva; con `none` la consegna fallisce con `no_provider` e il client non cambia
risposta. L'adapter catturante esiste solo per dependency injection nei test e
non è selezionabile dall'ambiente. Dettagli e runbook in
`docs/authentication.md`.

## Prodotto commerciale, preview gratuita ed entitlement del report

Un solo prodotto iniziale, definito in `shared/commercial.ts` con codice stabile
`full_report_single_v1`: acquisto una tantum, ambito `single_report`, EUR, `890`
unità minori, presentazione `€8,90` IVA inclusa ove applicabile; niente
abbonamento, crediti o rinnovo automatico. Il prezzo resta descrittivo per il
client: prezzo, valuta e codice prodotto non sono mai letti dal browser, che
riceve solo il transaction ID della transazione che il server ha già creato. `shared/report-preview.ts` definisce la
preview gratuita: proiezione chiusa e canonica di una scansione terminale (host
redatto, conteggi, copertura, messaggio canonico, limitazioni, disclaimer, flag
commerciale) e unico payload terminale che la route di stato può restituire;
titoli e ID di regola, motivazioni, evidenze, suggerimenti, fonti, URL osservati,
prompt e testo del report non hanno alcun percorso verso di essa, e l'area
bloccata della pagina è solo una presentazione di questo oggetto — nomi generici
di sezione, conteggi consentiti, barre decorative `aria-hidden` — mai una copia
nascosta del report: la redazione è lato server, la sfocatura è grafica.
`shared/entitlement.ts` definisce l'entitlement provider-neutral (soli
identificatori opachi, chiave provider e riferimento di transazione; nessun dato
personale) e la decisione unica `decideReportAccess`: prova anonima = seguire la
scansione e leggere la preview, proprietà = nulla da sola, entitlement attivo =
contenuto completo e solo per l'account proprietario; `expired` è derivato dal
clock PostgreSQL, mai memorizzato, e l'entitlement di un altro account non viene
nemmeno letto. `authorizeReport` interroga il repository solo per l'account che
possiede la scansione. La route `GET /api/v1/scans/{id}/report` e le superfici
complete (vista report, PDF, JSON scaricato nel client, prompt AI) mappano tutte
la stessa decisione tramite `readFirst`; `401` = serve una sessione, `402` =
entitlement mancante, scaduto o revocato (corpo minimale `report_locked` con
prodotto e prezzo di catalogo, `Cache-Control: no-store`), `404` = diniego non
enumerabile. Nessun endpoint pubblico crea entitlement, nessuna route
admin/debug, nessun bypass `NODE_ENV`, nessun endpoint di simulazione pagamento.

Il funnel ha ora la sua interfaccia, in `apps/web/src/lib/scan-ui`: proiezione
gratuita, invito, dialogo di accesso senza password nella stessa pagina, riscatto
automatico della scansione anonima e schermata pre-checkout. Il flusso è uno state
machine esplicito (`funnel.ts`) e ogni effetto parte da un passo, non da un
insieme di booleani: il riscatto avviene una sola volta e la route resta
idempotente. L'accesso non conserva nulla nel browser — indirizzo e codice vivono
nei campi del form e nello stato del componente — e ogni rifiuto mostrato è una frase
italiana di un set chiuso, senza fornitore, host, codice di stato o stack. La
disponibilità del pagamento è una capability risolta sul server
(`resolveCheckoutCapability`, registro chiuso `none` | `paddle`) e passata alla
pagina come proprietà: senza fornitore, o con un fornitore configurato a metà, il
pulsante è inattivo e dice `Pagamento non ancora disponibile`. Non si simula un
pagamento, non si crea un entitlement, non si inventa un URL. Con il fornitore
completo — backend Paddle e token client — il pulsante apre il checkout Paddle in
overlay sopra la pagina, dopo aver chiesto al server la transazione: la libreria
del fornitore è caricata solo dopo quel click, il browser non riceve prezzo né
chiavi, e l'esito `checkout.completed` non sblocca nulla. Il report completo
compare soltanto quando la proiezione commerciale risponde che l'entitlement è
attivo, cioè dopo la notifica firmata; se tarda, la pagina offre `Aggiorna stato`
invece di chiedere di pagare di nuovo. La preview gratuita dura
7 giorni dalla conclusione ma il report completo non è compreso in quei giorni.
L'unica email che il processo può inviare è il codice di accesso, e solo con
`AUTH_EMAIL_PROVIDER=resend` e credenziali configurate: qui non esiste alcun
percorso che invii email commerciali, e nessun invio reale è stato verificato.
Dettagli in `docs/product-scope.md`, `docs/scan-api-v1.md`,
`docs/scan-report-flow.md` e `docs/database.md`.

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
