# Contratto HTTP scansioni v1

Gli endpoint `POST /api/v1/scans`, `GET /api/v1/scans/{scanId}`,
`GET /api/v1/scans/{scanId}/report` e `GET /api/v1/scans/{scanId}/report.pdf`
sono implementati in `apps/web` ma
**disabilitati per default**: senza `SCAN_API_ENABLED=true`
rispondono un `404` generico, indistinguibile da una route assente. Abilitati,
richiedono un PostgreSQL configurato (`DATABASE_URL`): se assente o non disponibile
rispondono `503 / service_unavailable`, senza fallback al repository in memoria.
Nessuna scansione reale è avviata dalle route: il worker resta l'unico esecutore.

`POST /api/v1/scans/{scanId}/checkout` e `POST /api/v1/webhooks/paddle` seguono
lo stesso principio con un interruttore proprio: sono attivi solo con
`SCAN_CHECKOUT_PROVIDER=paddle` e una configurazione completa, e senza di essa
rispondono `503 checkout_not_configured` e `404` rispettivamente. Ignorano
`SCAN_API_ENABLED`: fermare le scansioni non ferma i pagamenti, e viceversa.

Schemi e tipi: `@site-compliance/shared/scan-api-v1`, utilizzabile dal browser.
Mapper e presenter: `@site-compliance/scanner-core/application/http-v1`, Node-only.
Non sono riesportati dai barrel storici e non cambiano il lifecycle del worker.
`apiVersion: "v1"` è indipendente da `report.schemaVersion` e `catalogVersion`.

Tutte le risposte impostano `Cache-Control: no-store`. Il body è accettato solo
come JSON (`application/json`), con limite rigido di 16 KiB applicato durante la
lettura, con o senza `Content-Length`: oltre il limite la risposta è
`413 / payload_too_large`. Non vengono loggati body, URL o header della richiesta.

## Creazione futura: POST /api/v1/scans

Body JSON (chiavi non previste, compresa `idempotencyKey`, rifiutate):

```json
{
  "url": "https://example.com/",
  "operatorCountry": "IT",
  "targetMarkets": [{ "kind": "country", "countryCode": "FR" }],
  "catalogVersion": "1.3.0"
}
```

`operatorCountry` è la sede legale dichiarata, nel formato paese già supportato.
I mercati riusano le forme `country`, `region` e `worldwide` del dominio.
`[{ "kind": "worldwide" }]` non può essere combinato con mercati espliciti e non
significa copertura mondiale. È supportato anche `siteContext` opzionale, con lo
stesso contratto della submission. Il catalogo può essere `1.0.0`, `1.1.0`,
`1.2.0`, `1.3.0` o `1.4.0`; se omesso, il default applicativo risolto prima della
creazione del job è `1.4.0`, e la versione risolta resta stabile nel job anche
dopo futuri aggiornamenti del catalogo.

Header opzionale `Idempotency-Key`: da 1 a 128 caratteri ASCII fra lettere,
cifre e `_.:-`. Nessun whitespace, controllo o normalizzazione: mai trim,
conversione maiuscole/minuscole o concatenazione di valori multipli. L'adapter
futuro dovrà estrarre un solo valore, riconoscendo il nome dell'header senza
distinguere maiuscole/minuscole, e passare al mapper soltanto
`{ "Idempotency-Key": valore }` (oppure `{}`). Duplicati vanno rifiutati.

Stessa chiave e richiesta canonica, catalogo incluso, riusano il job esistente;
richieste diverse producono `409`. Senza chiave ogni invio crea un nuovo job.
Il mapper restituisce il comando piatto accettato da `application.submit`;
canonicalizzazione URL, deduplicazione geografica e default restano quelli del
parser condiviso. L'ambito della chiave è il client anonimo identificato dal
cookie (vedi sotto), non l'istanza repository: la stessa chiave in scope
diversi crea job distinti.

`202`, sia per creazione sia per riuso (anche terminale):

```json
{ "apiVersion": "v1", "scanId": "scan-1", "disposition": "accepted" }
```

È un'accettazione, non una dichiarazione di completamento. Leggere la risorsa per
conoscere stato e risultato effettivi. Risposte previste: `202`, `400`, `409`,
`413`, `500`, `503`; il contratto di creazione rifiuta `404` e `200`.

