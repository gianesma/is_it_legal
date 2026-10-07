# Runbook operativo

Procedure concise per web, worker, PostgreSQL, migrazioni, retention e incidenti.
Regola generale: **ogni comando che modifica dati richiede target espliciti e verifica
preventiva** (dry-run o preflight). Nessun comando distruttivo generico è riportato qui.

## 1. Prima pubblicazione

1. Provisioning PostgreSQL gestito + rete privata + firewall egress (solo il worker esce).
2. Configurare i segreti nel gestore del provider; creare i file `.env` locali di
   `packages/database` (DATABASE_URL, DATABASE_SSL) e `apps/worker` (variabili worker)
   **mai** committati.
3. `pnpm production:preflight` sull'ambiente: correggere ogni `fail` prima di proseguire.
4. `pnpm db:migrate` (vedi §2).
5. Avviare web e worker (§3) e verificare i probe (§4).
6. Configurare lo schedulatore esterno della retention (§8).
7. Eseguire lo smoke produttivo controllato (§11), poi rimuovere le credenziali di smoke.

## 2. Applicazione delle migrazioni

- Comando: `pnpm db:migrate` (dalla root; costruisce il pacchetto e legge
  `packages/database/.env`). Test locale distruttivo solo su database dedicato:
  `pnpm db:migrate:test`.
- Le migrazioni sono **forward-only**: batch unico in transazione con advisory lock; ordine
  e checksum di `schema_migrations` sono verificati prima di applicare.
- Prima di ogni migrazione: `pnpm production:preflight` deve riportare `migrations=ok`
  (snapshot readiness coerente con i file pacchettizzati).
- Mai eseguire SQL a mano contro `schema_migrations` o le tabelle applicative come sostituto
  di una migrazione; ogni cambiamento di schema passa da una nuova migrazione numerata
  `NNN_nome.sql` aggiunta allo snapshot `MIGRATION_EXPECTATIONS`.

## 3. Avvio di web e worker

```powershell
# Web (porta 3000 di default; il provider decide la porta esposta)
pnpm --filter @site-compliance/web build
pnpm --filter @site-compliance/web start

# Worker daemon (da apps/worker/.env: WORKER_RUN_DAEMON=true, SCAN_REPOSITORY=postgresql,
# SCAN_NETWORK_ENABLED=true + etiquette completa — il preflight la verifica)
pnpm --filter @site-compliance/worker build
pnpm --filter @site-compliance/worker start
```

Senza gli opt-in il worker esegue solo il fixture offline ed esce: è il comportamento
atteso, non un errore.

## 4. Verifica di `/api/health/live` e `/api/health/ready`

```powershell
curl.exe -i http://localhost:3000/api/health/live   # atteso 200 {"status":"ok"} sempre
curl.exe -i http://localhost:3000/api/health/ready  # 200 pronto; 503 {"status":"unavailable"}
```

- Web con scan API disabilitata: ready senza toccare il database.
- Web con scan API abilitata: ready = configurazione valida + pool + `schema_migrations`
  completo con checksum (sola lettura, timeout 2 s, mai applica nulla).
- Worker con health server abilitato: stessi path su loopback; `ready` solo a daemon
  avviato. `unavailable` persistente ⇒ verificare i log (codici sanitizzati) e il preflight.

## 5. Arresto controllato

- Worker: inviare SIGTERM (o stop del runner). La readiness cala subito (`stopping`), i
  claim si fermano, la scansione attiva viene abortita e il pool chiuso; il job resta
  recuperabile alla scadenza delle lease. Non killare con SIGKILL se non necessario: equivale
  a un crash (§6 del documento deployment).
- Web: stop del runner; nessuno stato locale da preservare.
- Mai arrestare il database prima di web e worker.

## 6. Aggiornamento applicativo

1. `pnpm production:preflight` sulla build candidata.
2. Se ci sono nuove migrazioni: prima il backup è già coperto dall'infrastruttura, poi
   `pnpm db:migrate` (§2).
