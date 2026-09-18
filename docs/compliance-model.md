# Modello di conformità

Gli schemi Zod di `packages/shared/src/domain.ts` sono la fonte dei tipi TypeScript.
Ogni dato ricevuto da API, collector o persistence dovrà essere validato al confine.

| Contratto                   | Significato                                                                         |
| --------------------------- | ----------------------------------------------------------------------------------- |
| ScanRequest                 | URL normalizzato, paese operatore, mercati, contesto dichiarato opzionale           |
| ScanJob / ScanStatus        | Richiesta, identità, stato e timestamp del ciclo di scansione                       |
| ObservedEvidence            | Fatto osservato, dati tecnici minimizzati, URL, timestamp, collector/versione       |
| Jurisdiction / TargetMarket | Giurisdizione della regola e destinazione dichiarata del sito, distinte             |
| ComplianceRule              | ID/versione, giurisdizione, fonti, validità, modalità, evidenze necessarie e limiti |
| RuleEvaluation              | Applicazione di una versione precisa alle evidenze di una scansione                 |
| Finding                     | Interpretazione, suggerimenti e quesiti umani collegati a una valutazione           |
| RiskLevel / ConfidenceLevel | Rischio potenziale e solidità dell'interpretazione, separati                        |
| ScanReport                  | Snapshot di job, prove, regole, valutazioni, finding, limiti e avviso informativo   |

## Fatti, valutazioni e correzioni

`ObservedEvidence.observation` descrive ciò che il collector ha effettivamente visto.
`data` contiene solo scalari JSON minimizzati, non HTML o cookie completi.
Un artifact opzionale riferisce una prova conservata separatamente con hash SHA-256;
non è un URL arbitrario da scaricare e non esiste ancora uno storage adapter.

`RuleEvaluation` collega `evidenceIds`, `ruleId`, `ruleVersion`, giurisdizione e
`scanJobId`. Il report incorpora la definizione della regola usata, comprese le
fonti e relative date di recupero. Il nome storico `normativeSources` è mantenuto
per compatibilità: nel catalogo iniziale ogni fonte è esplicitamente marcata
`technical_reference`, non legge. `Finding` riferisce la valutazione,
evitando di duplicare rischio/confidenza che potrebbero diventare incoerenti.
I suggerimenti non devono essere mescolati ai fatti o presentati come obblighi
normativi senza un fondamento verificato.

Rischio: `none_detected`, `low`, `medium`, `high`, `critical_review_required`.
Confidenza: `low`, `medium`, `high`. Nessun valore esprime legalità o illegalità.
`none_detected` riguarda esclusivamente il controllo supportato dalle prove,
non l'intero sito. Un rischio critico richiede sempre verifica umana.

| Esito                    | Significato                                                                                | Rischio           |
| ------------------------ | ------------------------------------------------------------------------------------------ | ----------------- |
| `no_concern_observed`    | Controllo soddisfatto dalle prove disponibili, non conformità del sito                     | `none_detected`   |
| `potential_concern`      | Problema tecnico o raccomandazione sostenuti da prove                                      | Livello esplicito |
| `inconclusive`           | Evidenza mancante, incompleta, incoerente o collector non supportato                       | `null`            |
| `manual_review_required` | Applicabilità irrisolta, più osservazioni da selezionare o interpretazione umana richiesta | `null`            |
| `not_applicable`         | Esclusione per ambito/stato/data o precondizione tecnica                                   | `null`            |
| `technical_error`        | Errore del trasporto o valutatore che impedisce la valutazione                             | `null`            |

Inconcludenza, verifica manuale ed errore richiedono revisione. Un controllo con
conclusione richiede almeno un riferimento a un'evidenza esistente. Esito, rischio
e confidenza sono indipendenti: HSTS assente può avere rischio tecnico `low` e
confidenza `high` perché l'assenza è stata osservata chiaramente. Un errore TLS
produce `technical_error`, non un rischio inventato né un verdetto sul sito.

## Applicabilità, tempo e verifiche manuali

`resolveApplicability` riceve metadati, richiesta e timestamp della scansione.
Risoluzione in ordine: stato attivo, validità temporale, ambito globale o matching
geografico. Ogni decisione conserva ID/versione, stato, motivo stabile e spiegazione.
Gli ambiti geografici dichiarano `operator`, `target_market` oppure `either`;
la sede non viene confusa con i mercati. I test geografici usano regole sintetiche,
non attivate nel catalogo.

