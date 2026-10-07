# Autenticazione senza password e sessioni

Autenticazione tramite codice monouso via email, con sessioni revocabili lato
server, collegata all'account interno introdotto dalla migrazione 010. È
disabilitata per impostazione predefinita: con `AUTH_ENABLED` assente o `false`
non esiste alcuna route, nessun pool e nessun sender, e l'import o la build non
aprono connessioni.

## Decisione e perimetro

La libreria è **Better Auth 1.7.7**, fissata senza range nel `package.json` di
`apps/web` e nel lockfile, con il plugin ufficiale **Email OTP** e PostgreSQL
tramite il pool condiviso del progetto. Non è stato introdotto alcun ORM
(Prisma, Drizzle o altro): l'adapter della libreria avvolge il `Pool` già
esistente e non ne crea mai uno per richiesta. Nessuna migrazione viene applicata
a import, build o runtime, e il comando `migrate` della libreria non è mai stato
eseguito contro il database locale: lo schema è la migrazione 011, applicata dal
runner del progetto.

Verifica preliminare della versione fissata, come richiesto:

- Il codice OTP è persistito **solo come digest**: con `storeOTP: "hashed"` la
  riga contiene `"<SHA-256 base64url>:<tentativi>"` e il confronto è a tempo
  costante. La condizione di blocco prevista ("se l'OTP viene persistito in
  chiaro, fermarsi e documentare") **non si è verificata**.
- I token di sessione sono valori casuali opachi di 32 caratteri, perché la
  revoca lato server richiede che il server possa ritrovarli. È un limite
  dichiarato, non un blocco: vedi "Limiti e minacce residue".
- `onRequestRateLimit` della libreria è invocato soltanto dal router interno, che
  questa superficie non monta: il rate limit della libreria **non è operativo**
  qui. Il limite per origine è quindi implementato in questo progetto (vedi
  "Protezioni").

Questo incremento **non** contiene: Paddle, checkout o webhook, prezzi, crediti,
pacchetti o abbonamenti, paywall o oscuramento del report, invio reale tramite
Resend o altro provider, interfaccia grafica di login, modifiche al catalogo o
allo scanner. L'adapter Resend è arrivato con un incremento successivo (vedi
"Invio transazionale"): il codice esiste, ma **nessuna email reale è stata
inviata né verificata** in quel lavoro — mancano ancora dominio verificato,
chiave e mittente reali. All'epoca non esistevano entitlement né metadati di pagamento;
l'entitlement del report è arrivato con l'incremento successivo (migrazione 012,
descritta in [database.md](database.md)): è provider-neutral, non contiene
l'email e nessuna route di questo modulo lo legge o lo scrive. Il checkout Paddle
è arrivato più tardi ancora (vedi [product-scope.md](product-scope.md)) e non ha
toccato questo modulo: l'autenticazione resta l'unico modo di stabilire chi è il
chiamante, e nessuna route di pagamento legge un'identità da altrove.

## Architettura dell'identità

Tre livelli distinti, con responsabilità separate:

1. **Identità della libreria** — `auth_users.id`, generato dal provider e stabile.
   Vive solo nel namespace `auth_*` e non è mai la chiave di proprietà di una
   scansione.
2. **Identità provider-neutral** — la coppia `(provider, subject)` in
   `account_identities`, con `provider = "email-code"` e
   `subject = <auth_users.id>`. Non contiene attributi del provider: nessuna
   email, nessun nome, nessun token.
3. **Account interno** — `accounts.id`, opaco e generato dall'applicazione. È
   l'unico valore che compare in `scan_jobs.account_id` e l'unico che la claim
   usa.

Il collegamento avviene dopo la **prima verifica riuscita**: `verifyCode` apre la
sessione, legge l'identificatore della libreria dalla risposta e chiama
`application.resolveAccount({ provider: "email-code", subject })`. La risoluzione
è quella già esistente, provider-neutral, transazionale e idempotente: due
verifiche concorrenti della stessa identità si serializzano sull'advisory lock per
identità e producono **un solo** account interno. Una semplice richiesta di codice
**non** crea né l'utente della libreria né l'account interno: la libreria crea
l'utente al primo `signInEmailOTP` riuscito, e l'account viene risolto subito dopo.
L'indirizzo email non è mai una chiave di proprietà: cambiare indirizzo non
trasferisce nulla, e nessuna scansione è mai raggiungibile tramite l'email.

