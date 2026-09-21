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
  letture rispondono 404. Verificare i giorni configurati (30 completed/partial, 7 failed,
  lease 30) prima di ogni esecuzione reale.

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

| Obiettivo                       | Azione                                                                               | Effetto                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| Fermare l'API di scansione      | `SCAN_API_ENABLED=false` + riavvio web                                               | `POST/GET /api/v1/scans*` rispondono 404; readiness pronta senza pool |
| Fermare il worker persistente   | `WORKER_RUN_DAEMON=false` (+ `SCAN_REPOSITORY=memory` per il solo fixture) + riavvio | il processo esegue il fixture offline ed esce, nessuna rete né porta  |
| Fermare la sola rete del worker | `SCAN_NETWORK_ENABLED=false` + riavvio                                               | il daemon rifiuta l'avvio senza rete (fail closed)                    |
| Fermare la retention            | `SCAN_RETENTION_ENABLED=false` (default)                                             | nessuna cancellazione                                                 |

## 14. Smoke test produttivo controllato

- Suite end-to-end opt-in (`pnpm smoke:e2e`): richiede `TEST_DATABASE_URL` che punta
  esclusivamente a `site_compliance_scanner_test` e `ALLOW_TEST_DATABASE_RESET=1`; il parser
  rifiuta qualsiasi altro database.
- In alternativa, verifica controllata sul solo worker locale con `one-shot`
  (`SCAN_ONE_SHOT=true`, `SCAN_NETWORK_ENABLED=true`, allowlist esatta in file separato non
  committato, limiti ristretti): rifiutato in produzione per design.
- Al termine: rimuovere le variabili di smoke dall'ambiente produttivo e verificare col
  preflight che l'area smoke torni a "non configurato".