## Lettura dello stato: GET /api/v1/scans/{scanId}

ID opaco: 1–120 caratteri fra lettere ASCII, cifre, trattino e underscore,
senza normalizzazione. `200` restituisce la risorsa; `400` identifica un ID
malformato, `404` una scansione non disponibile. Altri esiti: `500`, `503`.
Non sono previsti `409` nella lettura, e questo contratto non ha alcun membro
`402`: la lettura dello stato porta sempre una preview, quindi non richiede
alcun entitlement.

La risorsa contiene `apiVersion`, `id`, `url` canonico, `operatorCountry`,
`targetMarkets`, `catalogVersion`, `status`, `phase`, `attempt`, `createdAt` e
`updatedAt`. I timestamp sono ISO 8601 UTC. Il tentativo è 0 in coda e almeno 1
dall'acquisizione; la fase non rappresenta una percentuale.

| Stato     | Fase                              | Payload terminale |
| --------- | --------------------------------- | ----------------- |
| queued    | waiting                           | nessuno           |
| running   | una delle fasi attive del dominio | nessuno           |
| completed | completed                         | preview           |
| partial   | completed                         | preview           |
| failed    | fase attiva del fallimento        | error             |

Per una scansione terminale il payload è la proiezione gratuita
`reportPreviewSchema` (campo `preview`), mai il report: `scanStatusV1Schema` non
ha un campo `report`, quindi nessun presenter può serializzarne uno da questa
route per errore. La preview contiene soltanto `schemaVersion`, `destination`
(host name redatto, mai URL, percorso o query), `status`, `finishedAt`,
`catalogVersion`, `coverage`, `message`, `maxTechnicalRisk`, `requiresHumanReview`,
`counts`, `totalChecks`, `limitations`, `disclaimer` e `commercial` (`"locked"`
oppure `"unlocked"`, dalla stessa decisione usata dalle superfici complete). Il
messaggio è una delle cinque costanti canoniche e le limitazioni sono l'elenco
canonico; identificatori e titoli di regola, motivazioni, evidenze, suggerimenti,
fonti, URL osservati e testo del report non hanno alcun percorso verso questo
oggetto. Un report completo richiede la route dedicata descritta sotto.

Le fasi attive sono `validating_target`, `collecting_evidence`, `evaluating` e
`finalizing`. `partial` conserva un report con raccolta dichiarata incompleta;
`completed` non dichiara conformità giuridica o copertura dell'intero sito.
Esiti inconcludenti, manuali o errori dei singoli controlli rimangono nel report:
non trasformano da soli `completed` in `partial`. Il presenter non ricalcola lo
stato. `failed` espone solo l'errore fisso del lifecycle (`code`, `message`,
`retryable`, `phase`), senza report.

## Report completo: GET /api/v1/scans/{scanId}/report

È l'unica superficie che serializza un report completo, e la sua risposta è una
sola delle quattro previste: `200` con la risorsa completa, `401` quando serve una
sessione account, `402` quando l'entitlement manca, è scaduto o è revocato, il
medesimo `404 / scan_not_found` di una scansione inesistente quando il chiamante
non è il proprietario (nessuna enumerazione: "non esiste" e "non è tuo" sono
indistinguibili). Una scansione non terminale è comunque `404`, anche con
entitlement attivo. La decisione è unica per tutte le superfici complete ed è
descritta in `docs/product-scope.md`.

La risorsa `scanResourceV1Schema` è la stessa del ciclo di vita, con `report`
presente solo per `completed` e `partial`; gli altri stati portano `error`
(`failed`) o nessun payload terminale. Il `402` è deliberatamente minimale e
stabile: non è un problema RFC 7807 e contiene esclusivamente il codice
`report_locked`, il codice prodotto del catalogo (`full_report_single_v1`) e il
prezzo canonico con valuta, unità minori e forma di presentazione:

```json
{
  "apiVersion": "v1",
  "code": "report_locked",
  "status": 402,
  "productCode": "full_report_single_v1",
  "price": { "currency": "EUR", "minorUnits": 890, "display": "€8,90" }
}
```