## Dati personali conservati

L'indirizzo email è un **dato personale conservato per autenticazione** e vive
solo in due posti:

- `auth_users.email`, con vincolo di unicità;
- `auth_verifications.identifier`, come `sign-in-otp-<email>`, per la durata del
  codice.

Non viene copiato in `scan_jobs`, nei report, nei log, nei PDF, nei download JSON
o nei metadati di pagamento: l'entitlement del report non contiene l'indirizzo.
Nessun
oggetto del namespace di autenticazione referenzia una scansione, e nessuna
foreign key raggiunge `accounts`, `account_identities` o `scan_jobs`: eliminare
una credenziale non cancella storia.

La versione fissata scrive inoltre in `auth_sessions` due attributi del client:
`ipAddress` e `userAgent`. L'indirizzo IP è valorizzato solo quando la richiesta
porta un unico header di inoltro valido (`x-forwarded-for`); in test e sviluppo è
`127.0.0.1`, altrimenti la colonna resta vuota. Sono dati conservati per
l'audit delle sessioni e non sono esposti da alcuna route. Un deployment che non
li voglia può disattivare l'IP con `advanced.ipAddress.disableIpTracking` nella
composizione.

Il codice OTP esiste in chiaro solo nel messaggio consegnato alla porta di invio:
non è mai restituito da una route, non è mai scritto in un log e non è
recuperabile dal database. Il token di sessione esiste in chiaro solo nel cookie
`HttpOnly` della risposta che apre la sessione.

## Ciclo di vita di codice, sessione e logout

1. **Richiesta** (`POST /api/v1/auth/code`): la route controlla origine e budget,
   normalizza l'indirizzo (trim + minuscolo), verifica il cooldown e il tetto per
   destinatario e delega alla libreria. La risposta è **sempre** lo stesso `202`
   con corpo `{apiVersion, disposition:"accepted"}` — per un indirizzo nuovo, per
   uno esistente e anche se l'invio fallisce.
2. **Generazione**: sei cifre, durata 600 s, massimo 5 tentativi, strategia
   `rotate` (ogni nuovo codice invalida il precedente), digest SHA-256 con
   contatore nella stessa riga.
3. **Verifica** (`POST /api/v1/auth/session`): il consumo avviene in transazione
   con lock in-process; un codice sbagliato, scaduto, già usato o oltre il budget
   produce **lo stesso** `invalid_code`. In caso di successo la libreria crea
   utente (se assente) e sessione, e la risposta contiene solo
   `{apiVersion, status:"authenticated"}` più il cookie.
4. **Cookie**: `HttpOnly`, `SameSite=Lax`, `Path=/`; `Secure` e prefisso
   `__Secure-` obbligatori quando l'origine pubblica è HTTPS (cioè sempre in
   produzione). Il token non compare mai in un corpo JSON. La rotazione della
   sessione è quella della libreria: un nuovo accesso apre una nuova riga, e
   l'identificatore di sessione non è mai accettato dal client.
5. **Lettura** (`GET /api/v1/auth/session`): risponde solo `authenticated` o
   `anonymous`, senza identità, senza email e senza cookie nuovi. Non richiede
   origine perché non muta nulla.
6. **Logout** (`DELETE /api/v1/auth/session`): la libreria **elimina la riga** di
   sessione e la risposta azzera il cookie (`Max-Age=0`). La cancellazione del
   cookie è solo l'effetto visibile: la revoca è lato server, e il token vecchio
   non vale più nulla anche se il browser continua a presentarlo.
7. **Scadenza e revoca**: la durata della sessione è assoluta (30 giorni per
   default) e l'uso non la prolunga (`updateAge = expiresIn`), quindi la scadenza
   è prevedibile e la fiducia si estende solo con un nuovo accesso. La cache del
   cookie è disattivata: ogni lettura consulta il database, così una revoca ha
   effetto immediato.

## Superficie HTTP pubblica

