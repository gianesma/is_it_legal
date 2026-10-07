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

## Buona condotta del crawler

Lo scanner si identifica con un User-Agent applicativo stabile e validato su
ogni richiesta: il default è il token di prodotto, mai un browser comune; in
produzione l'ambiente deve dichiarare nome prodotto e URL HTTPS di
contatto/informazioni (nessuna email personale) e i token browser-like sono
rifiutati. Con `SCAN_ROBOTS_ENABLED=true` il collector valuta `/robots.txt` una
sola volta per origine prima della homepage, sulla stessa sessione di trasporto
sicura: richiesta, byte e tempo consumano i budget della scansione, i redirect
sono soggetti alle normali verifiche SSRF/allowlist e contenuto, direttive,
hash e URL non vengono conservati. La semantica di matching è quella completa
della RFC 9309, sviluppata sulla RFC senza consultazione runtime: il pattern
corrisponde al primo ottetto del path URI (§2.2.2), `*` in qualsiasi posizione
e di qualunque lunghezza, slash compresa (§5.1), `$` come ancoraggio dell'intero
pattern alla fine del path, direttive case-insensitive con valori case-sensitive,
gruppi multipli uniti, `#` non percent-encoded che avvia un commento ovunque
nella riga (ABNF `EOL = *WS [comment] NL`, senza spazio precedente richiesto)
con `%23` che resta ottetto letterale, Disallow vuota senza effetto,
normalizzazione percent-encoding della RFC (ottetti ASCII non riservati
decodificati su entrambi i lati, riservati mai decodificati, ottetti non-ASCII
percent-codificati su entrambi i lati prima del confronto, §2.2.1), regola più
specifica (maggior numero di ottetti dello span corrispondente) con parità a
favore di Allow; le direttive non di matching (Sitemap, Crawl-delay, ...)
restano ignorate come consente la RFC. Il matcher è un programma dinamico
rolling completo — KMP per segmento, nessuna scelta greedy, nessun backtracking,
nessuna regex/superficie ReDoS — con costo deterministico O(segmenti × (path +
pattern)) per regola e verifica differenziale esaustiva contro un oracle di
riferimento su alfabeti piccoli. Fail closed: UTF-8 invalido (anche spezzato tra
chunk), pattern non interpretabile, percent-encoding malformato, righe, regole,
pattern o complessità oltre limite bloccano la scansione con un codice tecnico
sanitizzato. Streaming: limite di parsing 500 KiB esatti (512000 byte, minimo
RFC §2.5), `Content-Length` oltre il limite rifiutato prima di leggere il body,
body chunked interrotto al primo chunk oltre soglia, parsing incrementale per
riga con decoder UTF-8 fatal (il body non è mai conservato intero, solo la riga
corrente; fallback delimitato sullo stesso limite per trasporti senza hook
additivo) e byte realmente letti conteggiati nel budget di sessione
(connessione chiusa e mai riusata). Limiti implementativi aggiuntivi, senza
pretesa di conformità completa per file che li superano: riga direttiva ≤ 4096
byte post-commento, ≤ 1024 regole, pattern ≤ 1024 byte, ≤ 32 segmenti `*`,
path candidato ≤ 4096 byte, budget di matching a priori 8 M operazioni — ogni
superamento è fail-closed, mai interpretazione permissiva. 404/410 consentono la scansione, 401/403/429 la bloccano senza
retry, 5xx/timeout/TLS/DNS/file malformato o oltre limite falliscono chiusi con
un codice tecnico sanitizzato; una pagina vietata non viene mai richiesta e
robots.txt non è autenticazione né prova di autorizzazione. Pacing per origine
con intervallo minimo validato e clock/sleep iniettati e cancellabili;
concorrenza 1 per scansione. Le risposte all'utente restano prudenti: nessun dettaglio
infrastrutturale, nessun verdetto legale e nessuna penalizzazione del sito.

## Coordinamento distribuito per origine

