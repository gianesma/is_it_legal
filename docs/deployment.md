# Deployment — audit pre-deployment provider-neutral

Questo documento è un audit statico della topologia produttiva derivato dal codice: nessun
provider è stato scelto, nessun deploy è stato eseguito. Distingue sempre ciò che è
**garantito dal codice** da ciò che resta **responsabilità dell'infrastruttura**: il codice
non sostituisce firewall, isolamento egress, backup o TLS.

## 1. Topologia risultante

Tre processi applicativi, due comandi di manutenzione, uno strumento locale opzionale.

### 1.1 Web — Next.js (App Router)

- Serve la homepage, il form, gli stati di scansione e il report terminale; route API
  `POST/GET /api/v1/scans`, `GET /api/v1/scans/[scanId]`, `GET /api/health/live`,
  `GET /api/health/ready`.
- Configurazione solo server tramite i parser condivisi (`parseWebEnv`, `parsePostgresEnv`):
  nessuna variabile arriva al client (`apps/web/src/env.ts` espone solo NODE_ENV e
  SCAN_API_ENABLED).
- Con `SCAN_API_ENABLED=true`: creazione con quote atomiche in PostgreSQL (client anonimo,
  origine canonica, limite globale `queued|running`), idempotenza per `Idempotency-Key`,
  polling di stato; senza database risponde 503 sanitizzato.
- Con la scan API disabilitata (default) le route API rispondono 404 e la readiness è pronta
  senza pool né connessioni.
- Stateless oltre PostgreSQL: nessuna sessione server, nessun file locale, nessun job nel
  processo. **Scala orizzontalmente** (più istanze dietro un bilanciatore; il cookie di quota
  client è anonimo e le quote vivono nel database).

### 1.2 Worker — processo Node persistente

- Entry `node dist/index.js` (build TypeScript ESM). Senza opt-in esegue solo il fixture
  offline (nessuna rete, nessuna porta, nessun database) ed esce.
- Daemon persistente solo con `WORKER_RUN_DAEMON=true` **e** `SCAN_REPOSITORY=postgresql`;
  la rete reale richiede anche `SCAN_NETWORK_ENABLED=true`. Ogni opt-in è esplicito e la
  configurazione incompleta è rifiutata prima di pool, DNS, socket e readiness.
- Loop: un claim alla volta per processo (concorrenza intra-scan 1), heartbeat che rinnova
  atomici job e origin lease, backoff limitato, shutdown controllato su SIGINT/SIGTERM.
- Coordinamento distribuito per origine: lease per origine + cooldown globale + heartbeat
  (migrazione 009). Più worker possono coesistere: un'origine occupata non blocca le altre
  (batch limitato di claim, nessuno starvation). **Scala orizzontalmente** con
  `WORKER_CONCURRENCY` (1-4) per processo e più processi; il limite globale dei job attivi
  (`SCAN_RATE_LIMIT_GLOBAL_ACTIVE`) e il pacing intra-scan restano i vincoli operativi.
- Health server opzionale (`WORKER_HEALTH_ENABLED`), solo loopback, off di default; stato
  `starting|ready|stopping|unavailable`; liveness ≠ readiness.
- Requisito di rete in uscita: il worker è l'**unico** processo che apre connessioni verso
  Internet (solo GET/HEAD verso URL pubblici HTTP(S), senza credenziali), con trasporto
  protetto (DNS A/AAAA esplicito, socket IP-vincolato, verifica del peer, nessun fetch,
  budget per sessione) e richiede **isolamento egress a livello di infrastruttura**.

### 1.3 PostgreSQL

- Unico datastore: job, report, contatori quota, `schema_migrations`, `scan_origin_leases`.
- Pool condiviso (`createPostgresPool`): max 4 connessioni per processo, timeout brevi
  (connessione 5 s, statement 10 s, query 15 s, lock 5 s), `application_name`
  `site-compliance-scanner`, `search_path=public`.
