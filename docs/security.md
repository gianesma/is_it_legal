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
inclusa una lista di encoding, è rifiutato: non esiste decompressione. Non viene
accumulato il corpo né restituito un buffer. I byte si contano per chunk e il chunk
che fa superare il limite causa chiusura immediata. Il contatore può quindi eccedere
la soglia di un chunk già consegnato da Node, senza conservarlo o continuare la lettura.
Restano i piccoli buffer del parser/socket/OS, non un buffer applicativo del documento.
Anche Content-Length eccessivo su HEAD è rifiutato conservativamente.

La configurazione WORKER_CONCURRENCY e SCAN_REQUESTS_PER_MINUTE non costituisce
ancora un limiter globale/per origine: servono scheduler e contatori condivisi.
Non ricreare sessioni per aggirare i budget.

## Minimizzazione, errori ed evidenze

Allowlist conservabile: Strict-Transport-Security (solo presenza booleana) e
Content-Length (numero validato). Content-Encoding e Location sono letti soltanto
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
scan_limit_exceeded, concurrency_limit.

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
  In questa fase non esiste browser né parsing HTML.
- Coda, deduplicazione, retry controllati, leasing, backoff/Retry-After, rate
  limiting distribuito, controllo degli abusi e policy di conservazione dei dati.
- Nessuna autenticazione, compilazione o invio di form; non sono consentiti header
  arbitrari o cookie jar. Eventuali interazioni future col consenso vanno progettate
  separatamente. Verifica TLS non equivale a verifica completa OCSP/revoca o conformità.

## Verifica e riferimenti

I test non contattano Internet e non aprono listener localhost. Usano IO simulato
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

Riferimenti: [Node HTTP Agent](https://nodejs.org/docs/latest-v20.x/api/http.html#agentcreateconnectionoptions-callback),
[Node TLS](https://nodejs.org/docs/latest-v20.x/api/tls.html),
[OWASP SSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).