Impedire scansioni contemporanee dello stesso sito e applicare un cooldown
globale tra scansioni della stessa origine: l'identità è lo SHA-256
dell'origine canonica, calcolato con le utility URL esistenti
(`originKeySha256`) prima di ogni persistenza — mai origine, hostname o URL
aggiuntivi, hash immutabile e mai esposto in API, log o report; il replay
idempotente conserva la stessa origine. La migrazione forward-only 009 crea
`scan_origin_leases` (owner token, scadenza, `next_allowed_at`); le righe
storiche pre-009 non hanno lease e sono trattate come origine assente al
claim: la transizione è prudente e serializzata senza bloccare evoluzioni
future. Claim del job e acquisizione della origin lease avvengono nella stessa
transazione: un solo owner attivo per origine tra worker, processi e pool; se
la prima origine in coda è occupata il worker passa al job successivo di
un'altra origine (batch limitato, nessuno starvation né loop aggressivo) e
origini diverse procedono in parallelo. Il rinnovo heartbeat aggiorna job e
origin lease atomicamente; la perdita di una delle due ownership interrompe
immediatamente l'esecuzione senza persistere nulla. La finalizzazione
terminale e il rilascio della origin lease (con cooldown applicato sul clock
PostgreSQL) sono una sola transazione; dopo un crash la lease è recuperabile
solo alla scadenza, un token stale non può rinnovare, rilasciare o
finalizzare, e lo shutdown con un job running conserva la lease fino alla
scadenza. Nessun advisory lock è mantenuto su connessioni dedicate durante la
scansione. In produzione la scansione di rete richiede il repository
PostgreSQL (mai fallback memory) e un heartbeat strettamente inferiore a
entrambe le durate di lease; la retention elimina solo origin lease
rilasciate e molto oltre il cooldown, mai lease attive o necessarie al
cooldown; i log portano soltanto eventi, codici e conteggi, mai l'origin
hash. L'adapter memory replica lo stesso comportamento osservabile con clock
iniettato, solo per test/sviluppo.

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

## Preview gratuita, entitlement e superfici complete

La preview è l'unico payload terminale di una lettura anonima o di un proprietario
senza entitlement: la route di stato non ha un percorso che serializzi il report
memorizzato, perché `scanStatusV1Schema` non ha un campo `report`. Il contenuto
completo esiste su una sola superficie, `GET /api/v1/scans/{id}/report`, con il
PDF che riusa lo stesso handler e ne restituisce identici i rifiuti. Il download
JSON e il prompt AI non hanno route proprie: derivano nel client dal payload già
sbloccato, quindi non sono raggiungibili senza la stessa decisione.

L'accesso è deciso una sola volta, in `authorizeReport`, dalla funzione pura
`decideReportAccess` su principal, proprietà ed entitlement; nessuna route
ricalcola la policy. Nel web `readFirst` prova prima l'account e poi la prova
anonima e ripete la lettura solo sul `not_found` non enumerabile: ogni altro
esito è definitivo, quindi una scansione raggiunta dall'account non ricade mai su
una prova più debole. Esiti HTTP: `401` quando serve una sessione account,
`402 / report_locked` quando l'entitlement manca, è scaduto o è revocato, il
medesimo `404 / scan_not_found` per scansione inesistente, non propria o non
ancora terminale; "non esiste" e "non è tuo" restano indistinguibili e nessuna
superficie enumera job altrui. Il `402` è minimale e identico nei tre casi: solo
codice, codice prodotto e prezzo canonico dal catalogo condiviso, senza fornitore,
URL di checkout, motivo o dati che distinguano l'assenza dalla scadenza o dalla
revoca. Prezzo, valuta e codice prodotto non sono mai letti da corpo, query o
header; con l'API disattivata ogni superficie risponde `404` come una route
assente.

L'entitlement è provider-neutral: conserva identificatori opachi, il codice
prodotto, una chiave provider minuscola e un riferimento di transazione, mai
email, carta, ricevuta o altri dati personali. L'entitlement di un altro account
non viene mai letto, perché la query usa solo l'account proprietario. Lo stato
`expired` è derivato dal clock PostgreSQL a ogni lettura e non è memorizzato.
Nessun endpoint pubblico può creare un entitlement, non esistono route di
amministrazione o debug, non esiste un bypass basato su `NODE_ENV` e non esiste un
endpoint che simuli il pagamento: l'unico ingresso di scrittura è
`grantReportEntitlement`, raggiungibile da codice interno attendibile o da un
futuro webhook dopo la verifica della propria firma.

La preview è costruita sul server e il report completo non viaggia mai accanto a
essa. I dati completi non raggiungono il browser, l'HTML, gli attributi, lo stato
React o il payload RSC, e non sono nascosti soltanto via CSS: ciò che non è nel
payload non può essere rivelato dalla pagina. Il download JSON e il prompt
partono dal payload pubblico ottenuto dalla route del report, non da anteprime
nascoste.

### Sfocatura grafica e redazione server