3. Riavvio worker (SIGTERM, attesa uscita, avvio nuova build), poi web.
4. Verifica probe (§4) e un job di controllo.
5. Rollback applicativo: redeploy della build precedente (mai migrazioni all'indietro).

## 7. Migrazione fallita

1. Non toccare nulla: il batch è in una transazione unica, quindi non esiste stato
   intermedio applicato.
2. Verificare `schema_migrations` (deve contenere solo le migrazioni completate in ordine) e
   i log di `db:migrate` (messaggio fisso sanitizzato).
3. Correggere la causa e pubblicare una **nuova** migrazione forward-only; mai modificare o
   cancellare una riga già applicata.
4. Rieseguire `pnpm db:migrate` dopo `pnpm production:preflight`.

## 8. Job bloccati e recupero tramite lease

- Un job `running` senza worker attivo non è bloccato: alla scadenza di `SCAN_LEASE_MS` torna
  reclamabile e alla scadenza di `SCAN_ORIGIN_LEASE_MS` l'origine si libera (cooldown
  `SCAN_ORIGIN_COOLDOWN_MS` dopo il rilascio).
- Non intervenire a mano sulle tabelle: attendere le scadenze o, se il recupero deve essere
  più rapido, ridurre le durate in configurazione (coerenti: heartbeat strettamente
  inferiore a entrambe — il preflight le verifica) e riavviare.
- Interventi manuali sui dati richiedono un target esplicito (job/origine) e verifica
  preventiva con query di sola lettura; restano fuori da questo runbook di default.

## 9. Esecuzione della retention

- **Prima sempre il dry-run**: `pnpm --filter @site-compliance/database retention` con
  `SCAN_RETENTION_DRY_RUN=true` e `SCAN_RETENTION_ENABLED=true` → solo conteggi aggregati.
- Poi l'esecuzione reale: `SCAN_RETENTION_ENABLED=true` con `SCAN_RETENTION_DRY_RUN=false`,
  nello stesso ambiente in cui si è verificato il dry-run.
- Esecuzione schedulata esternamente (cron/provider), mai più sweep concorrenti del
  necessario (sono comunque sicuri tra loro: `FOR UPDATE SKIP LOCKED`).
- La cancellazione è definitiva: report e record di idempotenza non sono recuperabili e le
  letture rispondono 404. Verificare i giorni configurati (7 per le scansioni non acquistate,
  7 failed, 365 per i report sbloccati, lease 30) prima di ogni esecuzione reale.

## 10. Backup e ripristino PostgreSQL (responsabilità infrastrutturale)

- Il codice non esegue backup: usare backup automatici e point-in-time recovery del provider.
- Prima della prima esecuzione reale della retention, eseguire un drill di restore e
  verificare un punto di ripristino precedente allo sweep.
- La retention è cancellazione definitiva: il backup è l'unica via di recupero.

## 11. Rotazione dei segreti