Nessun dettaglio del fornitore di pagamento, nessun URL di checkout e nessun
motivo che distingua un entitlement mancante da uno scaduto o revocato: il corpo
è identico nei tre casi. Il `401` usa invece il problema
`authentication_required`. Tutte le risposte, `402` incluso, portano
`Cache-Control: no-store` e un `X-Correlation-Id` con la stessa semantica di eco
delle altre route. Il PDF riusa questo stesso handler: `GET
/api/v1/scans/{scanId}/report.pdf` restituisce gli stessi rifiuti e produce
`application/pdf` solo per `completed`/`partial`.

Il report completo è compatibile con `scanReportSchema`, incluse le versioni
storiche `1.0.0` e `1.1.0`, e la vista HTTP conserva osservazioni, riferimenti
alle prove, regole, valutazioni, riepiloghi, limiti e disclaimer. Per
minimizzazione, i dizionari liberi `evidence[].data` sono vuoti e `artifact` è
omesso in ogni vista HTTP: non è una copia per replay del report persistito, che
rimane invariato. La vista non deve essere usata per rivalutare il catalogo o
derivare nuovamente lo stato terminale. La redazione non cambia gli esiti delle
regole: il report persistito resta completo, mentre quello HTTP è soltanto una
vista redatta. I testi del report provengono da produttori attendibili già
responsabili della redazione; la validazione strutturale non rende sicuro un testo
arbitrario.

Il presenter proietta esplicitamente i campi, crea copie isolate e omette le
proprietà non applicabili, anche prima della serializzazione JSON. Non espone
chiavi idempotenti, ownership, worker, lease/scadenze, fingerprint, stack, cause,
SQL, dati driver/PostgreSQL, IP risolti, TLS interno, header o percorsi di artefatti.
I dettagli di eccezioni e input invalidi non vengono mai riportati nei problemi.

## Acquisto: POST /api/v1/scans/{scanId}/checkout

Avvia un tentativo di acquisto del report completo per una scansione già
terminale. Il body è l'oggetto vuoto: ogni chiave è rifiutata con
`invalid_request`, perché nessun livello a valle leggerebbe un prezzo, una
valuta, un codice prodotto, un'email, un account, un price ID o un transaction ID
inviati dal client — accettarli nasconderebbe soltanto un errore. Serve una
sessione account valida, che sia anche proprietaria della scansione; una
scansione non terminale risponde `checkout_unavailable`, e l'account non
proprietario riceve lo stesso `404 / not_found` di una scansione inesistente.

La risposta è minimale e pubblica — nessuna credenziale server, nessun price ID,
nessuna custom data, nessun URL arbitrario, nessuna risposta del fornitore:

```json
{
  "apiVersion": "1",
  "status": "ready",
  "transactionId": "txn_...",
  "environment": "sandbox",
  "clientToken": "test_..."
}
```

`status` è `ready` quando esiste una transazione una tantum da usare per il
pagamento, `already_unlocked` quando il report è già sbloccato (in quel caso non
c'è `transactionId` e nulla viene creato: lo stesso report non si vende due
volte). `environment` è quello configurato, e `clientToken` è il token
pubblicabile di quell'ambiente — lo stesso che il server ha validato contro
`PADDLE_ENVIRONMENT`, `test_` in sandbox e `live_` in live. È l'unico valore
Paddle che raggiunge il browser, non ha privilegi sull'account e serve solo ad
aprire la transazione indicata da `transactionId`: da solo non sblocca nulla,
perché la concessione avviene solo dalla notifica verificata descritta qui sotto.
Se il token client non è configurato, la route risponde `checkout_not_configured`
come per una configurazione assente: nessuna transazione viene creata, perché
sarebbe un oggetto pagabile che nessuna pagina potrebbe completare. Il price ID
non compare nella risposta e non è mai inviato al browser.

| Codice                    | HTTP | Significato                                                                          |
| ------------------------- | ---- | ------------------------------------------------------------------------------------ |
| `invalid_request`         | 400  | body non vuoto, non JSON o oltre 4 KiB                                               |
| `authentication_required` | 401  | nessuna sessione account                                                             |
| `not_found`               | 404  | scansione inesistente, non propria o identificatore malformato (indistinguibili)     |
| `intent_in_progress`      | 409  | un tentativo della stessa scansione è già in corso: attendere e riprovare            |
| `checkout_not_configured` | 503  | `SCAN_CHECKOUT_PROVIDER=none`, oppure configurazione Paddle assente o incoerente     |
| `checkout_unavailable`    | 503  | scansione non vendibile, database non disponibile o esito del fornitore non concluso |