| Metodo | Percorso                   | Effetto                                      |
| ------ | -------------------------- | -------------------------------------------- |
| POST   | `/api/v1/auth/code`        | Richiede un codice; `202` generico           |
| POST   | `/api/v1/auth/session`     | Verifica il codice e apre la sessione        |
| GET    | `/api/v1/auth/session`     | Stato della sessione corrente                |
| DELETE | `/api/v1/auth/session`     | Logout con revoca lato server                |
| POST   | `/api/v1/scans/{id}/claim` | Riscatta una scansione anonima per l'account |

Il contratto è versionato in `shared/auth-api-v1.ts` (schemi Zod strict, codici di
problema chiusi, nessuna enumerazione di campi liberi). Tutte le risposte portano
`Cache-Control: no-store` e un `X-Correlation-Id` (eco di quello del client solo
se ben formato, altrimenti uno nuovo). Gli errori sono RFC 7807
`application/problem+json` con codice, titolo e dettaglio fissi; nessuna causa,
nessun nome di tabella, nessun dettaglio infrastrutturale. Con l'autenticazione
disattivata ogni percorso risponde `404` **senza corpo e senza content type**,
indistinguibile da una route inesistente.

Il `claim` richiede **contemporaneamente**: una sessione valida, la prova
dell'anonimo (il cookie di ambito client) e un `scanId` valido. Nessuno di questi
valori è accettato dal corpo della richiesta: `accountId`, email, provider e
subject non sono mai letti dal client, e il corpo è rifiutato se contiene chiavi
extra. Ambito sbagliato, scansione inesistente, scansione già di un altro account
e ripetizione da parte del proprietario condividono lo stesso esito.

### Il seam delle letture scansioni

Le superfici di scansione non importano direttamente questo modulo: il gate web
riceve un solo seam, `createAccountResolver` (`session-account.ts`), che risolve
una sessione verificata nell'account interno e risponde `null` — mai un errore —
quando l'autenticazione è disattivata, la composizione è indisponibile o la
sessione manca. Il resolver può soltanto restringere l'accesso: non crea account,
non concede entitlement e non sblocca report; una richiesta senza sessione resta
anonima. `readUserId` e `resolveAccountForUser` vivono nello stesso modulo, così
la verifica del codice e le letture usano un'unica implementazione, e email,
subject o token non attraversano mai questo confine. L'import è dinamico: con
l'autenticazione spenta il percorso di lettura non carica il grafo `auth_*`.

## Interfaccia di accesso e claim

La GUI di accesso è un dialogo dentro la pagina di scansione, mai una pagina
separata: chiudendolo la proiezione gratuita resta leggibile e il focus torna al
controllo che l'ha aperto. Due passi, un controllo ciascuno: l'indirizzo
(`autocomplete="email"`, etichetta reale, spiegazione dell'assenza di password e
dell'uso dell'indirizzo) e poi un solo campo curato per le sei cifre
(`inputmode="numeric"`, `autocomplete="one-time-code"`, `pattern`, `maxLength`).
Le due schermate sono elementi distinti — il campo del codice non riusa quello
dell'indirizzo — e il campo del codice nasce vuoto. Il testo non distingue un
indirizzo nuovo da uno esistente, e codice sbagliato, scaduto e già usato
producono la stessa frase. Il conto alla rovescia del reinvio è quello che il
server ha dichiarato con `Retry-After`; l'indirizzo resta correggibile.

Il dialogo è un modale vero: `aria-modal`, titolo etichettato, chiusura con
Escape e con un controllo dedicato, trappola del focus che cicla dentro il
pannello. Indirizzo e codice vivono nei campi del form e nello stato del
componente: niente `localStorage`, niente `sessionStorage`, niente URL, niente log,
e cadono con il documento. Le sottomissioni concorrenti sono impedite dallo stato
di caricamento, e la risposta del server è l'unica cosa che fa avanzare il flusso.

Dopo la verifica il flusso rilegge la sessione dal server, riscatta la scansione
anonima con la prova già posseduta — il corpo della richiesta è vuoto e non
contiene `accountId`, provider o subject — e poi rilegge la proiezione e il
report. Il claim parte una sola volta perché è un passo dello state machine, non
un insieme di flag: un re-render, un doppio clic o un ritorno sulla pagina non lo
ripetono, e la route è comunque idempotente. Se la sessione cade prima del
riscatto, la pagina torna al passo dell'indirizzo senza perdere la scansione.
Ogni rifiuto mostrato è una frase italiana del set chiuso: nessun fornitore,
nessun host, nessun codice di stato, nessuno stack.

