# Sicurezza del futuro scanner

## Confine attualmente implementato

`publicHttpUrlSchema` / `parsePublicHttpUrl` accettano HTTP(S) assoluto, al massimo
2048 caratteri, senza credenziali, controlli, spazi o backslash. Questa base restringe
anche le porte a 80 e 443. WHATWG URL canonicalizza gli IP prima della classificazione;
i test includono IPv4 decimale, ottale, esadecimale e abbreviato.

Sono bloccati nomi locali/riservati e IP non unicast pubblici: loopback, privati,
link-local, metadata, multicast, documentazione e reti speciali classificate da
ipaddr.js. Per IPv6 si accetta solo unicast globale nativo in 2000::/3; mapped e
meccanismi di transizione sono esclusi. Frammenti rimossi, hostname normalizzato.
Un dominio apparentemente pubblico può ancora risolvere a indirizzi pericolosi.

`validateDestination` riceve un resolver iniettato, richiede risposte non vuote e
rifiuta l'intera destinazione se anche un solo indirizzo A/AAAA non è pubblico.
Gli errori DNS interrompono il controllo. `validateRedirect` risolve Location,
ricontrolla URL e DNS a ogni salto (anche stesso host) e impone il massimo di redirect.
Non esiste un resolver reale, né alcuna funzione che apra connessioni.

Questi controlli sono preflight, NON una protezione SSRF completa. Il ritorno di una
URL o lista di IP non autorizza un `fetch` successivo con risoluzione DNS autonoma.
L'interfaccia web non invia URL; il worker non scarica nulla.

## Requisiti obbligatori prima della rete

1. Adapter unico per HTTP/browser e DNS, isolato dal servizio web. Disabilitare
   redirect automatici; verificare ogni Location e tutte le risposte DNS A/AAAA,
   anche dopo CNAME e su ogni nuova connessione. Fallire in modo chiuso.
2. Vincolare il socket all'IP validato e verificare l'indirizzo remoto effettivo;
   conservare Host e SNI originali e verifica TLS. Impedire cambi di destinazione
   tra controllo DNS e connessione (rebinding/TOCTOU). Nessuna proxy configuration
   ereditata dall'ambiente senza una policy esplicita.
3. Imporre isolamento egress/firewall: nessun accesso a rete interna, servizi
   locali, control plane e metadata cloud, incluse destinazioni speciali del provider
   (es. Azure 168.63.129.16). Bloccare protocolli non HTTP(S), porte extra e tunnel.
4. Applicare il controllo a TUTTE le richieste: script, immagini, iframe, CSS,
   navigazioni, redirect client, service worker e chiamate browser. Negare canali
   non mediati come WebSocket, WebRTC, download e accesso a file locali.
5. Imporre budget sullo stream prima del buffering e sui byte dopo decompressione;
   abortire anche DNS/TLS/body lenti, pagine infinite e decompression bomb. Un solo
   AbortSignal deve propagare cancellazione e deadline fino al trasporto.
6. Contesti anonimi isolati per scansione e scenario: nessuna autenticazione,
   credenziale, sessione dell'utente o token. Non compilare/inviare moduli. Policy
   di default GET/HEAD; vietare metodi mutanti e interazioni salvo una futura policy
   circoscritta al consenso. Gestire cookie di sito solo nel contesto isolato.
7. Coda con deduplicazione/idempotenza, limiti globali e per origine, quote per utente,
   rate limiting, backoff e rispetto di Retry-After. Gli input non controllano i budget.
8. Minimizzazione e redazione prima di log/persistenza: query string, cookie,
   identificatori e dati di moduli possono contenere dati personali. Definire TTL,
   accesso e rimozione degli artifact. Renderizzare i contenuti acquisiti come dati,
   mai HTML o istruzioni eseguibili.

## Budget proposti, non ancora applicati da un trasporto

| Limite                                 | Valore                      |
| -------------------------------------- | --------------------------- |
| Redirect                               | 5                           |
| Byte per risposta decompressa          | 2 MiB                       |
| Byte totali per scansione              | 10 MiB                      |
| Timeout singola richiesta              | 10 secondi                  |
| Deadline scansione                     | 60 secondi                  |
| Pagine                                 | 10                          |
| Richieste totali, incluse sottorisorse | 50                          |
| Richieste concorrenti per scansione    | 1                           |
| Concorrenza worker predefinita         | 2, configurabile da 1 a 4   |
| Richieste/minuto predefinite           | 10, configurabili da 1 a 60 |

Le costanti sono in scanner-core; gli ultimi due valori sono configurazione validata
del worker. Solo il limite dei redirect è applicato dalla funzione di preflight.
Nessun altro budget è considerato implementato senza adapter e test d'integrazione.

## Test e riferimenti

Vitest copre URL pericolosi, IP offuscati, IPv6, metadata, risposte DNS miste,
errori DNS, redirect e simulazione di rebinding tra preflight. I test sono offline:
non dimostrano pinning socket o isolamento egress, ancora da implementare.
Prima dell'attivazione aggiungere test con DNS/HTTP controllati, sottorisorse,
limiti stream/decompressione, timeout, rate limiter e cancellazione.

Riferimento tecnico: [OWASP SSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html),
in particolare validazione IP/DNS e gestione esplicita dei redirect.