L'area bloccata della pagina non contiene dati reali, e la sfocatura è una
composizione, non una copia nascosta. L'unico confine è la redazione lato server:
la proiezione gratuita è l'oggetto chiuso descritto sopra, ed è l'unica cosa che
la route di stato consegna. Nella parte oscurata compaiono soltanto i nomi
generici delle sezioni del report (vocabolario di prodotto già pubblico),
descrizioni altrettanto generiche, i conteggi che la preview consente e barre
decorative senza testo, marcate `aria-hidden`; per chi usa uno screen reader una
frase in `sr-only` spiega che le sezioni sono bloccate e che nulla di esse è
presente nella pagina. Titoli e identificatori di regola, motivazioni, evidenze,
suggerimenti, fonti, dettagli tecnici, contenuto del prompt e payload completo non
hanno alcun percorso verso il DOM, gli attributi, lo stato o il CSS. La verifica
lo controlla come assenza: le stringhe che esistono solo nel report memorizzato
non compaiono nel markup della pagina, nemmeno nella versione stampata — dove le
barre decorative spariscono e restano l'etichetta e l'invito, quindi la stampa
non può produrre qualcosa che passi per il report completo.

Il dialogo di accesso non conserva nulla nel browser: indirizzo e codice restano
nei campi del form e nello stato del componente, mai in `localStorage`,
`sessionStorage`, cookie, URL o log, e la pagina non serializza l'indirizzo nel
markup. I rifiuti mostrati sono frasi italiane di un set chiuso: nessuna causa,
nessun fornitore, nessun host, nessun codice di stato, nessuno stack.

## Confine del pagamento: chi può concedere un entitlement

L'accesso al report completo si concede in un solo modo: una notifica Paddle con
firma verificata sul corpo grezzo, che nomina un tentativo di acquisto
memorizzato, la cui transazione corrisponde al prodotto e al prezzo configurati.
Tutto il resto è, per costruzione, incapace di farlo. La matrice seguente è la
regola di fiducia di questo incremento, e ogni riga è coperta da un test offline.

| Attore o evento                                                       | Può creare un entitlement? | Perché                                                                                                                                    |
| --------------------------------------------------------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Browser: apertura del checkout, callback JS di successo, redirect     | **No**                     | Gli eventi del client sono quattro fatti non fidati: chiudono uno stato o avviano una lettura, e il percorso di concessione non li riceve |
| Browser: URL di ritorno, parametro di query, transaction ID nel corpo | **No**                     | Il corpo della rotta di checkout è l'oggetto vuoto; la concessione legge la riga interna, mai un valore del client                        |
| Client HTTP non autenticato                                           | **No**                     | `POST …/checkout` risponde `401` prima di qualunque query; il webhook non ha sessioni ma richiede una firma valida                        |
| Account non proprietario della scansione                              | **No**                     | Proprietà risolta dal database (riga del tentativo e `scan_jobs`), risposta `404` non enumerabile                                         |
| Notifica Paddle con firma mancante, errata, malformata o scaduta      | **No**                     | Rifiuto prima del parsing; il pool non viene nemmeno aperto                                                                               |
| Notifica Paddle autentica ma duplicata                                | **No (una sola volta)**    | Chiave primaria `(provider, event_id)`: il replay restituisce l'esito già memorizzato                                                     |
| Notifica autentica che non corrisponde a un tentativo memorizzato     | **No**                     | Registrata come evento ignorato con codice sanitizzato; la transazione non è mai abbinata per posizione o importo                         |
| Tentativo `pending`, `creating`, `failed` o `expired`                 | **No**                     | Solo `ready` e `completed` possono portare una transazione memorizzata, ed è un invariante del database                                   |
| Errore PostgreSQL durante la concessione                              | **No**                     | La transazione scrive entitlement, stato dell'intento ed evento insieme: il rollback non lascia nulla                                     |
| Operatore con accesso al database                                     | Sì, deliberatamente        | La riconciliazione manuale è l'unica via per un tentativo ambiguo, ed è documentata in [runbook.md](runbook.md)                           |

L'endpoint di notifica non usa un IP allowlist e non ne ha bisogno: un allowlist
è un controllo di rete che non autentica il contenuto, mentre la firma HMAC
sull'esatto corpo binario autentica proprio ciò che viene elaborato. La
verifica confronta con `timingSafeEqual` **tutti** gli `h1` dell'header senza
uscita anticipata, perché durante una rotazione del segreto il fornitore firma
con i due segreti e un confronto che si fermasse al primo sarebbe una via per
misurare il tempo di risposta. La tolleranza temporale è di 5 secondi — quella
degli SDK ufficiali — e non è una variabile d'ambiente: un orologio che sbaglia
di più si corregge, non si compensa allargando la finestra.