## Protezioni

- **Origine**: ogni operazione che muta richiede un header `Origin` presente e
  incluso in `AUTH_PUBLIC_URL` + `AUTH_TRUSTED_ORIGINS`. Un'origine assente,
  forestiera o non dichiarata è `403`; i valori selvatici (`*`) sono rifiutati in
  configurazione, quindi l'elenco è sempre finito ed esplicito.
- **Budget per destinatario**: cooldown (60 s) e tetto per finestra (5/ora) su
  una chiave HMAC-SHA-256 con la chiave segreta del deployment. L'indirizzo non
  è mai la chiave memorizzata: nessun contatore conserva un valore leggibile.
- **Budget per origine**: un secondo limite indipendente, senza cooldown, sul
  tetto configurato per finestra, con la stessa tecnica di chiave non
  reversibile. Un'origine non può esaurire il budget di un'altra, e questo limite
  è distinto dalla quota delle scansioni: la quota gratuita non è mai l'unico
  limite dell'autenticazione.
- **Anti-enumerazione**: la richiesta di codice risponde allo stesso modo per un
  indirizzo nuovo e per uno esistente, e anche quando l'invio fallisce; la
  verifica risponde allo stesso modo per codice sbagliato, scaduto, già usato o
  oltre il budget; la claim non distingue "non esiste" da "non è tuo".
- **Monouso**: il codice è consumato in transazione con un lock in-process e la
  riga è eliminata; l'indice unico su `auth_verifications.identifier` rende
  impossibile avere due codici vivi per lo stesso indirizzo anche in caso di
  concorrenza tra processi.
- **Log**: ogni riga prodotta da questa superficie passa da un unico punto di
  redazione che rimuove indirizzi, codici numerici, token opachi, `Bearer` e
  cookie, e che non serializza mai un oggetto o uno stack. Vale anche per i log
  della libreria, che ricevono lo stesso logger.
- **Nessuna credenziale nelle risposte**: il corpo della verifica non contiene il
  token; la richiesta non contiene il codice; il `claim` non contiene
  l'identificativo dell'account.

## Configurazione

Solo `apps/web/.env.example` è aggiornato; nessun file `.env` reale viene letto,
modificato o stampato. Variabili e default:

| Variabile                            | Default   | Note                                            |
| ------------------------------------ | --------- | ----------------------------------------------- |
| `AUTH_ENABLED`                       | `false`   | Richiede opt-in esplicito                       |
| `AUTH_SECRET`                        | —         | ≥32 caratteri, ≥8 distinti; obbligatorio        |
| `AUTH_PUBLIC_URL`                    | —         | Origine assoluta, senza percorso; HTTPS in prod |
| `AUTH_TRUSTED_ORIGINS`               | vuoto     | Fino a 8 origini, mai `*`                       |
| `AUTH_SESSION_TTL_SECONDS`           | `2592000` | Durata assoluta della sessione                  |
| `AUTH_CODE_TTL_SECONDS`              | `600`     | Durata del codice                               |
| `AUTH_CODE_RESEND_COOLDOWN_SECONDS`  | `60`      | Intervallo minimo tra due invii                 |
| `AUTH_CODE_MAX_ATTEMPTS`             | `5`       | Tentativi per codice                            |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS`     | `60`      | Finestra del budget per origine                 |
| `AUTH_RATE_LIMIT_MAX_REQUESTS`       | `10`      | Tetto per origine nella finestra                |
| `AUTH_CODE_RECIPIENT_WINDOW_SECONDS` | `3600`    | Finestra del tetto per destinatario             |
| `AUTH_CODE_RECIPIENT_MAX_PER_WINDOW` | `5`       | Tetto per destinatario                          |
| `AUTH_EMAIL_PROVIDER`                | —         | `none` o `resend`; `none` rifiutato in prod     |
| `RESEND_API_KEY`                     | —         | Obbligatoria con `resend`; segreto, mai loggata |
| `AUTH_EMAIL_FROM`                    | —         | Obbligatoria con `resend`: `utente@dominio`     |

`AUTH_EMAIL_PROVIDER` è un insieme chiuso di due valori. `none` non compone alcun
adapter: nessun invio, nessuna chiave letta, ed è lo stato di uno sviluppo senza
casella di posta. `resend` seleziona l'adapter transazionale e richiede le due
variabili proprie. Un valore diverso — compreso `capture`, che era il nome
dell'adapter di test — è un errore di configurazione: l'adapter catturante non è
selezionabile da ambiente, in produzione come altrove, ed esiste solo per
iniezione nei test.

Con `AUTH_ENABLED=true` la validazione avviene **prima** di aprire pool, socket o
sender: segreto mancante, troppo corto o monotono, origine mancante, non HTTPS in
produzione (quindi anche `http://` in produzione è respinto), provider mancante,
provider che non consegna in produzione, chiave o mittente mancanti con
`resend`, mittente malformato (anche con un ritorno a capo, che non deve poter
chiudere l'header in cui viaggia), chiave non stampabile, origine con wildcard,
schema non HTTP/HTTPS o con percorso sono tutti errori immediati. In produzione,
quindi, l'autenticazione non può essere abilitata senza un provider reale: il
valore `none` è rifiutato lì.

`AUTH_EMAIL_REPLY_TO` non esiste: un indirizzo di risposta utile presuppone una
casella presidiata, che questo progetto non ha ancora. Aggiungerlo quando ci
sarà un posto dove leggere le risposte, non prima.

## Porta di invio

`AuthenticationEmailSender.sendAuthenticationCode({ recipient, code, expiresAt,
idempotencyKey })` è l'unica dipendenza del flusso verso l'esterno. Nessun tipo
del provider entra in questa interfaccia né in alcun livello sopra di essa: la
composizione è l'unico punto che conosce il nome del fornitore.

Tre adapter la implementano, e solo tre:

- **Resend** (`resend-email-sender.ts`), scelto da `AUTH_EMAIL_PROVIDER=resend`.
  Una richiesta POST all'endpoint fisso `https://api.resend.com/emails` con
  `fetch` nativo: nessun SDK, quindi nessuna dipendenza in più e nessun secondo
  stack HTTP. L'endpoint è una costante di modulo e non una variabile
  d'ambiente: una base URL configurabile renderebbe la chiave inviabile a un host
  arbitrario. I redirect sono rifiutati (`redirect: "error"`) per lo stesso
  motivo.
- **Catturante** (`createCapturingEmailSender`), che conserva una copia in
  memoria e non invia nulla. Esiste **solo** per iniezione nei test: non è un
  valore accettato dalla configurazione, non è collegato ad alcuna route e non
  esiste una mailbox di debug raggiungibile.
- **Vuoto** (`createUnavailableEmailSender`), che rifiuta ogni consegna con il
  codice `no_provider`. È ciò che riceve una configurazione con
  `AUTH_EMAIL_PROVIDER=none`: non un successo silenzioso, non un fallback.

`idempotencyKey` è un digest con la chiave segreta del deployment, derivato da
indirizzo e codice: identifica esattamente una emissione, è stabile se la stessa
emissione viene ritentata, cambia quando il server genera un codice nuovo, non
contiene l'indirizzo né il codice ed è lunga 64 caratteri — dentro il limite
documentato dal provider. Viaggia nell'header `Idempotency-Key` così com'è e non
è mai accettata dal client.

Il messaggio è deterministico e in italiano (`email-template.ts`): oggetto
`Il tuo codice di accesso`, testo e HTML con lo stesso contenuto semantico, il
codice leggibile, la scadenza in minuti e la frase "Se non hai richiesto questo
codice, ignora questa email". Nessun link, nessuna immagine, nessuna risorsa
remota, nessun CSS esterno, nessun dato della scansione, nessun identificatore di
account: l'indirizzo del destinatario non compare nel corpo. L'HTML è costruito
solo da stringhe controllate e ogni valore interpolato è sottoposto a escape.

Il timeout è una costante applicativa (4 secondi) passata come `AbortSignal`:
un terzo non decide quanto a lungo questo processo tiene aperta una richiesta.
Non c'è alcun ritentativo automatico: un secondo tentativo è una decisione del
chiamante, con la stessa chiave e lo stesso corpo, e un ciclo dentro l'adapter
moltiplicherebbe il disservizio di un fornitore per il numero di persone in
attesa di un codice.

La risposta è verificata nella forma minima: stato 200 e un oggetto JSON con un
identificatore non vuoto. L'identificatore viene convalidato e poi **scartato**:
la porta non restituisce nulla, quindi nessun chiamante può stamparlo o
conservarlo. Il payload del provider non viene mai persistito, e il corpo di un
rifiuto non viene letto come valore. Anche una risposta accettata è letta sotto
un tetto di byte, con la stessa forma usata per i corpi in ingresso: lunghezza
dichiarata verificata e flusso annullato appena supera il tetto, così un
fornitore che continua a parlare non fa crescere la memoria di questo processo.

Nessun invio reale è stato eseguito né verificato in questo incremento, e nessun
test contatta un provider.

## Invio transazionale

### Cosa riceve il fornitore

Accettando l'invio, l'indirizzo del destinatario, l'oggetto, il testo, l'HTML e i
metadati tecnici necessari alla consegna (origine della richiesta, orari, esito)
escono da questo processo e vanno al fornitore, che li tratta come responsabile
autonomo o sub-responsabile secondo il contratto. **Nessun dato della scansione**
viene inviato: né l'URL analizzato, né gli esiti, né identificatori di account o
di sessione. Il codice monouso è l'unico segreto che il messaggio contiene, ed è
l'unico che il fornitore vede.

Il fornitore va aggiunto all'inventario dei subprocessori **da completare prima
del lancio**: contratto di trattamento, luogo di conservazione, tempo di
ritenzione dei log del fornitore, procedura di notifica in caso di incidente.
Questo codice non dichiara alcuna conformità GDPR: la verifica è legale e
organizzativa, e nessuna riga di codice può sostituirla.

### Classificazione e log

Ogni tentativo produce **una** riga, con soli valori chiusi prodotti da questo
codice:

```
auth.email.delivery outcome:sent code:none duration:0.042s
```

I codici interni sono `timeout`, `auth_rejected` (credenziale rifiutata),
`rate_limited`, `invalid_payload`, `sender_rejected` (mittente o dominio
rifiutato), `unavailable` (errore temporaneo del fornitore), `malformed_reply`,
`conflict`, `network_error` e `no_provider`. Fuori da questi, un fallimento non
riconosciuto è riportato come `unavailable`.

La riga non contiene e non può contenere indirizzo, codice, oggetto, corpo,
chiave API, risposta del fornitore o chiave di idempotenza: sono campi che il tipo
non ammette, non valori filtrati a posteriori. La separazione è `:` e non `=`
perché la redazione sostituisce ogni coppia `nome=valore` con un valore lungo otto
caratteri o più: `log.test.ts` tiene ogni codice e un intervallo di durate contro
le due espressioni regolari che potrebbero toccarla.

Verso il client **nulla cambia**: un invio riuscito e uno fallito producono la
stessa risposta generica `202`, con lo stesso `Retry-After`, senza il nome del
fornitore, senza lo stato HTTP, senza il corpo della risposta e senza alcun
elemento che permetta di dedurre se un indirizzo esiste.

### Il mittente e il dominio

`AUTH_EMAIL_FROM` deve appartenere a un dominio **verificato** presso il
fornitore, nella forma esatta `utente@dominio`. Il nome visualizzato è rifiutato:
è testo libero che viaggerebbe in un header, e nulla qui lo richiede. Il runtime
non contiene alcun indirizzo di prova del fornitore e non ne usa uno come
fallback: senza un mittente valido la configurazione non viene accettata.

SPF e DKIM sono **attività esterne al codice**: i record si pubblicano sul DNS
del dominio, si attendono la propagazione e la verifica del fornitore. Senza
dominio verificato il fornitore rifiuta l'invio con 403, che questa
classificazione riporta come `sender_rejected`. Il codice non esegue e non deve
eseguire controlli DNS.

### Attivazione, in ordine (non eseguita in questo incremento)

1. Creare l'account sul fornitore.
2. Aggiungere il dominio.
3. Pubblicare i record DNS richiesti (SPF, DKIM; DMARC secondo la policy già in
   uso per il dominio).
4. Attendere lo stato "verificato" del dominio.
5. Creare una chiave API con i privilegi minimi disponibili, limitata
   all'invio.
6. Impostare `AUTH_EMAIL_FROM` su un indirizzo di quel dominio e
   `RESEND_API_KEY` con quella chiave; `AUTH_EMAIL_PROVIDER=resend`, poi verificare
   l'area `auth` di `pnpm production:preflight` (riferisce configurazione invalida,
   fornitore assente e invio inattivo senza stampare alcun valore).