- Migrazioni **forward-only** (`pnpm db:migrate`): batch in una sola transazione con
  advisory lock di bootstrap; verifica ordine e checksum di `schema_migrations` e rifiuta
  ogni divergenza. Non esistono downgrade: una migrazione fallita è già in rollback.
- Readiness del web verifica in sola lettura: connessione, `schema_migrations` completo e
  ordinato con i checksum attesi (snapshot drift-guardato in `shared/migration-expectations.ts`);
  mai applica nulla.

### 1.4 Comandi di manutenzione

- **Migrazioni** (`pnpm db:migrate`, `pnpm db:migrate:test`): un solo esecutore alla volta
  (serializzato dall'advisory lock); legge `packages/database/.env`.
- **Retention** (`pnpm --filter @site-compliance/database retention`): cancellazione
  definitiva delle scansioni non acquistate dopo 7 g, dei report sbloccati dopo 365 g dalla
  concessione, `failed` dopo 7 g, mai `queued|running`, contatori quota a fine finestra+margine,
  origin lease solo rilasciate e oltre il cooldown. Disabilitata per default, dry-run
  disponibile. **Deve essere schedulata esternamente** (cron/provider): nessun processo
  periodico parte da import, build o test.
- **Preflight** (`pnpm production:preflight`, `--examples`): vedi §5.

### 1.5 Strumenti locali (mai in produzione)

- `one-shot` (`pnpm --filter @site-compliance/worker one-shot`): singola scansione controllata
  con allowlist separata, rifiutata con `NODE_ENV=production`.
- Smoke test end-to-end: opt-in con `TEST_DATABASE_URL` che punta **esclusivamente** al
  database dedicato `site_compliance_scanner_test` + `ALLOW_TEST_DATABASE_RESET=1`.

## 2. Ordine corretto di migrazione e avvio

1. Provisioning PostgreSQL e applicazione della configurazione di rete (firewall/egress).
2. `pnpm production:preflight` contro l'ambiente reale: deve chiudere senza `fail`.
3. `pnpm db:migrate` (prima di ogni avvio, anche agli aggiornamenti).
4. Avvio web → verifica `/api/health/ready`.
5. Avvio worker (opt-in daemon+rete) → readiness worker.
6. Schedulatore retention (dopo le prime scansioni).
7. Smoke test produttivo controllato (§7 del runbook).

## 3. Porte e probe

| Componente | Porta                           | Probe                                                                                                                                                                                                                             |
| ---------- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web        | 3000 (o porta del provider)     | `GET /api/health/live` → 200 `{"status":"ok"}` sempre; `GET /api/health/ready` → 200 o 503 `{"status":"unavailable"}`. Risposte minimali, `Cache-Control: no-store`, nessun cookie, nessun dettaglio                              |
| Worker     | nessuna porta aperta di default | health server opzionale, **solo loopback** (`127.0.0.1`, `::1`, `localhost`; `WORKER_HEALTH_PORT=0` = effimera, altrimenti porta esplicita da validare): `/api/health/live` e `/api/health/ready` con lo stesso contratto del web |
| PostgreSQL | 5432 (o porta del provider)     | mai esposto pubblicamente; raggiungibile solo da web e worker su rete privata/TLS                                                                                                                                                 |

Readiness web con scan API disabilitata: pronta senza pool. Readiness web con API abilitata:
configurazione valida + pool condiviso + `schema_migrations` atteso (timeout breve 2 s, mai
scritture). Readiness worker: `ready` solo a daemon avviato, cala subito allo shutdown.

## 4. Deploy, restart, crash e rollback

- **Deploy web**: nessuno stato locale → riavvio pulito; le quote e i job restano in
  PostgreSQL.
- **Deploy worker**: SIGTERM → readiness `stopping` → stop dei claim → abort della scansione
  attiva → chiusura del pool; il job resta `running` e viene recuperato alla scadenza delle
  lease (nessuna finalizzazione parziale, nessun dato persistito a metà).
- **Crash worker**: stessa semantica del riavvio; la lease di origine è recuperabile solo a
  scadenza (il token stale non rinnova, non rilascia, non finalizza). Il job rientra in coda
  al ritorno del worker.
- **Rollback applicativo**: redeploy della build precedente. Le migrazioni non si
  "srotolano" mai: un rollback che richiede la rimozione di dati è un intervento di
  manutenzione esplicito e separato, mai automatico.
- **Migrazione fallita**: il batch è in una transazione unica → nessuno stato intermedio.
  Correggere con una **nuova** migrazione forward-only, mai modificando una già applicata.

## 5. Cosa non deve mai essere esposto pubblicamente

- `DATABASE_URL`/`TEST_DATABASE_URL` e ogni credenziale: solo server, mai nel client, mai nei
  log o nei payload (il report scaricato è già redatto).
- Il database e le porte interne del worker (health server loopback compreso).
- Le route API con `SCAN_API_ENABLED=false` (rispondono 404 per design).
- File `.env`, `packages/rules/publications`, snapshot e lock: dati di build, non asset.
- Dettagli interni: i probe di health, gli errori API e i log sono sanitizzati per contratto
  (codici stabili, mai cause native, URL, IP, cookie, hash di scope o evidenze).

## 6. Garantito dal codice vs responsabilità dell'infrastruttura

**Garantito dal codice** (verificato dai test e dal preflight):

- Protezioni SSRF nel trasporto: solo URL pubblici HTTP(S) senza credenziali, blocco di
  localhost/loopback/reti private/link-local/metadata, validazione A/AAAA e redirect, IP
  vincolato alla connessione e verifica del peer.
- Budget per sessione (`DEFAULT_SCAN_LIMITS`): pagine, richieste, redirect, byte decompressi,
  tempo; concorrenza intra-scan 1; pacing per origine.
- robots.txt RFC 9309 con gate produttivo fail-closed (streaming 512000 byte).
- User-Agent applicativo validato: contatto HTTPS obbligatorio in produzione, token
  browser-like rifiutati.
- Quote distribuite atomiche in PostgreSQL; origin lease + cooldown + heartbeat coerenti
  (rifiutati in produzione se incoerenti); replay idempotente.
- Retention con dry-run; readiness/liveness minimali; log a schema chiuso sanitizzato.
- Preflight provider-neutral (`pnpm production:preflight`).

**Responsabilità dell'infrastruttura** (il codice non la sostituisce):

- Isolamento egress/firewall del worker (il codice richiede di esistere, non lo fornisce).
- TLS verso il database (`DATABASE_SSL=verify-full` con certificato fidato) e gestione
  certificati.
- Backup e point-in-time recovery di PostgreSQL (la retention è cancellazione definitiva).
- Schedulatore della retention (cron/provider).
- Gestione e rotazione dei segreti.
- HTTPS, dominio, DNS, protezione edge (DDoS/WAF opzionale).
- Osservabilità: raccolta log JSON, probe, alerting su soglie (il codice emette, non allerta).
- Limiti CPU/memoria e concorrenza tra istanze; disponibilità geografica.

## 7. Matrice delle variabili d'ambiente

Derivata dagli schemi Zod condivisi (`packages/shared/src/env.ts`), unica fonte. Legenda:
**O** = obbligatoria, **F** = facoltativa (con default), **E** = esplicita (off senza opt-in).
"Processi": W = web, K = worker, M = migrazioni, R = retention, S = test/smoke, O1 = one-shot,
D = sviluppo locale, P = produzione.

| Variabile                                                                                      | Processi         | Default                       | Segreta | Vincoli e relazioni                                                                                                        | Rischio di errata configurazione                                                                                |
| ---------------------------------------------------------------------------------------------- | ---------------- | ----------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                                                     | W K M R O1 (D P) | development                   | no      | enum development/test/production; fornito dalla piattaforma                                                                | In P non impostato: i gate produttivi (rate limit, robots, UA, pacing, repo) restano inattivi                   |
| `DATABASE_URL`                                                                                 | W K M R O1       | —                             | **sì**  | URL postgres(ql) con host e pathname, senza hash/query; richiesta da API, daemon, migrazioni, retention                    | Assente: 503 web / rifiuto worker / preflight fail; esposta: accesso ai dati                                    |
| `DATABASE_SSL`                                                                                 | W K M R S O1     | disable                       | no      | `disable` \| `verify-full`                                                                                                 | `disable` su rete non fidata: traffico e credenziali in chiaro                                                  |
| `SCAN_LEASE_MS`                                                                                | W K M O1         | 120000                        | no      | 1000–3600000 ms; in P con rete: heartbeat < lease                                                                          | Troppo corta: job che rimbalzano; heartbeat ≥ lease: rifiutato in P                                             |
| `SCAN_REPOSITORY`                                                                              | K                | memory                        | no      | `memory` \| `postgresql`; in P con rete: postgresql obbligatorio                                                           | `memory` in P: niente durabilità né coordinamento (rifiutato)                                                   |
| `WORKER_RUN_DAEMON`                                                                            | K                | false                         | no      | E; senza di essa (e repo memory) il processo esegue solo il fixture                                                        | Disattiva accidentalmente il worker persistente                                                                 |
| `SCAN_NETWORK_ENABLED`                                                                         | K O1             | false                         | no      | E; richiede isolamento egress; in P attiva i gate etiquette                                                                | Abilitarla senza firewall: superficie SSRF reale                                                                |
| `WORKER_FIXTURE_EXECUTOR`                                                                      | K                | false                         | no      | solo locale/test; rifiutato in P                                                                                           | In P: rifiutato all'avvio                                                                                       |
| `WORKER_CONCURRENCY`                                                                           | K                | 2                             | no      | 1–4                                                                                                                        | Troppo alta rispetto a SCAN_REQUESTS_PER_MINUTE: contesa                                                        |
| `SCAN_REQUESTS_PER_MINUTE`                                                                     | K                | 10                            | no      | 1–60                                                                                                                       | Troppo alta: pressione verso i siti target                                                                      |
| `WORKER_HEALTH_ENABLED`                                                                        | K                | false                         | no      | E; server solo loopback                                                                                                    | Esporre la porta su rete pubblica (da non fare mai)                                                             |
| `WORKER_HEALTH_HOST`                                                                           | K                | 127.0.0.1                     | no      | solo 127.0.0.1/::1/localhost                                                                                               | Host non loopback: rifiutato                                                                                    |
| `WORKER_HEALTH_PORT`                                                                           | K                | 0                             | no      | 0–65535; 0 = effimera                                                                                                      | Porta occupata: health non parte (codice sanitizzato)                                                           |
| `SCAN_USER_AGENT`                                                                              | K                | site-compliance-scanner/0.1.0 | no      | regex; in P con rete: contatto `(+https://…)` obbligatorio; browser-like rifiutati                                         | Senza contatto in P: rifiutato; impersonare un browser: cattiva condotta                                        |
| `SCAN_ROBOTS_ENABLED`                                                                          | K                | false                         | no      | in P con rete: obbligatorio                                                                                                | Disattivato in P: rifiutato (fail closed)                                                                       |
| `SCAN_ROBOTS_BYPASS`                                                                           | K                | false                         | no      | solo locale/test; rifiutato in P                                                                                           | In P: rifiutato                                                                                                 |
| `SCAN_PACING_MIN_INTERVAL_MS`                                                                  | K                | 1000                          | no      | 0–60000; in P con rete: > 0                                                                                                | 0 in P: rifiutato; troppo alto: scansioni lente                                                                 |
| `SCAN_ORIGIN_LEASE_MS`                                                                         | K                | 120000                        | no      | 1000–3600000; heartbeat < lease in P                                                                                       | Troppo lunga: origine bloccata a lungo dopo un crash; troppo corta: scadenza a metà scansione                   |
| `SCAN_ORIGIN_COOLDOWN_MS`                                                                      | K                | 60000                         | no      | 0–86400000; 0 disabilita (preflight: warn in P)                                                                            | 0 in P: stessa origine riscansionabile subito                                                                   |
| `SCAN_HEARTBEAT_MS`                                                                            | K                | 15000                         | no      | 1000–600000; in P: strettamente < entrambe le lease                                                                        | ≥ lease in P: rifiutato; troppo basso: traffico DB inutile                                                      |
| `SCAN_API_ENABLED`                                                                             | W                | false                         | no      | E; in P richiede `SCAN_RATE_LIMIT_ENABLED=true` e DATABASE_URL valida                                                      | Abilitata senza quote in P: avvio rifiutato; senza DB: 503                                                      |
| `SCAN_RATE_LIMIT_ENABLED`                                                                      | W                | false                         | no      | in P con API: obbligatorio                                                                                                 | Disattivata con API in P: rifiutato                                                                             |
| `SCAN_RATE_LIMIT_BYPASS`                                                                       | W                | false                         | no      | solo locale/test; rifiutato in P                                                                                           | In P: rifiutato                                                                                                 |
| `SCAN_RATE_LIMIT_WINDOW_SECONDS`                                                               | W                | 3600                          | no      | 60–86400; deve allinearsi a `SCAN_RETENTION_QUOTA_WINDOW_SECONDS`                                                          | Finestra diversa dalla retention: contatori cancellabili a finestra aperta (preflight fail)                     |
| `SCAN_RATE_LIMIT_CLIENT_PER_WINDOW`                                                            | W                | 5                             | no      | 1–1000                                                                                                                     | Troppo alta: abuso anonimo                                                                                      |
| `SCAN_RATE_LIMIT_ORIGIN_PER_WINDOW`                                                            | W                | 20                            | no      | 1–10000                                                                                                                    | Troppo alta: pressione sulla stessa origine                                                                     |
| `SCAN_RATE_LIMIT_GLOBAL_ACTIVE`                                                                | W                | 100                           | no      | 1–10000                                                                                                                    | Troppo alta: coda oltre le capacità dei worker                                                                  |
| `SCAN_RATE_LIMIT_RETRY_AFTER_SECONDS`                                                          | W                | 60                            | no      | 1–3600                                                                                                                     | Valore irrealistico: 429 con Retry-After fuorviante                                                             |
| `SCAN_RETENTION_ENABLED`                                                                       | R                | false                         | no      | E; richiesta anche per il dry-run                                                                                          | Ritenzione mai eseguita (i dati restano, costi e privacy)                                                       |
| `SCAN_RETENTION_DRY_RUN`                                                                       | R                | false                         | no      | solo conteggi, nessuna mutazione                                                                                           | Omesso: cancellazione reale al primo run                                                                        |
| `SCAN_RETENTION_UNPAID_REPORT_DAYS`                                                            | R                | 7                             | no      | 1–3650; sostituisce `SCAN_RETENTION_COMPLETED_DAYS`, non più letto                                                         | Troppo basso: report non acquistati cancellati presto (cancellazione definitiva)                                |
| `SCAN_RETENTION_FAILED_DAYS`                                                                   | R                | 7                             | no      | 1–3650                                                                                                                     | idem                                                                                                            |
| `SCAN_RETENTION_QUOTA_WINDOW_SECONDS`                                                          | R                | 3600                          | no      | 60–86400; deve corrispondere alla finestra rate limit                                                                      | Disallineata: preflight fail/warn (vedi sopra)                                                                  |
| `SCAN_RETENTION_QUOTA_MARGIN_SECONDS`                                                          | R                | 3600                          | no      | 0–86400                                                                                                                    | Margine 0: contatori cancellati al limite della finestra                                                        |
| `SCAN_RETENTION_BATCH_SIZE`                                                                    | R                | 100                           | no      | 1–1000                                                                                                                     | Batch enormi: transazioni lunghe                                                                                |
| `SCAN_RETENTION_MAX_BATCHES`                                                                   | R                | 10                            | no      | 1–100                                                                                                                      | Sweep incompleti se troppo bassi                                                                                |
| `SCAN_RETENTION_ORIGIN_LEASE_DAYS`                                                             | R                | 30                            | no      | 1–3650; mai lease attive                                                                                                   | Troppo basso: righe lease cancellate vicino al cooldown                                                         |
| `SCAN_CHECKOUT_PROVIDER`                                                                       | W                | none                          | no      | enum `none`\|`paddle`; con `paddle` chiave API, price ID e segreto webhook sono obbligatori, il token client è facoltativo | `paddle` incompleto: avvio rifiutato; senza token client: capability `server_only`, nessun checkout nel browser |
| `PADDLE_ENVIRONMENT`                                                                           | W                | sandbox                       | no      | enum `sandbox`\|`live`; determina in modo rigido l'host, che non è configurabile, e il prefisso del token client           | Ambiente incoerente con la chiave o col token: configurazione rifiutata prima di qualunque rete                 |
| `PADDLE_API_KEY`                                                                               | W                | —                             | **sì**  | prefisso `pdl_sdbx_apikey_` (sandbox) o `pdl_live_apikey_` (live), coerente con l'ambiente                                 | Chiave dell'altro ambiente: rifiutata; esposta: transazioni a nome dell'account                                 |
| `PADDLE_PRICE_ID_FULL_REPORT`                                                                  | W                | —                             | no      | `pri_` + 26 caratteri minuscoli; prodotto una tantum EUR 8,90, quantità 1, senza ricorrenza                                | Price ID di un altro prodotto: nessuna concessione, la notifica non corrisponde                                 |
| `PADDLE_WEBHOOK_SECRET`                                                                        | W                | —                             | **sì**  | ASCII stampabile; verifica la firma di ogni notifica                                                                       | Assente o ruotato male: nessuna notifica può concedere un accesso                                               |
| `PADDLE_CLIENT_TOKEN`                                                                          | W                | —                             | no      | `test_` (sandbox) o `live_` (live) + corpo alfanumerico 8–64, coerente con l'ambiente                                      | Prefisso dell'altro ambiente: rifiutato; assente: il checkout nel browser resta indisponibile                   |
| `SCAN_ONE_SHOT` / `_DRY_RUN` / `_URL` / `_ALLOWLIST` / `_OPERATOR_COUNTRY` / `_TARGET_MARKETS` | O1               | —                             | no      | solo locale; rifiutato in P; URL senza credenziali/query; allowlist esatta in file separato                                | In P: rifiutato; URL fuori allowlist: rifiutato                                                                 |
| `TEST_DATABASE_URL`                                                                            | S                | —                             | **sì**  | database **esattamente** `site_compliance_scanner_test`                                                                    | Puntare a un database reale: distruzione dati (il parser lo rifiuta)                                            |
| `ALLOW_TEST_DATABASE_RESET`                                                                    | S                | —                             | no      | letterale `1` richiesto                                                                                                    | Assente: la suite distruttiva rifiuta di partire                                                                |

### 7.1 Paddle: ambienti, chiavi e notification destination

Sandbox e live sono due ambienti Paddle distinti, con chiavi distinte e host
distinti. L'host **non è configurabile**: `sandbox` usa esclusivamente
`https://sandbox-api.paddle.com` e `live` esclusivamente `https://api.paddle.com`,
scelti dal valore di `PADDLE_ENVIRONMENT`. Nessuna variabile può puntare il client
altrove, quindi né un errore di configurazione né una variabile compromessa
possono dirottare una credenziale di pagamento su un altro host. Le chiavi Paddle
sono già legate all'ambiente dal loro prefisso, e una chiave che non corrisponde
all'ambiente dichiarato è una configurazione invalida — rifiutata prima di aprire
un pool, una porta o una connessione — non una chiave da provare comunque. Ogni
richiesta porta `Paddle-Version: 1`, così la semantica non cambia sotto i piedi di
un deployment quando Paddle pubblica una versione successiva.

Collocazione dei valori: `PADDLE_API_KEY` e `PADDLE_WEBHOOK_SECRET` sono segreti
del processo server e vivono solo nell'ambiente del web (o in un secret manager
equivalente). Non entrano mai nel repository, non compaiono in un `.env.example`
con un valore reale, non sono letti da un componente client e non raggiungono il
browser: la capability che la pagina riceve contiene soltanto `schemaVersion`,
`provider` e `status`. `PADDLE_PRICE_ID_FULL_REPORT` non è un segreto ma è
specifico dell'account e dell'ambiente: un price ID di sandbox non esiste in live
e viceversa. `SCAN_CHECKOUT_PROVIDER` resta `none` finché i valori non
sono disponibili, e con `none` nessuna delle variabili Paddle è letta.

