# Architettura

## Confini e dipendenze

| Modulo       | Responsabilità                                                    | Dipendenze interne   |
| ------------ | ----------------------------------------------------------------- | -------------------- |
| web          | Presentazione e future API; nessuna richiesta al sito inserito    | shared, ui           |
| worker       | Processo per la futura esecuzione asincrona                       | scanner-core, shared |
| scanner-core | Job, assemblaggio report, porta collector, preflight di sicurezza | shared, rules        |
| rules        | Valutazioni pure con applicabilità esplicita                      | shared               |
| database     | Porta repository destinata a PostgreSQL                           | shared               |
| shared       | Schemi e tipi di dominio, environment, policy URL                 | Nessuna              |
| ui           | Primitivi React essenziali                                        | Nessuna              |

Ogni workspace espone solo il proprio export pubblico. I pacchetti compilano ESM
e dichiarazioni TypeScript in `dist` con tsc. Gli import relativi usano `.js` per
funzionare nel worker Node compilato; Next.js usa la risoluzione Bundler. Turbo
compila `^build` prima di build, typecheck e test dipendenti. Non sono richiesti
alias TypeScript che funzionino solo nell'editor.

TypeScript strict e configurazione ESLint/Prettier comuni sono alla root.
Next usa App Router, componenti server e PostCSS per Tailwind 4; niente file di
configurazione Tailwind 3 o `next lint`. I soli componenti UI sono `Button` e `Field`.
Non sono caricati font, immagini o script remoti.

## Flusso futuro e stato attuale

Futuro: input validato → creazione job → coda → worker → raccolta evidenze tramite
adapter protetto → selezione/versionamento regole → valutazioni → report persistito.
Oggi sono implementati i contratti di questi confini, `createScanJob`, `evaluateRule`
e `assembleScanReport`. La porta `EvidenceCollector` ha ora un'implementazione
limitata al trasporto HTTP; nessun endpoint web riceve URL e nessuna coda collega
la homepage al worker.

Il worker carica l'eventuale `.env` locale con l'API Node, valida configurazione,
stampa limiti/stato senza URL o segreti ed esce. Non apre connessioni né timer.
`ScanRepository` specifica scritture atomiche e confronto dello stato atteso;
la gestione completa delle transizioni, idempotenza, leasing e retry sarà definita
insieme alla coda. Il confronto del solo stato non basta per leasing concorrenti:
aggiungere un token/versione nell'adapter prima di attivare più worker.

## Decisioni deliberate

- PostgreSQL è la destinazione prevista; nessun ORM, driver, schema o migrazione
  finché non sono noti access pattern e lifecycle dei job.
- Zod è una dipendenza runtime per validare input, report ed env e derivarne i tipi.
- ipaddr.js centralizza il parsing/classificazione IPv4/IPv6, evitando una policy
  basata solo su regex. Sono comunque obbligatori pinning ed egress isolation.
- HTTP/TLS/DNS usano esclusivamente moduli nativi Node, senza dipendenze aggiuntive.
  Nessun browser automation, SDK AI o provider esterno.
- I selettori sono segnaposto; codici paese validati nel formato alpha-2, non ancora
  contro un catalogo ISO. I codici regionali richiedono un catalogo prima delle API.
- Nessuna mappatura automatica tra paese del gestore, mercato e legge applicabile.
- Il nome provvisorio di prodotto è una costante; i nomi dei workspace sono tecnici.

## Configurazione e verifica

Parser distinti per web, worker e database; nessuna credenziale nel client. Valori
di concorrenza worker e rate limiting globale sono validati ma non applicati senza
coda/scheduler. Il trasporto applica invece i budget e la concorrenza della singola
sessione. Il worker può partire senza un database.

La CI usa Node 22 e pnpm fissato in packageManager, installazione frozen,
Prettier, ESLint, typecheck, Vitest e build Next/worker. I test usano evidenze e
resolver sintetici: nessun sito pubblico è interrogato e nessun DB è necessario.
I limiti SSRF ancora da implementare sono elencati in [security.md](security.md).

## Confine Node di rete

`src/transport/index.ts` è esposto solo come subpath `/transport` con condizione
`node` e `browser: null`. Non viene importato dal barrel principale, né dal web.
`contracts.ts` definisce SecureHttpUrl, SecureHttpRequest, SecureHttpResponse,
SecureHttpTransport, SecureTransportError e metadati filtrati. Nessun contratto
esistente in shared viene cambiato.

`engine.ts` orchestra policy, budget per sessione, redirect e consumo del corpo.
`native.ts` è l'unica implementazione che apre DNS/socket: Resolver resolve4/resolve6,
TCP verso IP letterale, verifica peer, eventuale TLS e nuovo Agent HTTP che
restituisce esclusivamente il socket già verificato. `control.ts` gestisce deadline,
cancellazione e confronto indirizzi. Non c'è una seconda risoluzione HTTP autonoma.

`ports.ts` descrive le dipendenze IO interne, non esportate dal package. I test
sostituiscono queste dipendenze oppure i moduli DNS/TCP/TLS, senza cambiare la policy
pubblica. Un ulteriore livello di test usa il parser HTTP reale su socket in memoria,
senza listener o porte locali. Le factory pubbliche non accettano override di rete.

`collector.ts` implementa EvidenceCollector senza salvare il corpo. La catena di hop
usa campi scalari `hop.N.*`, compatibili con ObservedEvidence.data; ID randomUUID,
collector `http-transport@1.0.0`, timestamp e metadati parziali in caso di errore.
L'indicatore `coverage: partial` riguarda l'audit complessivo; `data.partial`
distingue raccolta HTTP completata da interrotta. Un errore prima dell'avvio non
genera evidenze inventate. Nessuna regola di conformità viene applicata.

L'istanza di trasporto mantiene budget e deadline dall'inizio della prima richiesta.
Non deve essere condivisa tra job né ricreata per aggirare i limiti dello stesso job.
Il collector crea una sessione per invocazione. I socket sono chiusi a ogni hop,
anche dopo errori o cancellazione; non esiste un pool o una sessione autenticata.