7. Eseguire **un solo** invio controllato, verso una casella propria.
8. Verificare ricezione, resa del testo e dell'HTML, assenza di risorse remote e
   assenza di dati della scansione nel messaggio ricevuto.
9. Revocare immediatamente ogni credenziale di prova non più necessaria.

Fino al punto 8 compreso, l'autenticazione non è utilizzabile in produzione e
questo documento non la dichiara tale.

### Rotazione della chiave

La chiave è letta quando il runtime viene composto, una volta per processo, e non
è mai scritta altrove. Per ruotarla: creare la nuova chiave con gli stessi
privilegi minimi, aggiornare `RESEND_API_KEY`, far ripartire il processo,
verificare un invio, revocare la vecchia. Una chiave sospetta si revoca **prima**
di ogni altra cosa: da quel momento ogni invio fallisce con `auth_rejected`, che
è la classificazione che l'operatore legge nel log.

### Disservizio del fornitore

Con il fornitore irraggiungibile o in errore, il servizio resta in piedi e le
richieste di codice rispondono `202` come sempre: il messaggio semplicemente non
arriva, e l'utente vede il messaggio generico. Non si interviene sul codice né
sui limiti: il cooldown per destinatario e il tetto per origine restano quelli
configurati, e alzare i tentativi non farebbe arrivare più messaggi.

