# Contratto HTTP scansioni v1

Gli endpoint `POST /api/v1/scans` e `GET /api/v1/scans/{scanId}` sono implementati
in `apps/web` ma **disabilitati per default**: senza `SCAN_API_ENABLED=true`
rispondono un `404` generico, indistinguibile da una route assente. Abilitati,
richiedono un PostgreSQL configurato (`DATABASE_URL`): se assente o non disponibile
rispondono `503 / service_unavailable`, senza fallback al repository in memoria.
Nessuna scansione reale è avviata dalle route: il worker resta l'unico esecutore.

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
`1.2.0` o `1.3.0`; se omesso, il default applicativo risolto prima della
creazione del job è `1.3.0`, e la versione risolta resta stabile nel job anche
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

## Lettura futura: GET /api/v1/scans/{scanId}

ID opaco: 1–120 caratteri fra lettere ASCII, cifre, trattino e underscore,
senza normalizzazione. `200` restituisce la risorsa; `400` identifica un ID
malformato, `404` una scansione non disponibile. Altri esiti: `500`, `503`.
Non sono previsti `409` nella lettura.

La risorsa contiene `apiVersion`, `id`, `url` canonico, `operatorCountry`,
`targetMarkets`, `catalogVersion`, `status`, `phase`, `attempt`, `createdAt` e
`updatedAt`. I timestamp sono ISO 8601 UTC. Il tentativo è 0 in coda e almeno 1
dall'acquisizione; la fase non rappresenta una percentuale.

| Stato     | Fase                              | Payload terminale |
| --------- | --------------------------------- | ----------------- |
| queued    | waiting                           | nessuno           |
| running   | una delle fasi attive del dominio | nessuno           |
| completed | completed                         | report            |
| partial   | completed                         | report            |
| failed    | fase attiva del fallimento        | error             |

Le fasi attive sono `validating_target`, `collecting_evidence`, `evaluating` e
`finalizing`. `partial` conserva un report con raccolta dichiarata incompleta;
`completed` non dichiara conformità giuridica o copertura dell'intero sito.
Esiti inconcludenti, manuali o errori dei singoli controlli rimangono nel report:
non trasformano da soli `completed` in `partial`. Il presenter non ricalcola lo
stato. `failed` espone solo l'errore fisso del lifecycle (`code`, `message`,
`retryable`, `phase`), senza report.

Il report resta compatibile con `scanReportSchema`, incluse le versioni storiche
`1.0.0` e `1.1.0`, e il catalogo 1.2.0 usa lo stesso schema report. La vista HTTP conserva osservazioni, riferimenti alle prove,
regole, valutazioni, riepiloghi, limiti e disclaimer. Per minimizzazione, i
dizionari liberi `evidence[].data` sono vuoti e `artifact` è omesso: non è una
copia per replay del report persistito, che rimane invariato. La vista non deve
essere usata per rivalutare il catalogo o derivare nuovamente lo stato terminale.
La redazione non cambia gli esiti delle regole: il report persistito resta completo,
mentre quello HTTP è soltanto una vista redatta. Un futuro accesso autenticato a
evidenze più dettagliate richiederà una policy separata; non è implementato ora.
I testi del report provengono da produttori attendibili già responsabili della
redazione; la validazione strutturale non rende sicuro un testo arbitrario.

Il presenter proietta esplicitamente i campi, crea copie isolate e omette le
proprietà non applicabili, anche prima della serializzazione JSON. Non espone
chiavi idempotenti, ownership, worker, lease/scadenze, fingerprint, stack, cause,
SQL, dati driver/PostgreSQL, IP risolti, TLS interno, header o percorsi di artefatti.
I dettagli di eccezioni e input invalidi non vengono mai riportati nei problemi.

## Identità anonima del client

La creazione emette, se assente, un cookie `scan_client`: token opaco casuale
di 256 bit (43 caratteri base64url), `HttpOnly`, `SameSite=Lax`,
`Path=/api/v1/scans`, `Max-Age=2592000` e `Secure` in produzione. Il cookie è
impostato su tutte le risposte di creazione abilitate, anche in caso di errore.
Né il token né i suoi derivati compaiono mai in body, report, log o errori:
il repository conserva esclusivamente lo SHA-256 del token come scope del job.
L'idempotenza è unica per `(scope, Idempotency-Key)`. La lettura restituisce
il job solo allo scope proprietario; scope assente, malformato o diverso
risponde `404 / scan_not_found`, indistinguibile da un id inesistente.
Cookie, token e scope non fanno parte del contratto JSON: il body non può
dichiarare uno scope.

## Errori pubblici

Errori con media type `application/problem+json`; successi `application/json`.
I presenter restituiscono `{ status, contentType, body }` come descrizione pura
della futura risposta HTTP. Esempio di body:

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

| Codice applicativo/segnale attendibile | Codice HTTP pubblico | Stato |
| -------------------------------------- | -------------------- | ----- |
| invalid_input                          | invalid_request      | 400   |
| unsupported_catalog                    | unsupported_catalog  | 400   |
| idempotency_conflict (creazione)       | idempotency_conflict | 409   |
| not_found (lettura)                    | scan_not_found       | 404   |
| corpo oltre 16 KiB (solo creazione)    | payload_too_large    | 413   |
| repository_unavailable                 | service_unavailable  | 503   |
| internal_error o errore sconosciuto    | internal_error       | 500   |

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
reali, rotazione dei cookie e policy di retention restano decisioni separate.
