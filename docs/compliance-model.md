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
fonti normative e relative date di recupero. `Finding` riferisce la valutazione,
evitando di duplicare rischio/confidenza che potrebbero diventare incoerenti.
I suggerimenti non devono essere mescolati ai fatti o presentati come obblighi
normativi senza un fondamento verificato.

Rischio: `none_detected`, `low`, `medium`, `high`, `critical_review_required`.
Confidenza: `low`, `medium`, `high`. Nessun valore esprime legalità o illegalità.
`none_detected` riguarda esclusivamente il controllo supportato dalle prove,
non l'intero sito. Un rischio critico richiede sempre verifica umana.

Esiti: `no_concern_observed`, `potential_concern`, `inconclusive`, `not_applicable`.
Gli ultimi due hanno rischio `null`, non zero. L'inconcludenza richiede verifica
umana. Gli esiti con conclusioni richiedono almeno un riferimento a un'evidenza.

## Applicabilità, tempo e verifiche manuali

Il chiamante fornisce `applicable`, `not_applicable` o `unknown` a `evaluateRule`.
Il paese del gestore e i mercati non bastano a dedurre l'applicabilità: incertezza
e informazioni mancanti devono rimanere visibili. La decisione futura dovrà essere
motivata e tracciata nel report; attualmente non c'è un motore di giurisdizione.

`validFrom` e `validUntil` sono date UTC, con estremi inclusi. Sono valutate alla
data della scansione, non alla data odierna. Una versione fuori intervallo produce
inconcludenza per richiedere una versione corretta. I timestamp sono ISO 8601 UTC.
ID stabile e versione semantica `major.minor.patch`: una modifica a logica, ambito,
fonte o interpretazione richiede nuova versione, test e documentazione.

Modalità della regola: automatic, manual, hybrid. `method` della valutazione indica
il lavoro realmente eseguito. Per una regola manuale, il motore automatico restituisce
inconcludenza con metodo automatico: non simula un controllo umano. Una regola ibrida
mantiene la richiesta di revisione anche dopo il controllo tecnico.

Gli schemi controllano stati/timestamp, duplicati e integrità dei riferimenti nel
report. La validazione strutturale non dimostra la veridicità dei fatti o correttezza
giuridica dell'evaluator. Il catalogo di produzione è vuoto; i test sintetici hanno
fonti segnaposto e non devono essere esportati nel catalogo.

## Copertura e limiti

Un job `completed` indica la fine tecnica della raccolta prevista, non conformità.
Un job `partial` segnala limiti o raccolta incompleta. I report richiedono timestamp
di scansione e almeno una limitazione. Un errore terminale di job non diventa un
report positivo. Non esiste ancora un indicatore aggregato di rischio: definirlo
senza cancellare inconcludenza e copertura prima di mostrarlo agli utenti.