Passare a `AUTH_EMAIL_PROVIDER=none` durante un disservizio **non è una via
d'uscita**: in produzione quel valore è rifiutato all'avvio, quindi il processo non
ripartirebbe. È una scelta deliberata — meglio un servizio che non parte di uno in
cui nessuno può accedere — e va conosciuta prima del momento in cui serve.

## Limiti e minacce residue

- **Nessuna email reale verificata**: l'adapter esiste, è coperto da test offline
  e non ha mai inviato nulla. Dominio, chiave, mittente e resa reale del messaggio
  restano da verificare presso il fornitore; fino ad allora l'autenticazione non
  è utilizzabile in produzione.
- **Token di sessione memorizzato come valore opaco**: necessario alla revoca
  server-side. Un accesso in lettura al database permette di impersonare una
  sessione attiva fino alla scadenza. Mitigazioni: durata assoluta, revoca
  immediata, nessuna cache del cookie, nessuna esposizione del token.
- **Throttle in-process**: i budget per destinatario e per origine vivono nella
  memoria del processo. Con più processi il limite effettivo è moltiplicato per
  il numero di istanze, e un riavvio azzera i contatori. Nessun contatore è
  persistito, quindi nessun indirizzo è scritto da queste protezioni; un
  deployment multi-istanza dovrà spostare i contatori su uno storage condiviso.
- **Rate limit della libreria non montato**: `rateLimit` è configurato ma
  inoperante, perché il router della libreria non è esposto. È documentato nel
  codice perché nessuno lo consideri una protezione attiva.
- **Identificatori di verifica**: la libreria dichiara `verification.identifier`
  non unico; la migrazione 011 lo rende unico come deviazione dichiarata, perché
  il monouso lo richiede. Se una futura versione cambiasse la strategia di
  consumo, la migrazione va rivista insieme alla versione.
- **`ipAddress` e `userAgent` di sessione**: conservati dalla libreria (vedi
  "Dati personali conservati"). Nessuna route li espone; la disattivazione
  dell'IP è una singola opzione di composizione.
- **Nessun endpoint di elenco o revoca di altre sessioni**: si revoca la sessione
  corrente con il logout; la revoca di tutte le sessioni di un'identità è
  un'operazione manuale (vedi runbook).