Il tentativo è riusabile: un doppio clic o due richieste concorrenti non creano
due transazioni, e la riga memorizzata su cui si fonda la concessione è una sola
per account, scansione e prodotto. Un esito ambiguo del fornitore — richiesta
partita, risposta mai arrivata — lascia un tentativo che nessuno ritenta
automaticamente: la riga resta leggibile e la riconciliazione è manuale
(procedura in [runbook.md](runbook.md), sezione 17).

## Notifica del fornitore: POST /api/v1/webhooks/paddle

È l'unica superficie che può concedere un entitlement, e non richiede alcuna
sessione: nessun cookie, nessun token CSRF, nessuna origine. In un deployment
senza Paddle configurato risponde `404`, indistinguibile da una route assente.
Legge il corpo grezzo **una sola volta** con un tetto di 64 KiB e verifica
l'header `Paddle-Signature` su quei byte esatti (confronto timing-safe di ogni
`h1`, tolleranza di 5 secondi sul timestamp) prima di analizzare qualsiasi JSON:
una firma assente, malformata, scaduta o errata è `401 invalid_signature`, e il
corpo non viene mai parsato. Il corpo non è mai persistito: dell'evento restano
solo fatti minimi e un digest SHA-256.

| Risposta                        | HTTP | Quando                                                             |
| ------------------------------- | ---- | ------------------------------------------------------------------ |
| `{"outcome":"granted"}`         | 200  | notifica valida e corrispondente: l'accesso è stato concesso       |
| `{"outcome":"already_granted"}` | 200  | l'accesso esisteva già: nessun secondo entitlement                 |
| `{"outcome":"duplicate"}`       | 200  | evento già elaborato: riconosciuto, non rielaborato                |
| `{"outcome":"ignored"}`         | 200  | evento valido ma non gestito da questo build, o transazione ignota |
| `{"error":"invalid_signature"}` | 401  | firma assente, malformata, scaduta o errata                        |
| `{"error":"invalid_payload"}`   | 400  | JSON illeggibile o non conforme allo schema chiuso                 |
| `{"error":"payload_too_large"}` | 413  | corpo oltre 64 KiB, rifiutato durante la lettura                   |
| `{"error":"deferred"}`          | 503  | il tentativo potrebbe non aver ancora salvato la transazione       |
| `{"error":"unavailable"}`       | 503  | database non disponibile: il fornitore deve ritentare              |

Un `200` dice al fornitore che la notifica è stata gestita; un `5xx` la fa
ritentare, ed è deliberato: un errore transitorio non deve mai sembrare una
consegna riuscita. Ogni risposta porta `Cache-Control: no-store`. I codici di
esito, le condizioni esatte della concessione e la matrice di fiducia sono in
[architecture.md](architecture.md) e [security.md](security.md).

## Identità anonima del client

La creazione emette, se assente, un cookie `scan_client`: token opaco casuale
di 256 bit (43 caratteri base64url), `HttpOnly`, `SameSite=Lax`,
`Path=/api/v1/scans`, `Max-Age=2592000` e `Secure` in produzione. Il cookie è
impostato su tutte le risposte di creazione abilitate, anche in caso di errore.
Né il token né i suoi derivati compaiono mai in body, report, log o errori:
il repository conserva esclusivamente lo SHA-256 del token come scope del job.
L'idempotenza è unica per `(scope, Idempotency-Key)`. La lettura restituisce
il job solo a chi lo possiede: allo scope anonimo proprietario, oppure
all'account proprietario dopo la claim; scope assente, malformato o diverso
risponde `404 / scan_not_found`, indistinguibile da un id inesistente.
Cookie, token e scope non fanno parte del contratto JSON: il body non può
dichiarare uno scope.

## Errori pubblici

