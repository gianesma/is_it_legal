# site-compliance-scanner

## Obiettivo e limiti

Piattaforma per audit tecnici informativi di siti pubblici. Separare sempre fatti
osservati, prove, valutazioni delle regole e suggerimenti. L'assenza di evidenze non
dimostra conformità. Non presentare risultati come consulenza, certificazione o
verdetto legale. Nome provvisorio centralizzato in `packages/shared/src/index.ts`.

Questa base non effettua scansioni reali. Non aggiungere autenticazione, pagamenti,
servizi AI, email, integrazioni esterne o credenziali senza un compito che li richieda.

## Struttura

- `apps/web`: Next.js App Router, pagina provvisoria e future API.
- `apps/worker`: processo Node separato; attualmente valida la configurazione ed esce.
- `packages/shared`: schemi Zod, tipi derivati, URL ed environment.
- `packages/scanner-core`: orchestrazione pura e controlli preliminari DNS/redirect.
- `packages/rules`: metadati versionati e valutazione; catalogo normativo vuoto.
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
sottorisorsa del browser. Nessun `fetch` diretto fuori dal futuro adapter protetto.
Imporre limiti a tempo, byte decompressi, pagine, richieste e redirect; concorrenza
e rate limiting anche globali/per origine. Non autenticarsi, compilare o inviare
moduli. Nessun traffico verso i siti dai test unitari.

## Istruzioni locali dell'ambiente corrente

Riferimento fornito dall'utente: `@C:\Users\gioes\.codex\RTK.md`.
In questo ambiente i comandi shell devono usare `rtk` (anche tramite percorso
assoluto se non è nel PATH). È una convenzione locale, non una dipendenza del progetto.
