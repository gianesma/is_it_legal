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
allo scanner. Non esistono ancora entitlement né metadati di pagamento: nessuna
tabella, nessuna colonna e nessuna route li riguarda.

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
o nei metadati di pagamento (che in questo incremento non esistono). Nessun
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
| `AUTH_EMAIL_PROVIDER`                | —         | `capture` è l'unico valore; rifiutato in prod   |

Con `AUTH_ENABLED=true` la validazione avviene **prima** di aprire pool, socket o
sender: segreto mancante, troppo corto o monotono, origine mancante, non HTTPS in
produzione (quindi anche `http://` in produzione è respinto), provider mancante o
`capture` in produzione, origine con wildcard, schema non HTTP/HTTPS o con
percorso sono tutti errori immediati. In produzione, quindi, l'autenticazione non
può essere abilitata senza un sender reale: l'adapter catturante non è
raggiungibile.

## Porta di invio

`AuthenticationEmailSender.sendAuthenticationCode({ recipient, code, expiresAt,
idempotencyKey })` è l'unica dipendenza del flusso verso l'esterno. Questo
incremento implementa **solo** l'adapter catturante, che conserva una copia in
memoria e non invia nulla: è disponibile esclusivamente per iniezione nei test,
non è collegato ad alcuna route HTTP e non esiste una mailbox di debug
raggiungibile. `idempotencyKey` è un digest con la chiave segreta del deployment:
un provider futuro potrà deduplicare un ritentativo senza ricevere l'indirizzo in
chiaro in un identificatore. Nessun provider reale (Resend o altro) è
configurato, e nessun invio reale avviene in alcun test.

## Limiti e minacce residue

- **Sender assente**: senza un adapter reale l'autenticazione non è utilizzabile
  in produzione. È una decisione dichiarata di questo incremento, non una
  svista: la porta esiste, l'adapter no.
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
mappatura, 10 rifiuti di configurazione, HTTPS in produzione, nessun segreto
ecoato), `code-throttle.test.ts` (cooldown, tetto, chiavi isolate, mappa
limitata), `log.test.ts` (redazione di indirizzi, codici, token, cookie; una sola
riga strutturata per record), `auth-api.test.ts` (27 test sull'intero contratto
HTTP: indistinguibilità, expiry, tentativi esauriti, rotazione, concorrenza,
cookie, sessione scaduta e revocata, claim), `composition.test.ts` (404 con
autenticazione spenta e nessun pool/socket/sender, un solo runtime per processo,
503 generico, retry dopo un fallimento).

Suite con PostgreSQL reale
(`apps/web/src/integration/auth-postgres.test.ts`, opt-in): migrazione 011
applicata due volte con checksum dichiarati e storico invariato, due verifiche
concorrenti che producono una sola identità, una sola sessione e un solo account
interno, un solo codice vivo per indirizzo con digest e consumo, revoca della
sessione e riga scaduta, claim idempotente e non trasferibile, un solo pool
condiviso. La suite crea e distrugge uno schema isolato: non tocca oggetti
pubblici. Senza `TEST_DATABASE_URL` non parte.

Nessun test invia email, contatta un provider o esegue scansioni Internet. Il
test end-to-end (`pnpm smoke:e2e`) resta separato e non è stato eseguito in
questo incremento.