Errori con media type `application/problem+json`; successi `application/json`.
Unica eccezione: il `402 / report_locked` della route del report, che è
`application/json` come i successi perché non è un problema ma un rifiuto
commerciale con dati propri (dettagli nella sezione della route). I presenter
restituiscono `{ status, contentType, body }` come descrizione pura della futura
risposta HTTP. Esempio di body:

```json
{
  "apiVersion": "v1",
  "type": "about:blank",
  "code": "invalid_request",
  "title": "Richiesta non valida",
  "status": 400,
  "detail": "Controlla i dati della richiesta.",
  "errors": [{ "field": "url", "code": "invalid" }]
}
```

| Codice applicativo/segnale attendibile | Codice HTTP pubblico    | Stato |
| -------------------------------------- | ----------------------- | ----- |
| invalid_input                          | invalid_request         | 400   |
| unsupported_catalog                    | unsupported_catalog     | 400   |
| authentication_required (solo report)  | authentication_required | 401   |
| report_locked (solo report)            | report_locked           | 402   |
| idempotency_conflict (creazione)       | idempotency_conflict    | 409   |
| not_found (lettura)                    | scan_not_found          | 404   |
| corpo oltre 16 KiB (solo creazione)    | payload_too_large       | 413   |
| repository_unavailable                 | service_unavailable     | 503   |
| internal_error o errore sconosciuto    | internal_error          | 500   |

`401` e `402` esistono soltanto sulla route del report: la lettura dello stato
non li produce mai, perché serve sempre la preview gratuita. Il `401` è il
problema `authentication_required` ("Il report completo richiede una sessione
autenticata."), il `402` è il rifiuto minimale `report_locked` descritto sopra;
nessun altro codice HTTP li accompagna.

La mappa copre tutti i codici applicativi; codici di esecuzione fuori dal contesto
di submit/read diventano `500`, senza distinguere rete, DNS, TLS o storage.
Un fallimento della scansione restituita da `read` rimane invece una risorsa
`200` in stato `failed`. Titoli e dettagli dei problemi sono fissi e validati;
i campi di validazione sono deduplicati e limitati a una allowlist, senza valori,
messaggi Zod, percorsi arbitrari o nomi di chiavi sconosciute. Non viene incluso
un ID nel problema, evitando di riflettere ID non verificati.

Il port database esporta `RepositoryUnavailableError`, utilizzabile da qualsiasi
adapter, con codice `repository_unavailable` e `retryable: true`. La causa resta
nell'eccezione interna, mai nel risultato applicativo. Submit/read restituiscono
un PublicScanError con codice, messaggio fisso, fase waiting e retryable true;
non conoscono HTTP. Eccezioni sconosciute restano internal_error, anche con un
messaggio identico. Worker, lease e transizioni non cambiano.

Il mapper v1 traduce il segnale in `503 / service_unavailable`, mantenendo il
formato problem+json già definito. Tale formato non prevede retryable: la
ritentabilità esplicita resta nel contratto applicativo. Nessun Retry-After
senza una politica temporale. `mapScanDependencyUnavailableV1()` resta disponibile
per composizione attendibile; non analizza eccezioni o messaggi.

Il confine PostgreSQL riconosce solo ECONNREFUSED, ECONNRESET, EPIPE, ETIMEDOUT,
ENETUNREACH, EHOSTUNREACH, EAI_AGAIN, SQLSTATE 08001/08006 e 57P01/57P02/57P03;
riconosce inoltre pool ending/ended prima dell'acquisizione. Constraint, auth,
serializzazione, protocollo, schema/migrazioni incompatibili, dati persistiti
invalidi ed errori sconosciuti non sono indisponibilità. In particolare gli errori
pg privi di codice (alcuni timeout/interruzioni hanno solo un messaggio) restano
prudentemente 500: non si classificano stringhe né si percorrono cause arbitrarie.
Nessun retry automatico: un'interruzione al commit può avere esito incerto;
il chiamante deve riusare la chiave di idempotenza per ritentare una creazione.

## Passo successivo

Aggiungere test di integrazione HTTP con repository controllato dopo la
verifica PostgreSQL reale della suite separata. Abilitazione delle scansioni
reali e rotazione dei cookie restano decisioni separate; la conservazione dei
dati esiste già come comando di manutenzione separato dal runtime (vedi
[database.md](database.md)).