1. Generare la nuova credenziale nel gestore segreti del provider (ruota la password
   dell'utente applicativo PostgreSQL).
2. Aggiornare `DATABASE_URL` nel gestore (mai nei file committati).
3. Riavviare web e worker (SIGTERM) e verificare i probe (§4).
4. Eliminare la vecchia credenziale solo dopo la verifica.
5. Chiave API del fornitore email: la chiave è letta una volta, quando il runtime web
   viene composto, e non è mai scritta altrove. Creare la nuova chiave con i privilegi
   minimi, aggiornare `RESEND_API_KEY`, riavviare il web, verificare **un** invio
   controllato, poi revocare la vecchia. Una chiave sospetta si revoca per prima: da quel
   momento ogni invio fallisce con `auth_rejected` nel log, e l'accesso resta
   indisponibile finché la rotazione non è completa.

## 12. Incidente SSRF/egress

1. **Disabilitazione immediata della rete**: impostare `SCAN_NETWORK_ENABLED=false` e
   `WORKER_RUN_DAEMON=false`, riavviare il worker (SIGTERM). Le API restano attive solo se
   `SCAN_API_ENABLED=true`: per isolare tutto, portarla a `false` (le route rispondono 404).
2. Verificare i log (eventi e codici sanitizzati, mai URL/IP): i codici del trasporto
   indicano dove il controllo ha chiuso.
3. Isolare la destinazione coinvolta a livello di firewall (egress) come mitigazione
   aggiuntiva: il codice non sostituisce il firewall.
4. Analisi post-incidente; riattivare solo dopo verifica di configurazione e firewall, con
   `pnpm production:preflight` pulito.

## 13. Disabilitazione immediata di API o worker (gate esistenti)

| Obiettivo                       | Azione                                                                                                          | Effetto                                                                                                                                  |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Fermare l'API di scansione      | `SCAN_API_ENABLED=false` + riavvio web                                                                          | `POST/GET /api/v1/scans*` rispondono 404; readiness pronta senza pool. **Non** ferma il checkout: ha il proprio interruttore, riga sotto |
| Fermare ogni acquisto           | `SCAN_CHECKOUT_PROVIDER=none` + riavvio web                                                                     | checkout `503 checkout_not_configured`, webhook `404`; nessuna variabile Paddle letta, nessuna transazione possibile                     |
| Fermare il worker persistente   | `WORKER_RUN_DAEMON=false` (+ `SCAN_REPOSITORY=memory` per il solo fixture) + riavvio                            | il processo esegue il fixture offline ed esce, nessuna rete né porta                                                                     |
| Fermare la sola rete del worker | `SCAN_NETWORK_ENABLED=false` + riavvio                                                                          | il daemon rifiuta l'avvio senza rete (fail closed)                                                                                       |
| Fermare la retention            | `SCAN_RETENTION_ENABLED=false` (default)                                                                        | nessuna cancellazione                                                                                                                    |
| Fermare ogni invio di codici    | revocare la chiave presso il fornitore (il gate `AUTH_EMAIL_PROVIDER=none` è rifiutato all'avvio in produzione) | ogni consegna fallisce con `auth_rejected`; il servizio resta in piedi                                                                   |

## 14. Smoke test produttivo controllato

- Suite end-to-end opt-in (`pnpm smoke:e2e`): richiede `TEST_DATABASE_URL` che punta
  esclusivamente a `site_compliance_scanner_test` e `ALLOW_TEST_DATABASE_RESET=1`; il parser
  rifiuta qualsiasi altro database.
- In alternativa, verifica controllata sul solo worker locale con `one-shot`
  (`SCAN_ONE_SHOT=true`, `SCAN_NETWORK_ENABLED=true`, allowlist esatta in file separato non
  committato, limiti ristretti): rifiutato in produzione per design.
- Al termine: rimuovere le variabili di smoke dall'ambiente produttivo e verificare col
  preflight che l'area smoke torni a "non configurato".

## 15. Disservizio del fornitore email

1. Confermare dal log: `auth.email.delivery outcome:failed code:<codice>`. La riga non
   contiene né l'indirizzo né il codice, e non deve contenerli.
2. Leggere la classe: `unavailable` e `network_error` sono temporanei del fornitore o
   della rete; `auth_rejected` è la credenziale; `sender_rejected` è il dominio o il
   mittente; `rate_limited` è il tetto del fornitore; `malformed_reply` è una risposta che
   questo adapter non sa usare; `no_provider` significa che il processo sta girando con
   una configurazione che non invia.
3. **Non alzare i limiti del client** e non ritentare in ciclo: il cooldown per
   destinatario e il tetto per origine restano quelli configurati, e nessun ritentativo
   automatico esiste nel codice.
4. Il servizio resta in piedi: le richieste di codice continuano a rispondere `202`, il
   messaggio non arriva e l'utente vede il messaggio generico. Non è un degrado
   silenzioso: è la riga di log che lo dichiara.
5. Passare a `AUTH_EMAIL_PROVIDER=none` **non** è una via d'uscita in produzione: quel
   valore è rifiutato all'avvio e il web non ripartirebbe. Per fermare gli invii si revoca
   la chiave presso il fornitore (§13).
6. Al ripristino, verificare con un solo invio controllato verso una casella propria
   (procedura completa in [authentication.md](authentication.md), "Invio transazionale").

## 16. Attivazione del checkout Paddle (checklist)

Il codice è pronto; l'attivazione richiede dati che non esistono nel repository. In
ordine:

1. **Account Paddle Sandbox** (poi live): ambiente separato, host separato, chiavi separate.
2. **Prodotto una tantum** con prezzo EUR 8,90, senza ricorrenza — un prodotto, un prezzo,
   quantità 1. Il codice non crea prodotti né prezzi: nessun generatore, nessuna migrazione,
   nessuna chiamata di setup. Il catalogo del fornitore si crea a mano nella dashboard.
3. **Price ID** del prezzo (`pri_` + 26 caratteri): va in `PADDLE_PRICE_ID_FULL_REPORT`.
   Deve essere quello dell'ambiente dichiarato.
4. **Chiave API con privilegi minimi**: deve poter creare transazioni e nient'altro. Va in
   `PADDLE_API_KEY`; il prefisso (`pdl_sdbx_apikey_` / `pdl_live_apikey_`) deve corrispondere
   a `PADDLE_ENVIRONMENT`, altrimenti la configurazione è rifiutata all'avvio.
5. **Notification destination** verso `https://<host>/api/v1/webhooks/paddle`, con i
   `transaction.*` abilitati. Il segreto mostrato alla creazione va in
   `PADDLE_WEBHOOK_SECRET`.
6. **Token client** dell'ambiente (dashboard → Developer Tools → Authentication →
   Client-side tokens; in alcune versioni della dashboard: My account → Settings →
   Authentication).
   Va in `PADDLE_CLIENT_TOKEN`: `test_…` in Sandbox, `live_…` in live, coerente con
   `PADDLE_ENVIRONMENT`, altrimenti la configurazione è rifiutata all'avvio. È
   pubblicabile — il browser lo riceve per aprire la transazione già creata — ma va
   trattato come gli altri valori: nel secret manager, mai nei log, mai in un
   `.env` committato.
7. `SCAN_CHECKOUT_PROVIDER=paddle` e riavvio del web. Verificare con
   `pnpm production:preflight` che la configurazione sia completa e coerente. Se il
   token client manca, la configurazione resta valida ma la capability è
   `server_only`: il pulsante non diventa premibile.
8. **Prima prova end-to-end, solo in Sandbox.** Con la configurazione completa: aprire
   una scansione propria, premere `Continua al pagamento`, verificare che l'overlay
   Paddle si apra in italiano con l'importo €8,90 una tantum, pagare con una carta di
   test, e attendere la schermata di sblocco. Poi controllare nel log la riga
   `checkout.webhook outcome:granted` e l'entitlement attivo. Le due prove che contano
   e che nessun test offline può dare: (a) il report si sblocca **dopo** la notifica,
   non al gesto nel browser; (b) la CSP non blocca né lo script del fornitore né il
   frame del checkout — se il browser li rifiuta, l'overlay non si apre e la pagina
   dice che il pagamento non è disponibile, quindi la prima cosa da guardare è la
   console, non il codice. Un tentativo ambiguo si riconcilia come in §17.

**Se la notifica tarda**: dopo un pagamento completato la pagina interroga il proprio
server per un minuto, poi mostra "Il pagamento è stato ricevuto, ma lo sblocco richiede
più tempo del previsto. Aggiorna lo stato tra qualche istante." con il comando
`Aggiorna stato`. Non è un errore di pagamento e non va chiesto di pagare di nuovo.
In ordine: 1) verificare nel log la notifica `transaction.completed` — se manca,
controllare la notification destination in Paddle (URL, eventi abilitati, segreto);
se c'è ma la firma non è valida, verificare `PADDLE_WEBHOOK_SECRET`; se la firma è
valida e l'esito è `ignored`, il tentativo non era `ready` o il prodotto non
corrisponde. 2) Se nessuna notifica è arrivata e la transazione risulta pagata nella
dashboard, riconciliare a mano come in §17. 3) L'utente non deve rifare il pagamento:
l'entitlement, quando la notifica arriva, si attiva sullo stesso intento, e
`Aggiorna stato` (o un ricaricamento della pagina) è sufficiente.