`PADDLE_CLIENT_TOKEN` è l'unica variabile Paddle **pubblicabile**: non ha
privilegi sull'account, serve solo ad aprire nel browser una transazione che il
server ha già creato, e per questo è anche l'unico valore Paddle che il browser
riceve. Non è `NEXT_PUBLIC_`, quindi non finisce in un bundle compilato: viene
letto dal processo server al momento della richiesta e restituito soltanto nella
risposta di `POST /api/v1/scans/{scanId}/checkout`, a un chiamante autenticato e
proprietario della scansione. Non compare in un log, non è restituito a un
chiamante anonimo, non è confuso con la chiave API (`test_`/`live_` contro
`pdl_sdbx_apikey_`/`pdl_live_apikey_`, prefissi distinti e ciascuno validato
contro `PADDLE_ENVIRONMENT`) e non è richiesto da un deployment con provider
`none`, dove nessuna variabile Paddle è letta. Il price ID non viene inviato al
browser in alcuna forma: il browser conosce solo il transaction ID, e un
transaction ID non sblocca nulla.

La capability server-side distingue quattro situazioni — `disabled` (fornitore
`none`, o configurazione Paddle incompleta, o un valore illeggibile: fail closed),
`server_only` (backend configurato, quindi transazione
creabile ma checkout non apribile), `browser_only` (frontend configurato senza
backend, che non basta) e `available`. `isPaddleServerConfigured` e
`isPaddleBrowserConfigured` in `shared/checkout.ts` sono le due metà della
decisione, e il preflight verifica che `PADDLE_CLIENT_TOKEN` sia documentato in un
`.env.example` come tutti gli altri nomi dello schema. `NODE_ENV` non è un
ingresso di questa decisione: una produzione senza fornitore ha lo stesso esito
di uno sviluppo senza fornitore, e viceversa.

