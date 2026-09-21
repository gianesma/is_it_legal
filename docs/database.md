# Persistenza PostgreSQL dei job

Il repository conserva lo stesso ciclo di vita dell'adapter in memoria. Non abilita
API, homepage, scansioni Internet o un worker permanente. Ingresso Node-only:
`@site-compliance/database/postgres`; il barrel principale mantiene porta e memoria.
Il runtime non applica migrazioni automaticamente.

## Driver e configurazione

`pg@8.23.0` è il solo nuovo driver runtime; `@types/pg@8.23.1` serve alla compilazione
strict. Nessun ORM, Redis o framework di code. Il manifest pubblicato di pg richiede
Node >=16, compatibile con Node 20.19/22/24 del progetto. Il lockfile fissa anche
le dipendenze transitive. La CI usa `postgres:18.6`, senza tag latest.
Riferimenti: [node-postgres](https://node-postgres.com/),
[supporto PostgreSQL](https://www.postgresql.org/support/versioning/).

Il parser condiviso richiede una DATABASE_URL PostgreSQL con host e database
espliciti, senza fragment o parametri di query. Questo evita override nascosti di
host/opzioni nella stringa. `DATABASE_SSL=disable` è il default per sviluppo;
in produzione usare `verify-full`, certificato server verificabile e trust store
gestito. Non è disponibile una modalità TLS che ignori gli errori del certificato.
Le credenziali sono configurazione server, mai input del job.

Il pool è lazy: massimo 4 connessioni, attesa connessione 5 s, idle 10 s, statement
10 s, attesa risposta client 15 s, lock 5 s, transazione inattiva 15 s. Il proprietario del pool deve sempre
attendere `pool.end()` in finally. Worker e CLI lo fanno anche in caso di errore.
Gli errori operativi vengono ridotti a messaggi fissi senza cause native; anche
l'evento di errore di un client idle viene gestito senza stampare dati del driver.

## Schema e migrazioni

`001_scan_jobs.sql` crea `schema_migrations` e `scan_jobs`. Il job contiene ID
opaco, richiesta canonica JSONB, fingerprint SHA-256, chiave idempotente opzionale,
catalogo, stato, fase, tentativo, report/errore JSONB, ownership e lease interne.
Gli istanti sono timestamptz: creazione, aggiornamento, inizio, fine e lease.
Le date lette diventano ISO UTC con precisione al millisecondo. Richiesta, report
ed errore passano dagli schemi esistenti; la lettura verifica anche fingerprint e
coerenza dell'intero ManagedScanJob. JSON non validato non esce dal repository.

CHECK impongono report per completed/partial, errore per failed, mutua esclusione,
ownership e lease soltanto per running, date coerenti, fase e tentativo coerenti.
I collegamenti del report a ID, richiesta, stato e catalogo sono verificati anche
in SQL. La validazione completa dei report versionati e dei messaggi pubblici
resta in Zod. `002_monotone_transitions.sql` aggiunge un trigger: fase monotona,
nessun salto, immutabilità dei terminali e dei dati di submission, incremento del
tentativo solo all'acquisizione e nessun cambio owner prima della scadenza.

Indici: PK ID, UNIQUE chiave idempotente (NULL distinti), UNIQUE token attivi,
indice parziale coda per creazione/ID e indice parziale recovery per scadenza.
L'ordinamento degli ID usa COLLATE "C", coerente con il confronto della memoria.

Il runner legge solo SQL distribuito con il pacchetto, nomi numerati univoci in
ordine lessicografico, checksum SHA-256 dei byte UTF-8 esatti. `.gitattributes`
mantiene LF nei file SQL. Registra nome/checksum/data nello schema corrente
(public nel pool runtime; schema isolato nella suite). Un'unica transazione
comprende l'intero batch: ogni migrazione è transazionale e il fallimento annulla
anche quelle precedenti del batch. Prima del bootstrap acquisisce
`pg_advisory_xact_lock(1935892846, 1)`: due runner non possono intercalare DDL o
verifica dello storico. La seconda esecuzione non modifica nulla. Checksum cambiati,
migrazioni mancanti o inserite prima dello storico applicato sono rifiutati.
Non modificare una migrazione pubblicata: aggiungere il prossimo file numerato.
Nessun rollback distruttivo automatico; un batch oltre i timeout richiede un piano
di migrazione revisionato, non la disattivazione implicita dei limiti runtime.

## Quote di creazione distribuite

Con le quote attive (`SCAN_RATE_LIMIT_ENABLED=true`, default disattivato) la
transazione di creazione acquisisce un advisory lock fisso di creazione
(`pg_advisory_xact_lock`) che serializza i processi, poi verifica nell'ordine:
limite globale dei job `queued|running` (COUNT su scan_jobs), quota client
(`clientScopeHash`) e quota origine (SHA-256 dell'origine canonica, calcolato con
le utility URL esistenti prima dell'hash). Finestra fissa allineata all'epoca e
clock PostgreSQL per finestra e Retry-After; i contatori vivono in
`scan_quota_counters` (007, forward-only). Solo una creazione effettiva consuma:
replay idempotente e conflitto 409 restituiscono prima di ogni contatore, e
contatori e job committano o rollback insieme — un fallimento del contatore
annulla anche il job. Il cleanup è limitato: la transazione elimina solo le
finestre scadute delle due chiavi toccate. Nessun indirizzo IP, URL o cookie è
persistito nelle quote; le chiavi sono esclusivamente SHA-256 esadecimali. Senza
quote attive il comportamento resta quello storico. L'adapter in memoria replica
lo stesso contratto con clock iniettato.

## Retention e cancellazione automatica

Comando di manutenzione separato dal runtime (`pnpm --filter @site-compliance/database retention`,
solo PostgreSQL, mai un fallback in memoria), disabilitato per default: richiede
`SCAN_RETENTION_ENABLED=true`; `SCAN_RETENTION_DRY_RUN=true` restituisce solo
conteggi aggregati senza mutazioni. Policy predefinita e validata:
`completed|partial` eliminati dopo 30 giorni, `failed` dopo 7; `queued|running`
mai eliminati (anche con lease scaduta). Contatori quota eliminabili solo dopo
la fine della finestra più un margine (`SCAN_RETENTION_QUOTA_MARGIN_SECONDS`,
default 3600); la finestra configurata deve corrispondere a quella del rate
limiting. Migration history e metadati strutturali non vengono mai toccati.

Ogni batch seleziona con `FOR UPDATE SKIP LOCKED` e cancella nella stessa
transazione ricontrollando stato e cutoff sul clock PostgreSQL: sweep
concorrenti (più processi) non elaborano due volte la stessa riga, il limite di
batch (`SCAN_RETENTION_BATCH_SIZE`, default 100) e il numero massimo di batch
(`SCAN_RETENTION_MAX_BATCHES`, default 10) delimitano ogni esecuzione e un errore
annulla l'intero batch. La cancellazione è definitiva (hard delete): report e
record di idempotenza non sono recuperabili e le letture restituiscono 404;
nessuna archiviazione o legal hold in questo incremento. I log contengono solo
conteggi, durata e nomi evento: mai job ID, URL, hash, cookie, report o
credenziali; il pool è chiuso in `finally` e gli errori escono non-zero.

La migrazione 008 aggiunge due indici mirati (job terminali per `finished_at`,
contatori per `window_start`) senza modificare 001–007. Nessun processo
periodico parte automaticamente durante import/build/test: in produzione la
retention è un requisito operativo da schedulare esternamente (es. cron di
infrastruttura) con il dry-run periodico come controllo.

## Idempotenza e acquisizione

Create usa una transazione e `INSERT ... ON CONFLICT (idempotency_key) DO NOTHING`.
Un INSERT concorrente attende il vincitore; una successiva SELECT a READ COMMITTED
ne vede il risultato e confronta richiesta canonica e catalogo, non solo l'hash.
Payload equivalente restituisce existing, diverso conflict. Senza chiave ogni
invio crea un job diverso; nessuna deduplica per URL. La chiave è globale nella
tabella: non esiste ancora separazione per utente/tenant.

La claim usa una CTE con:

```sql
SELECT id FROM scan_jobs
WHERE status = 'queued'
   OR (status = 'running' AND lease_expires_at <= clock_timestamp())
ORDER BY created_at, id COLLATE "C"
FOR UPDATE SKIP LOCKED LIMIT 1
```

Nella stessa istruzione UPDATE e transazione assegna running, token opaco fresco,
lease e tentativo incrementato. Coda vuota restituisce null. Sotto concorrenza
sceglie il più vecchio tra i job non bloccati. Terminali esclusi.

## Lease, ownership e crash

`SCAN_LEASE_MS` è configurabile tra 1 s e 1 h, default 120 s. Soltanto il clock
PostgreSQL (`clock_timestamp()`) decide validità/scadenza e durata; i timestamp
del dominio rimangono espliciti e devono avanzare monotonicamente. Il confronto
della lease avviene dopo il row lock ed è ripetuto nella UPDATE finale: una lunga
validazione o attesa non permette di usare una lease già scaduta.

`renewLease` verifica owner/stato/scadenza e usa GREATEST per non accorciare una
lease valida. Non cambia il timestamp di progresso del dominio. `updatePhase`,
`completeJob`, `failJob` verificano le stesse condizioni. Risultati strutturati:
updated con job, not_found, ownership_lost, invalid_state. Input/report invalidi
restano errori di validazione/operativi; un normale conflitto non è un'eccezione.

Dopo scadenza `claimNext` può riassegnare il job incrementando attempt. Mantiene
startedAt e fase raggiunta: il nuovo executor ripete la raccolta offline e il
servizio tollera solo le notifiche precedenti alla fase già salvata, continuando a
verificare la sequenza interna dell'executor. Non riprende buffer o effetti esterni.
L'esecuzione è quindi almeno una volta, non exactly-once. Il token deve essere
nuovo per ogni acquisizione: il worker usa randomUUID. Il vecchio owner, anche se
riprende dopo il crash, non può rinnovare, avanzare, completare o fallire il job.
Completamento e fallimento salvano atomicamente il risultato e cancellano lease/token.
La credenziale e la scadenza stanno in ScanClaim interno, mai nel job pubblico.

Il servizio rinnova ai cambi di fase; non c'è heartbeat periodico. Un'operazione
che dura più della lease perde ownership e potrà essere ripetuta. Nessun massimo
tentativi, backoff, scheduler permanente o scansione Internet è aggiunto.

La memoria condivide le transizioni pure e la suite comportamentale, usa una Map
senza await tra controllo/scrittura e un clock lease iniettabile. Offre la stessa
semantica ma non durabilità o coordinamento tra processi. Nessuna simulazione SQL.

## Sviluppo locale e verifiche

Nell'ambiente di implementazione Docker/Compose e PostgreSQL Windows non sono
disponibili. La distribuzione WSL presente non parte perché manca la virtualizzazione.
Non è stato installato software di sistema e non sono stati creati container o
volumi. Non viene aggiunto un comando di avvio/arresto per infrastruttura assente.

Su un PostgreSQL 18.6 già gestito localmente, predisporre con gli strumenti
amministrativi esistenti due database separati: `site_compliance_scanner_dev` e
`site_compliance_scanner_test`, con ruoli di sviluppo dedicati. Ascoltare solo su
loopback; la porta è quella scelta nella URL (es. 5432 o 55432). Non riutilizzare
database o credenziali di produzione. Il progetto non avvia o arresta quel server.

Configurare le variabili di `.env.example` nella shell oppure in
`packages/database/.env` per migrazioni/test, `apps/worker/.env` per il worker.
Questi file sono ignorati da Git. La root non carica automaticamente `.env`.

```text
pnpm db:migrate       # DATABASE_URL: sviluppo o ambiente esplicitamente scelto
pnpm db:migrate:test  # TEST_DATABASE_URL e ALLOW_TEST_DATABASE_RESET=1
pnpm test:database    # suite reale separata, mai inclusa in pnpm test
pnpm check           # format, lint, tipi, test offline e build
pnpm worker:check    # default: memoria, fixture e verifica coda vuota
pnpm check:all       # include anche migrazioni e test sul database dedicato
```

La suite database richiede pathname esatto `/site_compliance_scanner_test` e
`ALLOW_TEST_DATABASE_RESET=1`. Crea uno schema `scan_test_<UUID>` esclusivo, senza
IF NOT EXISTS; il successo di CREATE è la prova di ownership necessaria alla pulizia.
Tutti i pool della suite usano soltanto quello schema nel search_path. Prima di
pulire verifica current_database() e current_schema(); elimina esclusivamente
gli oggetti del proprio schema e infine lo schema stesso. Tabelle e dati preesistenti
in public o in altre esecuzioni restano intatti, anche se l'inizializzazione fallisce.
Il ruolo test deve poter creare schemi; questo privilegio non serve al runtime.
Scadenze simulate tramite UPDATE controllate, senza sleep. La CI attende
l'healthcheck del service postgres:18.6, applica migrazioni e lancia questa suite
separatamente. Le password della CI sono esclusivamente fixture di test.

Per un run-once persistente impostare esplicitamente `SCAN_REPOSITORY=postgresql`
e DATABASE_URL, applicare prima le migrazioni, quindi `pnpm worker:check`.
Il worker acquisisce al massimo un job esistente; non inserisce fixture persistenti,
non applica DDL e chiude il pool. L'executor resta offline e rifiuta target diversi
da `https://example.com/`, senza alcun fallback al trasporto reale.

## Produzione futura

Separare il ruolo migrazioni (DDL, proprietario degli oggetti) dal ruolo runtime
(CONNECT, USAGE schema, SELECT/INSERT/UPDATE su scan_jobs; nessun DELETE, TRUNCATE,
DDL o accesso in scrittura allo storico migrazioni). Usare schema/search_path
controllati, revocare CREATE a ruoli non fidati, TLS verify-full, secret store,
backup/restore provati, retention, quote e monitoraggio con messaggi minimizzati.
Le query runtime parametrizzano tutti i dati. Non concedere al runtime privilegi
per disabilitare i trigger. Il database è infrastruttura attendibile configurata
dal server, non una destinazione fornita dall'utente: nessuna policy SSRF viene
spostata qui o rimossa dal trasporto scanner.

Prima di esporre job serviranno autorizzazione, ambito utente dell'idempotenza,
policy di conservazione e DTO del client. Il prossimo incremento è un'API HTTP
interna per creare e consultare job, mantenendo scansioni e connessioni nel worker.

## Revisione statica del 20 settembre 2026

Due difetti riprodotti/corretti senza PostgreSQL locale:

- Le mutazioni PostgreSQL convertivano prima `updatedAt` con Date: una stringa
  come `2030-01-01`, vietata dal contratto ISO e dalla memoria, diventava un timestamp
  valido e raggiungeva UPDATE. Ora lo schema originale valida prima della conversione.
  Tre test offline del repository con double del driver riproducevano il problema;
  il caso è anche nella suite comportamentale comune ai due adapter.
- Il precedente setup della suite eliminava tabelle pubbliche anche preesistenti.
  Ora crea e pulisce soltanto il proprio schema; test offline coprono database
  errato, CREATE fallito, cambio dello schema attivo e chiusura del pool. La suite
  reale contiene anche una sentinella in uno schema indipendente e il rollback di
  tutto il batch quando la seconda migrazione fallisce.

Le migrazioni 001/002 restano immutate; nessuna nuova migrazione necessaria.
L'audit non ha individuato buchi UNKNOWN nei vincoli richiesti: stato/fase/tentativo
sono NOT NULL; presenza di report/errore e ownership/lease usano predicati IS NULL
non annullabili; i riferimenti JSONB usano IS NOT DISTINCT FROM.
I test SQL includono anche NULL espliciti, valori sconosciuti e tentativi negativi.
Riferimento: [vincoli PostgreSQL](https://www.postgresql.org/docs/current/ddl-constraints.html).

La CTE blocca e restituisce al massimo un ID con ordinamento esplicito; UPDATE
aggiorna quell'ID sotto lo stesso lock e transazione. SKIP LOCKED evita attese sulle
righe ma non sui lock di tabella: resta applicato lock_timeout. Creazione, rinnovo,
finalizzazione e recovery non richiedono cambiamenti SQL. La nuova ownership resta
una precondizione della porta iniettata; il worker usa randomUUID per ogni claim.
Riferimenti: [SELECT](https://www.postgresql.org/docs/current/sql-select.html),
[lock espliciti](https://www.postgresql.org/docs/current/explicit-locking.html).

L'idempotenza è arbitrata da UNIQUE, non dalla SELECT successiva. A READ COMMITTED
quest'ultima vede il vincitore committato; richiesta, catalogo e chiave sono
immutabili per trigger e il repository non espone DELETE. Perciò non serve un lock
aggiuntivo per quel confronto. Cancellazioni amministrative concorrenti non fanno
parte del contratto; se rimuovono il vincitore prima della lettura si restituisce
un errore operativo, senza creare duplicati. Riferimento:
[isolamento PostgreSQL](https://www.postgresql.org/docs/current/transaction-iso.html).

BEGIN, advisory lock transazionale, DDL, registro e COMMIT usano un solo client;
ROLLBACK precede release in caso d'errore e un rollback fallito scarta la connessione.
I test offline controllano anche errori in BEGIN, COMMIT, ROLLBACK e acquisizione.
Un'interruzione durante COMMIT può lasciare esito incerto: si restituisce errore,
non successo; nessun rollback può annullare un COMMIT già confermato dal server.
Riferimenti: [transazioni PostgreSQL](https://www.postgresql.org/docs/current/tutorial-transactions.html),
[transazioni node-postgres](https://node-postgres.com/features/transactions).

La verifica statica e i double non provano locking, vincoli, DDL o durabilità reali.
Questi controlli restano nella suite PostgreSQL/CI, non eseguita localmente durante
la revisione. Non sono stati aggiunti servizi, dipendenze, heartbeat o scansioni.