Il registro 1.0.0 centralizza UE27 e GB, con gruppo `EU`; GB non è nel gruppo UE.
Questo è supporto al matching, NON copertura delle leggi di quei paesi.
Riferimento per la composizione UE: [elenco ufficiale](https://european-union.europa.eu/principles-countries-history/eu-countries_en),
verificato il 18 settembre 2026. Paesi/regione fuori registro producono avvisi;
se rilevanti e non risolvibili, l'applicabilità è `unknown`, non un'esclusione certa.
Le baseline globali restano applicabili anche in presenza di tali avvisi.

`TargetMarket` ammette `{ kind: "worldwide" }`: seleziona tutte le regole attive,
valide e appartenenti ad ambiti interamente supportati, anche senza un match
specifico della sede. Non amplia il registro, non applica regole scadute e non
stabilisce obblighi mondiali. Un avviso di revisione per gli ordinamenti non coperti
rimane nel report anche quando tutti i controlli tecnici hanno esito positivo.

`validFrom` e `validUntil` sono date UTC, con estremi inclusi. Sono valutate alla
data di inizio scansione, non alla data odierna o di valutazione. Il catalogo traccia
come `not_applicable` le versioni inattive o fuori intervallo. I timestamp sono ISO 8601 UTC.
ID stabile e versione semantica `major.minor.patch`: una modifica a logica, ambito,
fonte o interpretazione richiede nuova versione, test e documentazione.

Modalità della regola: automatic, manual, hybrid. `method` della valutazione indica
il lavoro realmente eseguito. Per una regola manuale, il motore restituisce
`manual_review_required` con metodo automatico: non simula un controllo umano. Una regola ibrida
mantiene la richiesta di revisione anche dopo il controllo tecnico.

Gli schemi controllano stati/timestamp, duplicati e integrità dei riferimenti nel
report. La validazione strutturale non dimostra la veridicità dei fatti o correttezza
giuridica dell'evaluator. L'API di basso livello preesistente `evaluateRule` conserva
il comportamento originario (inconcludenza per manuale/fuori validità e applicabilità
fornita dal chiamante). Il percorso completo usa `evaluateCatalog`, che risolve e
traccia questi casi prima di chiamarla; non usare il primitivo come report completo.

## Catalogo tecnico 1.0.0

Ogni voce deriva dallo stesso `ComplianceRule`: `catalogRuleSchema` richiede anche
descrizione, categoria, stato, scope, dati richiesti, suggerimento e rischio
predefinito. Richiede fonti tecniche e funzione associata tramite `defineCatalog`.
Duplicati di ID (anche con versione diversa) e di ID/versione sono rifiutati: una
sola versione selezionata per ID in ciascun catalogo. Metadati e input validati sono
congelati; input originali del chiamante non vengono modificati.

| Regola, versione 1.0.0     | Fatto utilizzato                                                                           | Eventuale esito tecnico                                  |
| -------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| `transport.final-https`    | Schema URL finale di una risposta completata                                               | HTTP: possibile problema, rischio medium                 |
| `transport.tls-connection` | HTTPS completato dal collector verificante, protocollo TLS e date del certificato coerenti | Errore TLS: technical_error; dati mancanti: inconclusive |
| `transport.no-downgrade`   | Catena osservata `hop.N.*`                                                                 | HTTPS → HTTP: possibile problema, rischio high           |
| `transport.hsts-presence`  | Booleano di presenza sulla risposta HTTPS finale                                           | Assente: raccomandazione tecnica, rischio low            |

Riferimenti tecnici verificati: [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110.html)
(HTTPS, identità del server e redirect) e [RFC 6797](https://datatracker.ietf.org/doc/html/rfc6797)
(HSTS). Non sono citazioni legislative e non rendono obbligatoria ogni raccomandazione.
L'eventuale rilevanza di conformità richiede analisi separata: l'obbligo legale non
è determinato. Nessuna regola su cookie, banner, informative, moduli o dati aziendali
è attiva, perché mancano evidenze e verifiche dedicate.

Sono accettate solo osservazioni automatiche `http-transport@1.0.0`, con origine
richiesta corrispondente al job e catena coerente. Più osservazioni richiedono selezione
umana, non una scelta arbitraria. La validazione strutturale non autentica il collector:
queste API interne non devono accettare evidenze contraffatte da client pubblici.
Per esiti positivi serve una risposta completa. Un downgrade già effettivamente
osservato resta segnalato anche se il seguito fallisce. Non si confonde il target di
un redirect non raggiunto con una connessione effettuata. HSTS su HTTP non è valutato;
presenza HSTS non prova che il valore sia valido o efficace. TLS non include revoca,
audit crittografico completo né garanzie per altre pagine.

## Versionamento e riproducibilità

Il report 1.1.0 estende il formato 1.0.0, ancora leggibile, con `evaluationRun`:
versioni di catalogo, engine e registro geografico; regole considerate, applicate,
non applicabili e non determinabili; decisioni di applicabilità; riferimenti alle
evidenze effettivamente usate; timestamp e avvisi di copertura.
`appliedRules` indica le regole selezionate dall'applicabilità: può includere un
controllo poi `not_applicable` per precondizione tecnica (per esempio HSTS su HTTP).

Il catalogo iniziale è fissato dal manifest `packages/rules/publications/1.0.0.json`:
un test verifica SHA-256 dei sorgenti con newline normalizzate, includendo metadati,
valutatori, resolver, orchestrazione e contratti condivisi rilevanti. Cambiare anche
solo la semantica di una versione pubblicata deve fallire questo controllo.
Questo incremento crea la prima pubblicazione, non modifica versioni precedenti.
Dopo la pubblicazione non aggiornare il vecchio hash per accomodare cambiamenti:
creare nuove versioni di regola/catalogo/engine o registro dove pertinenti, conservare
implementazioni e manifest precedenti in snapshot versionati e aggiungere i relativi
test di replay. Il repository Git e la revisione proteggono la storia; l'hash non è
una firma contro modifiche intenzionali al lock. Oggi è disponibile una sola release.

A parità di job, evidenze, catalogo e timestamp il risultato è identico e ordinato
per ID, indipendentemente dall'ordine del catalogo in input. Non sono interrogati
clock impliciti, rete, database o AI. Eccezioni e riferimenti inventati di un evaluator
producono un errore tecnico con messaggio fisso, senza esporre dettagli interni.

## Copertura e limiti

Un job `completed` indica la fine tecnica della raccolta prevista, non conformità.
Un job `partial` segnala limiti o raccolta incompleta. I report richiedono timestamp
di scansione e almeno una limitazione. Un errore terminale di job non diventa un
report positivo. Il riepilogo mostra conteggi per tutti i sei esiti, rischio tecnico
massimo osservato (null se non determinato), `hasUndetermined` e `requiresHumanReview`.
Non è un punteggio. Anche con massimo `none_detected`, inconcludenza/errori/manuali
e avvisi geografici restano visibili. Le limitazioni generali dell'audit restano
sempre nel report, anche se non ci sono esiti non determinabili.