La notification destination va creata in Paddle (Developer Tools → Notifications,
oppure `PUT /notification-settings` con `Paddle-Version: 1`) puntando a
`https://<host-pubblico>/api/v1/webhooks/paddle`. Il segreto che Paddle mostra
alla creazione è `PADDLE_WEBHOOK_SECRET`. La destinazione deve inviare almeno i
`transaction.*` configurati; l'unico tipo che questo build tratta è
`transaction.completed`, e gli altri eventi noti vengono registrati come
deliberatamente ignorati. Ruotando il segreto, Paddle firma per un breve periodo
con entrambi: il verificatore accetta **tutti** gli `h1` dell'header, quindi la
rotazione non ha finestre di rifiuto, ma il vecchio valore va rimosso dal
provider appena la nuova configurazione è attiva (procedura in
[runbook.md](runbook.md), sezione 11).

Servono ancora, e non sono nel repository: un account Paddle Sandbox, un prodotto
una tantum con un prezzo EUR 8,90, il suo price ID, una chiave API con privilegi
minimi sulle transazioni, il token client dell'ambiente e la notification
destination con il suo segreto. La libreria Paddle.js **non** è una variabile
d'ambiente: è una dipendenza del web, fissata a una versione esatta in
`apps/web/package.json`, e il suo caricamento avviene a runtime dal CDN del
fornitore — solo dopo un click sul pagamento, e con gli host ammessi dalla CSP
della pagina di scansione. La checklist operativa, compresa la prima prova in
Sandbox, è nel [runbook.md](runbook.md).