**Rimborsi e portale cliente** non sono implementati: si gestiscono dalla dashboard
Paddle, e un rimborso non revoca l'entitlement (limite dichiarato, non un'omissione).

## 17. Tentativi di acquisto ambigui e riconciliazione manuale

Un tentativo `failed` con `error_code = 'ambiguous_creation'` significa che la chiamata al
fornitore è partita e la risposta non è arrivata, è arrivata illeggibile o è arrivata come
errore del fornitore: **una transazione può esistere**. Il codice non ritenta e non concede
nulla; la riga resta in quello stato e ogni nuovo checkout della stessa scansione risponde
"checkout temporaneamente non disponibile" finché un operatore non interviene.

1. **Accertare il fatto nella dashboard Paddle** (Sandbox o live, in base a
   `PADDLE_ENVIRONMENT`): cercare le transazioni dell'account per il prodotto configurato,
   create nell'intorno della finestra del tentativo, e leggere la loro custom data (contiene
   solo la versione dello schema e l'id opaco dell'intento).
2. **Se la transazione esiste**: il pagamento è avvenuto o è in corso. Verificare che
   corrisponda al price ID configurato, quantità 1, non ricorrente e valuta EUR. Portare
   l'intento a `ready` con l'identificatore della transazione, in **tre passi**: il trigger
   ammette solo transizioni adiacenti, e da `failed` l'unica uscita è `expired`, quindi non
   esiste un `UPDATE` singolo che arrivi a `ready`.
   ```sql
   -- Solo dopo aver visto la transazione nella dashboard. Sostituire i valori fra <...>.
   -- 1. Chiudere l'ambiguità: l'unica transizione ammessa da failed, che azzera anche il codice.
   UPDATE checkout_intents
      SET status = 'expired', error_code = NULL, updated_at = clock_timestamp()
    WHERE id = '<id intento>' AND status = 'failed'
      AND error_code = 'ambiguous_creation';
   -- 2. Riaprire l'intento (expired -> creating).
   UPDATE checkout_intents
      SET status = 'creating', updated_at = clock_timestamp()
    WHERE id = '<id intento>' AND status = 'expired';
   -- 3. Scrivere la transazione: si scrive una volta sola, partendo da NULL.
   UPDATE checkout_intents
      SET status = 'ready', provider_transaction_id = '<txn_...>',
          updated_at = clock_timestamp()
    WHERE id = '<id intento>' AND status = 'creating'
      AND provider_transaction_id IS NULL;
   ```
   Ogni passo deve riportare una riga aggiornata: se una non ne tocca nessuna, lo stato non
   era quello atteso e l'operazione va interrotta e riletta, mai forzata. Da `ready` la
   concessione avviene per la via normale: la notifica firmata del fornitore (che nel
   frattempo è già stata ritentata) trova l'intento `ready` e concede. Se la notifica non
   arriva, l'entitlement si crea dal servizio interno — `provider = 'paddle'`,
   `external_reference` = transaction ID, account e scansione **letti dall'intento** — e non
   scrivendo una riga a mano.
3. **Se la transazione non esiste**: chiudere il tentativo, così l'account può riprovare.
   Basta il passo 1 qui sopra. Il prossimo checkout riusa la stessa riga; un nuovo tentativo
   è sicuro perché nulla è stato creato.
4. **Mai**: rilanciare la creazione dall'applicazione, concedere un entitlement sulla sola
   presenza di un transaction ID, o lasciare la riga ambigua "in attesa" sperando in un
   ritentativo automatico — non esiste, ed è deliberato.
5. Verificare nel log che la riga di esito sia quella attesa
   (`checkout.intent outcome:ambiguous code:ambiguous_creation`): il log non contiene
   identificatori di transazione, account o scansione, quindi l'id dell'intento è ciò che
   va cercato nel database, non nel log.

Un tentativo `failed` con `error_code = 'provider_rejected'` è diverso e più semplice: il
fornitore ha rifiutato la richiesta (credenziale, payload o permessi), **nulla è stato
creato**, e il codice stesso riusa la riga al prossimo checkout senza intervento. Se il
rifiuto si ripete, la causa è la configurazione: leggere `checkout.intent
outcome:rejected code:provider_rejected` e verificare chiave, price ID e privilegi della
chiave con il preflight.
