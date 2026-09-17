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
e `assembleScanReport`. La porta `EvidenceCollector` non ha implementazione. Nessun
endpoint web riceve URL e nessuna coda collega la homepage al worker.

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
- Nessun client HTTP, browser automation, SDK AI o provider esterno in produzione.
- I selettori sono segnaposto; codici paese validati nel formato alpha-2, non ancora
  contro un catalogo ISO. I codici regionali richiedono un catalogo prima delle API.
- Nessuna mappatura automatica tra paese del gestore, mercato e legge applicabile.
- Il nome provvisorio di prodotto è una costante; i nomi dei workspace sono tecnici.

## Configurazione e verifica

Parser distinti per web, worker e database; nessuna credenziale nel client. Valori
di concorrenza e rate limiting sono validati ma non applicati, finché non esiste
un esecutore di rete. Il worker può partire senza un database.

La CI usa Node 22 e pnpm fissato in packageManager, installazione frozen,
Prettier, ESLint, typecheck, Vitest e build Next/worker. I test usano evidenze e
resolver sintetici: nessun sito pubblico è interrogato e nessun DB è necessario.
I limiti SSRF ancora da implementare sono elencati in [security.md](security.md).
