# site-compliance-scanner

## Obiettivo e limiti

Piattaforma per audit tecnici informativi di siti pubblici. Separare sempre fatti
osservati, prove, valutazioni delle regole e suggerimenti. L'assenza di evidenze non
dimostra conformità. Non presentare risultati come consulenza, certificazione o
verdetto legale. Nome provvisorio centralizzato in `packages/shared/src/index.ts`.

Il trasporto HTTP reale è disponibile come libreria Node; homepage e avvio worker
non avviano scansioni. Non aggiungere autenticazione, pagamenti, servizi AI, email,
integrazioni esterne o credenziali senza un compito che li richieda.

## Struttura

- `apps/web`: Next.js App Router, pagina provvisoria e future API.
- `apps/worker`: processo Node separato; valida la configurazione, valuta una fixture locale ed esce.
- `packages/shared`: schemi Zod, tipi derivati, URL ed environment.
- `packages/scanner-core`: orchestrazione, trasporto HTTP Node protetto e collector di trasporto.
- `packages/rules`: catalogo tecnico versionato, applicabilità e valutazione pure; nessuna regola legale.
- `packages/database`: interfaccia repository destinata a PostgreSQL, senza adapter.
- `packages/ui`: componenti React essenziali.
- `docs`: ambito, architettura, modello di conformità e sicurezza.

## Convenzioni

TypeScript strict, ESM, `import type`, niente `any` e niente cast per aggirare errori.
Nei pacchetti Node usare estensioni `.js` negli import relativi TypeScript. Importare
altri workspace solo dal loro export pubblico `@site-compliance/*`, mai da `src`.
Validare input non fidati con Zod; derivare i tipi dagli schemi. Configurazione env
solo tramite parser condivisi e solo sul server. Non registrare valori segreti.
Non aggiungere dipendenze di produzione senza una motivazione concreta.
Aggiornare documentazione e test quando cambiano contratti, regole o sicurezza.
Una regola richiede ID, versione, giurisdizione, fonte e intervallo di validità.
Non modificare retroattivamente versioni già utilizzate nei report.

## MVP deterministico senza AI

Nessuna AI durante le scansioni: niente SDK/provider LLM, modelli locali, prompt,
embedding, database vettoriali, classificazioni AI o variabili env AI, neppure
tramite dipendenze indirette. I valutatori sono funzioni pure, senza rete, clock
implicito o casualità. Passare timestamp espliciti. Una futura analisi opzionale
separata richiederà una decisione architetturale; non predisporre codice vuoto.
Usare `evaluateCatalog` o `evaluateScanEvidence` per il percorso completo.
Il catalogo 1.0.0 contiene soltanto quattro baseline di trasporto. `worldwide`
espande gli ambiti supportati e conserva un avviso di revisione, non copertura mondiale.
Non nascondere esiti inconcludenti, manuali o errori nel riepilogo.
Il lock in `packages/rules/publications` vincola metadati, logica e contratti:
dopo la pubblicazione, nuove semantiche richiedono nuove versioni e snapshot
conservati, non l'aggiornamento del vecchio hash per far passare i test.

## Comandi dalla root

`pnpm install --frozen-lockfile`, `pnpm dev`, `pnpm build`, `pnpm lint`,
`pnpm typecheck`, `pnpm test`, `pnpm format`, `pnpm format:check`, `pnpm worker:check`.
Turbo compila le dipendenze prima dei controlli; non lanciare test dei singoli
workspace su un checkout pulito senza prima compilarne le dipendenze.
Non lasciare server attivi al termine, non fare deploy o commit senza richiesta.

## Sicurezza dello scanner

Leggere `docs/security.md` prima di aggiungere accesso di rete. Accettare solo URL
HTTP(S) pubblici, senza credenziali. Bloccare localhost, loopback, reti private,
link-local, metadata endpoint e indirizzi speciali. Validare tutte le risposte A/AAAA
e ogni redirect. Il controllo URL o DNS da solo non impedisce SSRF: servono IP
vincolato alla connessione, controllo del peer e isolamento egress, anche per ogni
sottorisorsa del futuro browser. Le richieste reali passano esclusivamente da
`@site-compliance/scanner-core/transport`: export Node-only, mai dal client o da
`apps/web`. Nessun `fetch` diretto. Non esportare porte di test o opzioni che
aggirino la policy. Una sessione di trasporto per scansione; non ricrearla per
azzerare i budget. Solo GET/HEAD, niente header arbitrari o credenziali.
Imporre limiti a tempo, byte decompressi, pagine, richieste e redirect; concorrenza
e rate limiting anche globali/per origine. Non autenticarsi, compilare o inviare
moduli. Nessun traffico verso i siti dai test unitari.

## Istruzioni locali dell'ambiente corrente

Riferimento fornito dall'utente: `@C:\Users\gioes\.codex\RTK.md`.
In questo ambiente i comandi shell devono usare `rtk` (anche tramite percorso
assoluto se non è nel PATH). È una convenzione locale, non una dipendenza del progetto.

## Trasporto ed evidenze

Il trasporto usa DNS A/AAAA esplicito, socket con IP vincolato e verifica del peer
prima di HTTP/TLS; Host, SNI e identità del certificato restano quelli originali.
Ogni redirect usa un nuovo socket e una nuova risoluzione. Non introdurre pool,
proxy automatici, decompressione o retry su IP alternativi senza riesame di sicurezza.
I budget DEFAULT_SCAN_LIMITS sono applicati per sessione. Quote globali e per origine,
concorrenza tra worker e isolamento egress restano responsabilità infrastrutturali.
Il codice non sostituisce firewall o isolamento di rete.

Il collector non salva HTML, cookie, header grezzi o dettagli completi dei certificati.
Conserva URL ridotti all'origine, presenza HSTS, stato, TLS, date e byte letti.
Non loggare input, errori nativi, socket o request object. Usare errori pubblici
a codice stabile: nessuna causa originale o stack. Anche i log infrastrutturali
devono rispettare la minimizzazione. Non avviare scansioni da argomenti CLI.