Il segreto del webhook, la chiave API e il price ID vivono solo nel processo
server. Il modulo condiviso `shared/paddle.ts` è puro protocollo — schemi,
costanti ed espressioni regolari, nessun I/O e nessun `node:crypto` — perché è
importato anche da componenti client e nulla di ciò che contiene può mettere un
segreto o un calcolo di firma in un bundle del browser. `shared/checkout.ts`
espone alla pagina solo tre campi (`schemaVersion`, `provider`, `status`): nessuna
chiave, nessun prezzo, nessun host, nessun segreto raggiunge l'interfaccia, e un
test lo verifica per assenza sul valore serializzato.

Il **token client** è l'unica eccezione, ed è pubblicabile per definizione: non
ha privilegi sull'account, serve solo ad aprire nel browser una transazione che il
server ha già creato, e arriva soltanto nella risposta di `POST
/api/v1/scans/{scanId}/checkout`, cioè dopo che il chiamante ha autenticato ed è
risultato proprietario della scansione. Non compare in un log, non è restituito a
un chiamante anonimo, non è letto da una rotta non commerciale, non è confuso con
la chiave API (prefissi distinti, validati contro l'ambiente dichiarato) e non è
mai scritto in `localStorage`, `sessionStorage`, cookie applicativi o IndexedDB —
nessuna di queste memorie è usata dal percorso di pagamento, e i test lo
verificano contando le loro voci dopo un flusso completo. Il price ID non viene
inviato al browser in alcuna forma: il browser conosce solo il transaction ID, e
un transaction ID non sblocca nulla.

La pagina di scansione è anche l'unica superficie con una **Content Security
Policy** (`lib/csp.ts`), perché è l'unica che carica uno script di terze parti. La
policy è costruita come funzione pura, quindi è verificabile senza server, e
applicata da `src/proxy.ts` con matcher `/scans/:scanId`: nonce per richiesta su
`script-src` con `strict-dynamic`, nessun `unsafe-eval` in produzione,
`frame-ancestors 'none'`, `object-src 'none'`, e le sole origini Paddle
necessarie — host dello script, host del foglio di stile dell'ambiente, host del
frame del checkout e i due endpoint di connessione — senza alcun wildcard e senza
un `*.paddle.com`. Un deployment senza fornitore completo (entrambe le metà: server
e browser) riceve una policy che non nomina alcun host di pagamento, e una
configurazione sandbox non può raggiungere gli host live. Nessun'altra pagina
riceve una policy o un'origine aggiuntiva: la modifica non può indebolire una
pagina che non tocca. Le origini aggiunte e la loro ragione sono elencate nel
modulo, e la prima prova in Sandbox è ciò che trasforma quell'elenco in un elenco
verificato.

Ciò che una notifica lascia nel database è deliberatamente povero: sei fatti
dell'evento, lo stato di elaborazione e un codice di risultato. Il corpo non è
conservato da nessuna parte e non esiste una colonna che potrebbe contenerlo: nel
namespace del pagamento non entrano email, nome, indirizzo, dati fiscali, metodo
di pagamento, IP, custom data completa né messaggi di errore del fornitore. Lo
stesso vale per i log: una riga per tentativo e una per notifica, composte
soltanto da evento chiuso, esito chiuso, codice chiuso, ambiente, durata e
correlation ID, passate dall'unico redattore del deployment. Non esiste un campo
in cui una credenziale, una firma, un corpo, un indirizzo, un customer ID, un
transaction ID completo, un account, una scansione o una custom data potrebbero
arrivare, e il redattore è applicato comunque in uscita.

## Retention e cancellazione

Il comando di retention (`pnpm --filter @site-compliance/database retention`) è
un'operazione di manutenzione con opt-in esplicito e dry-run a soli conteggi:
elimina definitivamente le scansioni non acquistate dopo 7 giorni dal
completamento (`SCAN_RETENTION_UNPAID_REPORT_DAYS`, default 7; il vecchio nome
`SCAN_RETENTION_COMPLETED_DAYS` da 30 giorni è stato sostituito e non è più
letto), le scansioni `failed` secondo la propria policy invariata (7 giorni) e i
contatori quota oltre finestra più margine, mai job `queued|running`, migration
history o metadati. La cancellazione è hard delete: report e record di
idempotenza non sono recuperabili e le letture restituiscono 404; nessuna
archiviazione o legal hold. Batch `FOR UPDATE SKIP LOCKED` con ricontrollo di
stato e cutoff sul clock PostgreSQL nella stessa transazione; log limitati a
conteggi/durata/codici, mai job ID, URL, hash, cookie o report. Un entitlement
attivo protegge il report per il periodo acquistato, `granted_at` più
`SCAN_RETENTION_ENTITLEMENT_DAYS` (default 365, validato tra 1 e 3650); scaduto
vale il proprio `expires_at`; revocato vale la scadenza originariamente concessa
— mai sotto la finestra gratuita e mai una cancellazione retroattiva: revocare
non accorcia il periodo già acquistato. Un entitlement di un altro account o di
un'altra scansione non protegge nulla. `failed` resta a 7 giorni e
`queued|running` non sono mai candidati. Le righe di `report_entitlements` sono
eliminate nello stesso batch, prima delle scansioni, così le foreign key
`RESTRICT` non fanno fallire l'operazione; il dry-run resta a soli conteggi.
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

La proprietà della scansione è una decisione unica e centralizzata
(`canAccessScan` su un principal discriminato), non un confronto ripetuto nelle
route. Ogni diniego — job inesistente, ambito anonimo diverso, account diverso,
job posseduto letto da anonimo — è lo stesso `not_found`: nessuna superficie
distingue "non esiste" da "non è tuo" e nessuna enumera i job altrui. La claim di
una scansione anonima è idempotente e atomica, quindi nemmeno il replay rivela se
il job esisteva già ed è indistinguibile dal caso `not_found` per ogni input non
valido. Al contenuto completo si applica in più l'entitlement, con la stessa
decisione unica descritta in "Preview gratuita, entitlement e superfici
complete": le route non duplicano né la proprietà né la policy commerciale.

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

Account e identità esterne restano minimizzati: si persistono soltanto un
identificatore interno opaco e la coppia `(provider, subject)` necessaria a
risolvere un principal già verificato. L'autenticazione non cambia questa regola:
l'identità esterna è `(email-code, <id della libreria>)` e l'email resta confinata
nel namespace `auth_*`, mai in `scan_jobs`, report, log o metadati di pagamento.
L'unico metadato commerciale persistito è l'entitlement provider-neutral, che non
contiene l'indirizzo né altri dati personali.
Non si memorizzano password né profili Paddle, e nessuna tabella contiene token di
accesso di provider. Provider, subject e hash dell'ambito non compaiono in log,
errori pubblici, report o risposte HTTP: le porte restituiscono solo l'identificatore
interno e gli esiti strutturati. La risoluzione dell'identità è serializzata da un
advisory lock per identità; la claim è una singola UPDATE con predicato
`account_id IS NULL`, quindi a READ COMMITTED un solo account può associare un job
anche tra pool indipendenti. La migrazione `010_accounts.sql` è additiva e
forward-only: le righe storiche mantengono `account_id NULL` e non vengono
riscritte, e le foreign key sono `ON DELETE RESTRICT`, mai `CASCADE` o
`SET NULL`, così eliminare un account non trasferisce né cancella scansioni.

Il namespace dell'autenticazione (migrazione 011) è l'unico luogo che conserva
dati personali: l'indirizzo email in `auth_users.email` e il suo digest in
`auth_verifications`, più `ipAddress`/`userAgent` di sessione. Il codice OTP è
persistito solo come digest SHA-256 con confronto a tempo costante, non è mai
restituito da una route né scritto in un log, e il token di sessione esiste in
chiaro solo nel cookie `HttpOnly` (`SameSite=Lax`, `Path=/`, `Secure` e prefisso
`__Secure-` in produzione, mai in un corpo JSON). Nessuna foreign key collega il
namespace `auth_*` a `accounts`, `account_identities` o `scan_jobs`: eliminare una
credenziale revoca sessioni e identità del provider e non tocca la storia. Le
richieste e le verifiche di codice sono indistinguibili tra indirizzo nuovo,
esistente e invio fallito, i budget per destinatario e per origine usano digest con
la chiave segreta del deployment (nessun indirizzo in chiaro nei contatori) e ogni
riga di log passa da un unico punto di redazione. Un deployment multi-istanza dovrà
spostare i contatori su storage condiviso: oggi vivono nella memoria del processo.
Dettagli e minacce residue in [authentication.md](authentication.md).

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