## 8. Preflight

`pnpm production:preflight` (o `pnpm production:preflight:examples`) compone **solo** i
parser condivisi e i dati pacchettizzati: nessuna rete, nessun database, nessuna mutazione,
nessun valore stampato (solo nomi di variabili, conteggi e nomi di file). Esiti per area con
exit code non-zero in presenza di `fail`. Aree: web, auth, worker, database, retention, smoke,
one-shot, migrations (snapshot readiness drift-guardato), publications (digest dei lock
pubblicati, formato lock 1.0.0 con snapshot incluso). L'area `auth` applica lo stesso schema
che il web applica quando si compone: con l'autenticazione attiva in produzione un fornitore
reale è obbligatorio, e fuori produzione una configurazione che non invia nulla è un `warn`
esplicito invece di un silenzio. La modalità `:examples` verifica la
completezza dei nomi documentati negli `.env.example` contro gli schemi reali, senza alcun
segreto.

## 9. Checklist dei blocker

**Pronto nel codice** (dimostrato da test e preflight, non richiede provider):

- [x] SSRF: trasporto protetto, DNS esplicito, IP vincolato, peer check, blocchi rete.
- [x] robots.txt RFC 9309 fail-closed; pacing; User-Agent con contatto HTTPS; gate produttivi.
- [x] Quote distribuite; origin lease + cooldown + heartbeat; replay idempotente.
- [x] Migrazioni forward-only; readiness con checksum; health minimali.
- [x] Retention con dry-run; log sanitizzati; kill-switch via gate env.
- [x] Preflight provider-neutral; smoke opt-in su database dedicato.