- **Stato della composizione per processo**: il runtime è costruito una volta per
  processo e condiviso; con più istanze esistono più runtime e più pool, uno per
  processo, mai uno per richiesta.

## Runbook: revoca delle sessioni

Il logout revoca la sessione corrente. Per revocare tutte le sessioni di
un'identità (sospetto furto di token, richiesta dell'interessato, incidente):

```sql
-- Tutte le sessioni di un indirizzo: si passa dall'identità provider-neutral.
DELETE FROM auth_sessions
 WHERE "userId" IN (
   SELECT subject FROM account_identities
    WHERE provider = 'email-code'
      AND subject IN (SELECT id FROM auth_users WHERE lower(email) = lower($1))
 );
```

Per revocare tutto ciò che è aperto in una finestra:

```sql
DELETE FROM auth_sessions WHERE "expiresAt" > clock_timestamp() AND "createdAt" > $1;
```

Per sospendere una credenziale senza toccare la storia: eliminare la riga in
`auth_users` rimuove **solo** le sue sessioni e i suoi account provider
(`ON DELETE CASCADE` interno al namespace). Scansioni, proprietà e account
interno restano intatti: l'email potrà autenticarsi di nuovo e ritrovare lo stesso
account, oppure l'operatore potrà mappare l'identità su un nuovo account. Dopo
qualsiasi cancellazione, il cookie presentato dal browser non trova più righe e
vale come anonimo. Nessuna migrazione va applicata per revocare: la revoca è una
`DELETE`.

## Verifiche

Suite offline (`apps/web/src/lib/auth`): `config.test.ts` (default disattivato,
mappatura, 30 casi fra cui oltre venti rifiuti di configurazione: provider sconosciuto, chiave non
stampabile e mittente malformato o con ritorno a capo, HTTPS in produzione,
provider che non consegna rifiutato in produzione, nessun segreto ecoato),
`code-throttle.test.ts` (cooldown, tetto, chiavi isolate, mappa limitata),
`log.test.ts` (redazione di indirizzi, codici, token, cookie; una sola riga
strutturata per record; la riga di consegna integra per ogni codice e per ogni
durata), `auth-api.test.ts` (27 test sull'intero contratto HTTP:
indistinguibilità, expiry, tentativi esauriti, rotazione, concorrenza, cookie,
sessione scaduta e revocata, claim), `composition.test.ts` (404 con
autenticazione spenta e nessun pool/socket/sender, un solo runtime per processo,
503 generico, retry dopo un fallimento, classificazione e riga di consegna,
chiave di idempotenza derivata da indirizzo e codice, adapter catturante non
selezionabile da ambiente), `email-template.test.ts` (determinismo, equivalenza
semantica fra testo e HTML, nessuna risorsa remota o link, nessun dato della
scansione, escape, ingressi non validi rifiutati), `resend-email-sender.test.ts`
(endpoint fisso, header e corpo, chiave ripetuta identica, classificazione di
timeout, 400/401/403/409/422/429/5xx, risposta malformata o senza identificatore,
risposta senza fine abbandonata al tetto di byte, nessun ritentativo, nessun
valore nell'errore, nessuna scrittura su console),
`email-offline.test.ts` (import, composizione e rifiuto senza alcuna chiamata di
rete, con `fetch` globale avvelenato che registra i tentativi).

Suite con PostgreSQL reale
(`apps/web/src/integration/auth-postgres.test.ts`, opt-in): migrazione 011
applicata due volte con checksum dichiarati e storico invariato, due verifiche
concorrenti che producono una sola identità, una sola sessione e un solo account
interno, un solo codice vivo per indirizzo con digest e consumo, revoca della
sessione e riga scaduta, claim idempotente e non trasferibile, risoluzione
sessione → account usata dalle letture delle scansioni, un solo pool
condiviso. La suite crea e distrugge uno schema isolato: non tocca oggetti
pubblici. Senza `TEST_DATABASE_URL` non parte.

Nessun test invia email, contatta un provider o esegue scansioni Internet. Il
test end-to-end (`pnpm smoke:e2e`) resta separato e non è stato eseguito in
questo incremento.
