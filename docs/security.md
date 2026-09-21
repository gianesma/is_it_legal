# Sicurezza dello scanner HTTP

## Confine implementato

Tutta la rete dello scanner passa dal subpath Node-only
`@site-compliance/scanner-core/transport`. La homepage non invia URL, il worker di
avvio non scansiona e non esiste un endpoint pubblico o CLI di scansione. Non usare
fetch, client HTTP alternativi o socket fuori da questo confine.

`SecureHttpUrl.parse` usa la policy condivisa: HTTP/HTTPS assoluti, massimo 2048
caratteri, sole porte 80/443, nessuna credenziale, spazio, controllo o backslash.
Blocca hostname locali/riservati e IP privati, loopback, link-local, metadata,
multicast e speciali. IPv6 limitato a unicast globale nativo; indirizzi mapped e di
transizione non sono destinazioni ammesse. La policy comprende Azure WireServer.
L'engine riconvalida comunque l'URL prima di ogni connessione, anche nei redirect.
Il metodo è validato e acquisito prima dell'IO asincrono: solo GET o HEAD.

## DNS, pinning e TLS

1. Un Resolver Node dedicato esegue esplicitamente resolve4 e resolve6 per ogni hop.
   ENODATA per una famiglia equivale a nessun record di quel tipo. Risultato totale
   vuoto, errore di una query (anche se l'altra riesce) o un solo indirizzo non pubblico
   interrompono la richiesta. La cancellazione termina entrambe le query pendenti.
   Per IP letterali pubblici non si interroga DNS.
2. Viene selezionato il primo indirizzo dell'insieme verificato (A prima di AAAA);
   niente fallback, Happy Eyeballs o tentativi con risoluzioni autonome. TCP usa
   direttamente quell'IP, con famiglia esplicita e autoSelectFamily disabilitato.
3. Dopo connect si controlla remoteAddress prima di TLS o di qualsiasi invio HTTP.
   Si ammette l'equivalente IPv4-mapped restituito dal sistema per lo stesso peer,
   senza autorizzare mapped DNS. Per HTTPS il peer è ricontrollato dopo secureConnect.
4. TLS usa SNI originale per i nomi DNS (nessun SNI per IP letterali),
   rejectUnauthorized esplicito, checkServerIdentity sul nome/IP originale,
   TLS minimo 1.2 e ALPN http/1.1. Il certificato viene verificato anche quando
   l'ambiente imposta NODE_TLS_REJECT_UNAUTHORIZED=0. Si conservano soltanto versione
   TLS, estremi di validità temporale e relativo indicatore; nessun subject, SAN,
   seriale, certificato grezzo o chiave.
5. Un Agent nuovo per ogni hop restituisce esclusivamente il socket già connesso
   e verificato. http.request/https.request conservano hostname originale, Host
   (con porta se presente) e percorso richiesto. Non possono risolvere DNS di nuovo.
   Nessun globalAgent, pool, proxy ereditato dall'ambiente o riuso tra scansioni.
6. Redirect 301/302/303/307/308 sono seguiti manualmente. Location viene risolta
   rispetto all'URL corrente e riconvalidata; ogni nuovo hop risolve di nuovo A/AAAA,
   anche sullo stesso hostname. Cicli e salti oltre il massimo vengono rifiutati.
   Il metodo GET/HEAD resta invariato. Location grezza non esce dal trasporto.

## Limiti effettivi

Una istanza di SecureHttpTransport è una sessione di scansione. I budget persistono
tra chiamate e la deadline parte dalla prima richiesta, includendo le pause.

| Limite                        | Applicazione                                                           |
| ----------------------------- | ---------------------------------------------------------------------- |
| 5 redirect                    | Massimo 6 richieste per catena; anche i cicli sono rifiutati           |
| 2 MiB per risposta            | Content-Length preventivo e controllo di ogni blocco letto             |
| 10 MiB per sessione           | Byte cumulativi, inclusi corpi dei redirect e letture parziali         |
| 10 secondi per hop            | Tempo totale DNS, TCP, TLS, header e intero corpo; non solo inattività |
| 60 secondi per sessione       | Deadline condivisa da chiamate e redirect                              |
| 10 pagine                     | Massimo 10 chiamate top-level, incluse HEAD e tentativi falliti        |
| 50 richieste                  | Tentativi totali, inclusi i redirect                                   |
| 1 richiesta concorrente       | La seconda chiamata attiva è rifiutata, non accodata                   |
| 16 KiB di header per risposta | Limite del parser HTTP Node, distinto dal budget del corpo             |

AbortSignal interrompe DNS, TCP/TLS e lettura. Timer, listener, socket e agent sono
rilasciati anche in caso di errore. Nessun timer resta attivo tra le richieste.

Le richieste impongono Accept-Encoding: identity. Qualsiasi altro Content-Encoding,
inclusa una lista di encoding, è rifiutato: non esiste decompressione. Nel percorso
predefinito il corpo viene scartato. L'opzione sincrona consumeDocument del collector
HTML usa un buffer temporaneo entro il medesimo limite, mai nel risultato pubblico.
I byte si contano per chunk e il chunk
che fa superare il limite causa chiusura immediata. Il contatore può quindi eccedere
la soglia di un chunk già consegnato da Node, senza conservarlo o continuare la lettura.
Nel percorso predefinito restano solo i buffer del parser HTTP/socket/OS;
la raccolta HTML opt-in aggiunge il buffer applicativo limitato descritto sotto.
Anche Content-Length eccessivo su HEAD è rifiutato conservativamente.

La configurazione WORKER_CONCURRENCY e SCAN_REQUESTS_PER_MINUTE non costituisce
ancora un limiter globale/per origine: servono scheduler e contatori condivisi.
Non ricreare sessioni per aggirare i budget.

## Minimizzazione, errori ed evidenze

Allowlist conservabile: Strict-Transport-Security (solo presenza booleana) e
Content-Length (numero validato). Per consumeDocument, Content-Type viene ridotto
a MIME/charset ammessi; tutti gli altri parametri sono scartati. Content-Encoding e Location sono letti soltanto
per applicare la policy. Mai restituire header grezzi, Set-Cookie, Authorization,
Proxy-Authorization, valori HSTS completi, statusMessage, corpo, socket o stream.

Gli URL in metadati, errori ed evidenze sono ridotti a origine più slash: vengono
rimossi credenziali, percorso, query e frammento. Un hostname può comunque essere
identificativo: le future regole di retention devono considerarlo. Nessun logger
automatico del trasporto. Non loggare request originali, job completi, errori nativi,
oggetti Node o AbortSignal.reason. SecureTransportError espone messaggi fissi,
codice e progresso filtrato; toJSON restituisce soltanto codice e messaggio.
Nessuno stack o cause native attraversa il confine pubblico.

Codici stabili: unsafe_url, method_not_allowed, unsafe_dns, dns_failed,
unexpected_remote_address, timeout, cancelled, unsafe_redirect, redirect_limit,
response_too_large, unsupported_content_encoding, tls_error, network_error,
scan_limit_exceeded, concurrency_limit, redirect_policy_blocked.

Il collector salva fatti di trasporto, non valutazioni normative: URL richiesto e
finale redatti, hop osservati, transizione HTTP→HTTPS, stato finale quando raggiunto,
presenza HSTS, TLS, validità temporale essenziale del certificato, timestamp,
versione del collector e byte letti. Per errori conserva solo quanto osservato;
finalUrl resta null se non è stata raggiunta una risposta finale completa.
Nessuna evidenza positiva viene inventata dopo un errore TLS/DNS. La copertura
complessiva rimane parziale anche se la singola richiesta HTTP si completa.

## Responsabilità infrastrutturali ancora necessarie

Il codice applicativo NON sostituisce firewall o isolamento egress. Prima di
abilitare il servizio sono necessari:

- Worker isolato da rete privata, loopback, control plane e metadata cloud;
  regole di uscita IPv4/IPv6 coerenti con routing, NAT, proxy transparenti e reti
  interne che utilizzino indirizzi apparentemente pubblici.
- Restrizioni DNS/egress, runtime e trust store controllati, patch di Node/OS,
  limiti di CPU/memoria/file descriptor e quote globali/per origine. Disabilitare
  diagnostica Node (es. NODE_DEBUG=http/net/tls) e acquisizione grezza del traffico
  nei log operativi; anche log esterni e APM devono rispettare la redazione.
- Nessun altro canale di rete: future sottorisorse/browser, WebSocket, WebRTC,
  service worker, redirect client e download devono passare da una policy dedicata.
  In questa fase esiste parsing HTML statico limitato, ma non un browser.
- Retry controllati, backoff/Retry-After, rate
  limiting distribuito, controllo degli abusi e policy di conservazione dei dati.
- Nessuna autenticazione, compilazione o invio di form; non sono consentiti header
  arbitrari o cookie jar. Eventuali interazioni future col consenso vanno progettate
  separatamente. Verifica TLS non equivale a verifica completa OCSP/revoca o conformità.

## Verifica e riferimenti

I test offline non contattano Internet e non aprono listener localhost. Usano IO simulato
o moduli DNS/TCP/TLS sostituiti, mantenendo le stesse verifiche di produzione; test
dell'adapter impiegano il parser HTTP Node reale su socket in memoria.
Sono coperti rebinding, pinning/peer, Host/SNI/certificato, redirect, limiti,
timeout DNS/connessione/lettura, cancellazione, redazione ed evidenze parziali.
I test dell'adapter verificano anche cancellazione di entrambe le query DNS,
chiusura di TCP/TLS con handshake bloccato, chiusura del corpo parzialmente letto
su timeout/cancellazione ed errori sincroni di inizializzazione TLS, classificati
come tls_error senza dettagli nativi.
Nessuna opzione pubblica allowPrivateNetwork, skipSsrfChecks o modalità di test.

Prima dell'uso in produzione serviranno verifiche in un ambiente isolato della
configurazione effettiva di rete e TLS: i test simulati non provano il firewall.

## Health check, readiness e osservabilità

`GET /api/health/live` (web) risponde senza toccare database o configurazione;
`GET /api/health/ready` è pronto senza pool quando la scan API è disabilitata,
altrimenti verifica in sola lettura configurazione, pool condiviso e
`schema_migrations` (nomi e checksum attesi, mai applicati) con timeout breve.
Le risposte sono soltanto `{"status":"ok"}` (200) o `{"status":"unavailable"}`
(503) con `Cache-Control: no-store`, senza cookie e senza dettagli su versioni,
dipendenze, host, porte, errori o stato delle componenti. Il worker espone uno
stato `starting|ready|stopping|unavailable` con liveness distinta da readiness e
un health server opzionale (`WORKER_HEALTH_ENABLED`, default off) in sola
loopback con host/porta validati: durante lo shutdown la readiness cala subito e
server e pool vengono chiusi; nessuna porta è aperta in fixture, import, build o
`worker:check`. Il logger strutturato ha schema chiuso e dipendenza iniettata
(`shared/observability.ts`): soli eventi minimi e valori enum/conteggi, mai URL,
hostname target, IP, cookie, hash di scope, credenziali, HTML, evidenze o cause
interne; nessun log per il polling riuscito ripetitivo. Il correlation ID delle
risposte API è generato internamente o accettato dall'header solo nel formato
stretto ed è un'eco, mai un'autorizzazione.

## Rate limiting della creazione scansioni

Con `SCAN_API_ENABLED=true` in produzione il rate limiting deve essere attivo
(`SCAN_RATE_LIMIT_ENABLED=true`), altrimenti l'avvio fallisce: mai un fallback
permissivo. Tre quote atomiche nel repository: per client anonimo
(`clientScopeHash`, già solo SHA-256), per origine canonica (solo SHA-256
persistito, mai l'URL) e limite globale dei job `queued|running`; nessun
indirizzo IP è raccolto o persistito. Il bypass `SCAN_RATE_LIMIT_BYPASS` esiste
soltanto per locale/test ed è rifiutato in produzione. Quota superata → 429
RFC 7807 con codice stabile, messaggio generico, `Retry-After` intero e
`Cache-Control: no-store`, senza rivelare quale quota: URL, hash, cookie e
contatori interni non compaiono mai in risposte o log. Cancellare il cookie
aggira soltanto la quota client; quota per origine e limite globale restano
attivi. Limiti validati e conservativi, documentati in `apps/web/.env.example`.

## Retention e cancellazione

Il comando di retention (`pnpm --filter @site-compliance/database retention`) è
un'operazione di manutenzione con opt-in esplicito e dry-run a soli conteggi:
elimina definitivamente job terminali scaduti (completed|partial 30 giorni,
failed 7) e contatori quota oltre finestra più margine, mai job
`queued|running`, migration history o metadati. La cancellazione è hard delete:
report e record di idempotenza non sono recuperabili e le letture restituiscono
404; nessuna archiviazione o legal hold. Batch `FOR UPDATE SKIP LOCKED` con
ricontrollo di stato e cutoff sul clock PostgreSQL nella stessa transazione;
log limitati a conteggi/durata/codici, mai job ID, URL, hash, cookie o report.
In produzione la retention è un requisito operativo da schedulare
esternamente: nessun processo periodico parte automaticamente dal codice.

## Scansione one-shot controllata

Il comando locale `pnpm --filter @site-compliance/worker one-shot` (voce `one-shot`,
separata dal daemon) esegue al massimo una scansione reale e termina: non avvia server,
non abilita `SCAN_API_ENABLED` e non tocca il daemon. È disabilitato per default e
rifiutato in produzione (`NODE_ENV=production`), anche con gli opt-in attivi. Richiede
`SCAN_ONE_SHOT=true` e `SCAN_NETWORK_ENABLED=true`; `SCAN_ONE_SHOT_DRY_RUN=true`
verifica configurazione, allowlist e budget senza alcuna connessione, pool o
repository. Nessun retry automatico e concorrenza 1.

URL, sede legale e mercati di destinazione sono **dichiarazioni esplicite dell'utente**:
tutte e tre obbligatorie, nessuna con un valore predefinito. La sede non è dedotta
dall'host o dal dominio e i mercati non ricadono sulla sede: nessun contenuto raccolto,
nessun registro esterno e nessuna ricerca accessoria li completa. I codici passano dagli
stessi schemi del POST API: due lettere ISO 3166-1 per la sede e, per i mercati, un
elenco separato da virgole di codici paese oppure il solo token `worldwide`, che conserva
esattamente la semantica condivisa (tutti gli ambiti supportati, nessun obbligo mondiale)
e non è combinabile con altri mercati. Una sede o un elenco di mercati mancante, vuoto o
non valido — inclusa la combinazione di `worldwide` con un paese — fallisce prima di
leggere il file dell'allowlist e di qualunque DNS, pool o connessione. La submission
validata e risolta è quella persistita e usata per applicabilità, fingerprint di
idempotenza e report: nessuna seconda risoluzione e nessun completamento. Sede e mercati
restano dichiarazioni dell'utente, mai verifiche del sistema: non dedurne la legge
applicabile e non eseguire ricerche accessorie per "correggerli" — un valore mancante è un
errore di configurazione da far dichiarare, non da indovinare. Il dry-run valida l'intera
submission (URL, sede, mercati, catalogo, allowlist, budget) senza rete, pool o repository
e riporta soltanto i codici dichiarati e un hostname redatto all'ultima etichetta
(`***.com`), mai l'host o l'URL completi.

La destinazione deve essere HTTPS senza credenziali, senza query, e con hostname
presente in un'allowlist esatta configurata in un file JSON separato
(`SCAN_ONE_SHOT_ALLOWLIST`, mai committato; esempio in
`one-shot-allowlist.example.json`): nessun wildcard, nessun sotto-dominio implicito.
Ogni redirect deve restare nell'allowlist ed è rivalidato dal wrapper prima della
connessione, sopra la policy di redirect del collector e indipendentemente da essa;
tutte le protezioni SSRF del trasporto restano obbligatorie (DNS A/AAAA completo,
IP pubblico, pinning socket, peer check, Host/SNI e TLS).

I limiti one-shot sono solo restringenti rispetto ai default pubblicati
(`narrowScanLimits` rifiuta ogni valore superiore o sconosciuto): 3 pagine,
10 richieste, 1 MiB per risposta, 3 MiB totali, timeout di sessione 30 s (più un
abort a muro sullo stesso budget), concorrenza 1. Nessun file pubblicato è stato
modificato e il trasporto non è duplicato né indebolito. Niente sottorisorse,
JavaScript, invio di form, query, login o autenticazione: la raccolta passa dal
collector HTML esistente e il report è valutato e persistito con il normale
catalogo 1.4.0. I log contengono solo job ID, fase, conteggi e codici sanitizzati:
mai URL completi, HTML, header, cookie, IP, credenziali o evidenze grezze. Il pool
viene chiuso esattamente una volta anche in caso di errore e il processo termina.

## Collector HTML: buffer, navigazione e minimizzazione

`/html` è Node-only, vietato dal lint al web. Nessun fetch, resolver/socket proprio,
browser, JS/CSS eseguito, preload/prefetch/preconnect attivato, iframe o risorsa
secondaria scaricata. Lo stesso trasporto mantiene 10 pagine, 50 richieste totali,
5 redirect per catena, 2 MiB per risposta, 10 MiB cumulativi, 10 secondi per hop,
60 secondi per sessione e concorrenza uno. Non vengono aumentati i budget.

consumeDocument è riservata a codice attendibile, sincrona e opzionale. Il trasporto
alloca al massimo un buffer di 2 MiB per la risposta HTML finale, copia i chunk
solo dopo il controllo dei budget, consegna una vista della parte letta e azzera
il buffer in finally, anche per errori del consumatore. Redirect e contenuti non
HTML non vengono bufferizzati. Le risposte incomplete non vengono consegnate al
parser. Restano memoria del parser/DOM/stringhe e buffer OS/Node, da limitare anche
infrastrutturalmente; le stringhe transitorie vengono rilasciate al garbage collector,
non è garantita una cancellazione fisica immediata della memoria o dei crash dump.

Origine di raccolta = origine finale della homepage. Le successive visite e ogni
loro redirect devono restare su tale origine esatta. La callback allowRedirect
non può disattivare URL validation, DNS validation o pinning. Il rifiuto avviene
prima di contattare la destinazione esterna; conserva solo errore e progresso redatti.
Gli URL esterni sono candidati osservati, mai fetch aggiuntivi. Scheme non HTTP(S),
credenziali e porte non ammesse sono rifiutati anche nei riferimenti HTML.

Query non seguite, neppure sull'input iniziale; autenticazione/logout/carrello/
ricerca/azioni riconoscibili e download esclusi. Link interni ai form non seguiti;
action note escluse anche se presenti in anchor separati o redirect. I controlli
sui nomi degli endpoint sono prudenti ma non provano che ogni GET sia privo di
effetti sul server: restano controllo abusi e policy operativa prima dell'apertura.

Limiti per pagina, centralizzati in HTML_COLLECTION_LIMITS:

| Elemento                        | Limite conservato                             |
| ------------------------------- | --------------------------------------------- |
| Titolo / anchor text / label    | 160 caratteri ciascuno                        |
| Snippet                         | 200 caratteri                                 |
| Link                            | 200, candidati prioritari prima degli altri   |
| Form                            | 20                                            |
| Campi                           | 50 non-hidden per form; hidden solo conteggio |
| Risorse                         | 100                                           |
| Indicatori aziendali            | 30                                            |
| Link candidati vicini a un form | 20 riferimenti                                |
| Coda                            | 500 URL pendenti                              |
| Parser                          | 20.000 creazioni/inserimenti e profondità 256 |

Testi ispezionati per snippet fino a circa 4 KiB prima di redazione/troncamento.
Sono esclusi script/style/template/noscript, textarea/select/option e contenuti
con hidden/aria-hidden dalle estrazioni testuali pertinenti; non viene calcolata
la visibilità CSS. Titoli/etichette molto lunghi e limiti di quantità producono
flag espliciti e stato partial. I totali sono osservati prima del limite di
conservazione quando disponibili, non un conteggio del sito o di nodi mai analizzati.

Gli URL HTML conservano origine e soli segmenti documentali/linguistici riconosciuti;
gli altri segmenti diventano un prefisso redacted con hash, e qualsiasi query
diventa ?redacted senza nomi/valori originali. Il trasporto storico mantiene la
redazione più restrittiva alla sola origine. Email, sequenze numeriche, identificatori
lunghi e pattern token/session/password sono redatti dai testi. Solo nomi generici
di campo in allowlist; nessun value, checked, autofill o token hidden conservato.
Gli indicatori aziendali conservano tipo, posizione e contesto sintetico mascherato,
non partita IVA/CF/indirizzo. Un identificativo può appartenere a una persona fisica.

Non esiste una garanzia automatica di anonimizzazione: nomi propri in testo,
hostname e hash di dati a bassa entropia possono essere identificativi o correlabili.
Servono revisione privacy, retention e accessi limitati. Non loggare HTML, DOM,
job completi, argomenti di callback o URL reali della coda. Gli hash non certificano
contenuti né permettono di ricostruirne una prova completa: nessun HTML persistito.

Limiti di sessione, errori e cancellazione producono una pagina/summary strutturata
partial/error, non un esito positivo. Nessun bypass di protezioni o login. La
copertura globale del collector resta partial anche a coda esaurita.

Riferimenti: [Node HTTP Agent](https://nodejs.org/docs/latest-v20.x/api/http.html#agentcreateconnectionoptions-callback),
[Node TLS](https://nodejs.org/docs/latest-v20.x/api/tls.html),
[OWASP SSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

## Job applicativi ed errori pubblici

La creazione del job convalida e canonicalizza l'input senza DNS o rete: non
sostituisce i controlli del trasporto durante la connessione. Nessuna API o UI
pubblica avvia job. L'executor del worker accetta soltanto la fixture locale
prestabilita, senza fallback al trasporto reale.

Gli errori applicativi espongono codice, messaggio fisso, fase e indicazione di
ritentabilità futura (non un retry automatico). I problemi di validazione espongono
soltanto nomi di campo consentiti, non input o messaggi Zod originali. Stack, cause,
IP, dettagli TLS, header, token e HTML non entrano nell'errore pubblico. Le cause
di ScanExecutionError rimangono interne e non vengono registrate automaticamente.

La richiesta canonica e la chiave di idempotenza sono dati operativi, non log:
URL e query possono ancora essere personali. Non serializzare job completi nei
log. Prima di una futura API serviranno autorizzazione, DTO appropriati, retention
e ambito utente per l'idempotenza, oggi globale nella singola istanza repository.

Il token di acquisizione è interno e non compare nel job. La memoria impedisce
doppie acquisizioni solo nella stessa istanza: implementa lease e recupero ma non
durabilità o coordinamento distribuito. PostgreSQL persiste questi contratti.
Se il repository non consente neppure di salvare
il fallimento, il servizio restituisce un errore operativo senza dichiarare il job
finalizzato. Isolamento egress, firewall e quote condivise restano necessari prima
di abilitare scansioni reali; questo incremento non cambia policy o budget SSRF.

## Confine PostgreSQL

La connessione al database è infrastruttura attendibile del server, configurata
tramite parser condivisi; non usa URL derivati dai job. Tutta la rete diretta ai
siti rimane nel trasporto protetto. Il driver pg è esposto solo tramite un subpath
Node-only. Pool limitato e timeout impediscono attese illimitate; worker e runner
rilasciano client in finally e attendono la chiusura del pool.

Query con dati parametrizzate, JSONB riconvalidato alla lettura tramite gli schemi
storici e ManagedScanJob, errori operativi a messaggio fisso. Non registrare URL di
connessione, SQL con valori, richieste, report, token o errori originali del driver.
Anche PostgreSQL, APM e log infrastrutturali devono evitare parametri e statement
contenenti dati. Richieste e chiavi idempotenti richiedono retention e accessi
limitati; il fingerprint non è anonimizzazione.

Claim/recovery atomici con SKIP LOCKED, token opaco fresco per ogni acquisizione e
scadenza decisa dal database. Ogni scrittura running verifica owner e lease dopo
il row lock e nella UPDATE finale; un vecchio worker non può finalizzare un nuovo
tentativo. Il rinnovo non accorcia la lease. Terminali senza ownership/lease;
report obbligatorio per completed/partial, errore pubblico per failed. Le mutazioni
normali restituiscono conflitti strutturati senza esporre dettagli PostgreSQL.

Migrazioni eseguite separatamente dal runtime, transazionali, serializzate tramite
advisory lock e con checksum SHA-256 verificati. In produzione usare ruoli distinti:
DDL solo al migratore; runtime con CONNECT/USAGE e SELECT/INSERT/UPDATE su scan_jobs,
senza DELETE, TRUNCATE, alterazione trigger o scrittura dello storico. Limitare
search_path e CREATE nello schema. Usare `DATABASE_SSL=verify-full`, certificati
verificabili, credenziali server in secret store e backup/restore verificati.

La suite PostgreSQL reale è separata, senza traffico Internet; richiede database
esatto `site_compliance_scanner_test`, flag esplicito e verifica current_database()
e current_schema() prima di pulire gli oggetti dedicati. Ogni esecuzione crea uno
schema con UUID e ne autorizza la pulizia solo dopo CREATE riuscito: non elimina
tabelle pubbliche o dati preesistenti. Un setup fallito prima di CREATE non autorizza
alcuna cancellazione. Nessuna pulizia di database generici o volumi.
Sviluppo, test e produzione devono essere separati. Configurazione, privilegi e
limiti del recupero sono documentati in [database.md](database.md).