**Da configurare sul provider** (nessun provider scelto finora):

- [ ] PostgreSQL gestito: TLS (`verify-full`), backup automatici, point-in-time recovery.
- [ ] Isolamento egress/firewall per il solo worker; nessun accesso pubblico al database.
- [ ] HTTPS e dominio; DNS; certificati.
- [ ] Gestione segreti (DATABASE_URL non in file non tracciati dell'ambiente produttivo).
- [ ] Schedulatore esterno della retention (cron/provider) con alert sul risultato.
- [ ] Osservabilità: raccolta log JSON, probe live/ready, alerting su soglie.
- [ ] Limiti CPU/memoria per web e worker; decisione su concorrenza (istanti e `WORKER_CONCURRENCY`).
- [ ] Disponibilità geografica e ridondanza di zona.
- [ ] Privacy operativa: conservazione dati (7 giorni per le scansioni non acquistate, 365 per i report sbloccati, 7 failed + finestra quota + lease), log minimizzati, DPA.
- [ ] Fornitore email transazionale (Resend): dominio verificato con record SPF e DKIM pubblicati, mittente scelto su quel dominio, chiave API con privilegi minimi, contratto di trattamento e ritenzione dei log del fornitore. Riceve indirizzo del destinatario, oggetto, testo e HTML, e i metadati tecnici della consegna; nessun dato della scansione. La procedura in ordine è in [authentication.md](authentication.md), "Invio transazionale".

**Da verificare dopo il deploy**:

- [ ] `pnpm production:preflight` sull'ambiente reale senza `fail`.
- [ ] Migrazioni applicate; `/api/health/ready` 200 su web e (se abilitato) worker.
- [ ] Smoke test produttivo controllato (§7 del runbook), poi disattivazione dello smoke.
- [ ] Verifica 429 con `Retry-After` e quota globale; dry-run retention; drill di restore backup.
- [ ] Log reali privi di URL/IP/credenziali (controllo a campione).

**Decisioni ancora richieste al proprietario** (prima di qualsiasi deploy):

- [ ] Provider, regioni, dominio, budget.
- [ ] Valori operativi: quote (client/origine/globale), concorrenza worker, giorni di retention.
- [ ] URL di contatto nell'User-Agent (deve essere raggiungibile via HTTPS).
- [ ] Politica di rotazione segreti e soglie di alerting.
- [ ] Chi autorizza lo smoke produttivo e con quale destinazione (allowlist).
- [ ] Conferma che nessun componente venga dichiarato "production ready" prima delle
      verifiche post-deploy: questo documento non lo fa.
