# Modello di conformità

Gli schemi Zod di `packages/shared/src/domain.ts` e le specializzazioni in
`packages/shared/src/html.ts` sono la fonte dei tipi TypeScript.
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
e le nuove regole documentali usano lo stesso resolver.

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
è determinato. Questa release storica non contiene regole documentali; le prime
due condizioni documentali sono aggiunte dal catalogo 1.1.0 descritto sotto.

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
Il quarto incremento conserva questa prima pubblicazione senza modificarne il lock.
Dopo la pubblicazione non aggiornare il vecchio hash per accomodare cambiamenti:
creare nuove versioni di regola/catalogo/engine o registro dove pertinenti, conservare
implementazioni e manifest precedenti in snapshot versionati e aggiungere i relativi
test di replay. Il repository Git e la revisione proteggono la storia; l'hash non è
una firma contro modifiche intenzionali al lock. Sono disponibili cataloghi 1.0.0 e 1.1.0.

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

## Preview gratuita e stato commerciale

La proiezione gratuita di una scansione terminale (`reportPreviewSchema`) è un
riepilogo aggregato, non un secondo modello di conformità: messaggio e
limitazioni sono costanti canoniche, i conteggi sono quelli esclusivi per esito e
la loro somma è `totalChecks`, e nessun valore della proiezione deriva dal testo
del report o identifica una singola regola. Un conteggio o un rischio massimo non
diventano un punteggio di legalità: `no_concern_observed` in preview significa
soltanto che i controlli applicati non hanno prodotto rilievi, e la copertura
parziale prevale su ogni lettura positiva.

Il campo `commercial` (`"locked"` oppure `"unlocked"`) è uno stato di accesso,
non un esito: non modifica valutazioni, conteggi, rischio o limitazioni, e gli
stessi report restano identici con o senza entitlement attivo. La preview non è
un verdetto, una certificazione o una consulenza legale, e poterla leggere non
cambia il significato dei controlli che riassume. La policy di accesso e il
catalogo commerciale sono descritti in [product-scope.md](product-scope.md).

## Evidenze HTML statiche 1.0.0

### Selezione documentale multipagina

`buildSiteEvidenceIndex(evidence)`, esportata da `@site-compliance/scanner-core/html`,
organizza esclusivamente categorie già assegnate dal collector: privacy, cookie,
legal, terms e contact. È pura: nessuna rete, nuovo parsing, clock o classificazione.
La selezione non effettua valutazioni; il catalogo 1.1.0 ne usa il risultato una sola
volta per scansione. I contratti dell'indice sono condivisi, senza duplicazioni.

Priorità: candidato interno con pagina analizzata (complete prima di partial),
link interno non analizzato, link esterno. Pareggi per URL normalizzato/sanificato
e ID dell'evidenza. URL identici vengono riuniti, conservando tutti i riferimenti
ai link, pagine sorgenti, pagine raccolte e trasporti disponibili; tutti gli altri
candidati restano in alternatives. Non si deduce equivalenza fra URL diversi o
slash finali diversi. La redazione esistente viene riapplicata all'URL in uscita.
Le query redatte non permettono identità certa: riferimenti distinti restano separati
e non vengono associati automaticamente a contenuti raccolti.

`observed` indica almeno una pagina interna analizzata; `referenced_only` indica
candidati senza tale prova; `not_observed` indica assenza di candidati validi negli
input, non assenza del documento dal sito né violazione. `contentCollected` distingue
anche corpi raccolti ma non analizzabili. Una pagina promossa richiede fonte, prova
di trasporto, origine coerente, hash/byte del corpo e stato di analisi compatibile.
Missing reference e limiti restano nei motivi, senza inventare ID mancanti.
Input invalidi e ID duplicati sono ignorati con conteggio e limitazioni; mescolare
scansioni differenti è rifiutato. Nessun testo viene rianalizzato per riclassificare
candidati. Preferito significa soltanto migliore prova tecnica disponibile, senza
punteggi, confidenza aggiunta o giudizi legali.

`html-static@1.0.0` usa lo stesso ObservedEvidence, senza modificare lo schema
pubblicato né le regole. `data.recordType` discrimina payload scalari validati da
htmlEvidenceSchema. I report precedenti rimangono leggibili; il catalogo tecnico
resta disponibile come 1.0.0, con i medesimi significati. Il catalogo 1.1.0 aggiunge
soltanto le baseline documentali descritte sotto, senza cambiare il collector.

| Record            | Contenuto osservato                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| page              | URL richiesto/finale redatti, origine, stato HTTP, MIME/charset, byte, hash del corpo, titolo, lingua, errori e conteggi                         |
| link              | Pagina sorgente, URL sanificato, interno/esterno, testo/rel filtrati, eventuale categoria e termini corrispondenti, esclusione dalla navigazione |
| form              | Metodo dichiarato o default GET, action solo osservata, conteggi campi, password/file/hidden, snippet e link informativi vicini                  |
| field             | Tipo, nome generico ammesso, required, checkbox e associazione label esplicita/wrapping/ambigua/assente                                          |
| company_indicator | Indicatore esplicito IT/EN, posizione logica header/footer/main/body e valore non raccolto con contesto mascherato                               |
| resource          | Elemento script/iframe/img/link/source/video/audio, host e relazione; inline solo presenza, byte e hash                                          |
| scan              | Origine finale, pagine tentate/osservate, coda residua, troncamento e stato del percorso limitato                                                |

Ogni record eredita timestamp del clock iniettato, scanJobId, ID stabile e versione
del collector. Le pagine referenziano l'evidenza `http-transport@1.0.0` prodotta
nella stessa richiesta; link/form/risorse referenziano la pagina, campi il form.
`htmlCollectionEvidenceSchema` verifica questi riferimenti e i duplicati prima
del ritorno. La validazione dei vecchi report non viene retroattivamente modificata;
chi persisterà nuove raccolte dovrà applicare anche lo schema specializzato.

Gli stati di pagina sono distinti dagli esiti delle regole:

- complete: elaborazione statica prevista terminata senza limiti o errori rilevati;
- partial: HTML recuperato, limiti di parser/estrazione o altra limitazione esplicita;
- not_analyzable: MIME/charset non supportato, documento vuoto, status non 2xx,
  input di navigazione escluso o byte incoerenti;
- error: trasporto interrotto/rifiutato; hash e URL finale non vengono inventati.

Gli errori di dimensione prima del parsing hanno stato error; l'incoerenza del corpo
o il limite rilevati nel parser hanno stato partial. Ogni caso conserva un reason
stabile. Il summary può essere complete solo rispetto alla coda limitata e alla
policy adottata: la copertura generale EvidenceCollector rimane sempre partial.

"Documento candidato" significa corrispondenza deterministica di parole intere
italiane/inglesi nel testo dell'anchor o nel percorso URL: privacy, cookie, legal,
terms, contact. I termini corrispondenti sono conservati; query e contenuto semantico
non vengono usati per classificare. Un candidato esterno non viene letto; un
candidato interno non è necessariamente un'informativa né un documento corretto.
Questa euristica può avere falsi positivi/negativi, non è una valutazione normativa.

Gli indicatori societari sono corrispondenze testuali, non dati verificati né prove
di obbligatorietà. I conteggi si riferiscono alle coppie indicatore/nodo testuale
osservate, non a identificativi distinti. Checkbox/label mostrano associazioni DOM,
non consenso valido; più label o ID duplicati sono ambigui. I valori dei campi,
autofill e hidden non vengono salvati. Inline script: hash del testo del nodo dopo
normalizzazione del parser, codificato UTF-8, non necessariamente degli stessi byte
originali CRLF. L'hash del corpo pagina riguarda invece i byte HTTP completi letti.

Non sono osservabili con questo collector DOM creato da JS, comportamento del
consenso, richieste runtime, cookie effettivamente impostati, visibilità CSS,
completezza/correttezza delle informative, identità societaria verificata o effetti
dell'invio di un form. Non si analizzano CSS, srcset o contenuto di iframe esterni.
Per limiti puntuali e redazione consultare [security.md](security.md).

## Catalogo 1.1.0: reperibilità privacy, non adeguatezza giuridica

Quattro regole attive, tutte alla versione 1.0.0 e valide per scansioni dal
2026-09-19: `document.eu.privacy-discovery`, `document.gb.privacy-discovery`,
`document.eu.contact-privacy-access`, `document.gb.contact-privacy-access`.
La categoria `documentary_baseline` distingue questi controlli dalle quattro
baseline di trasporto, riutilizzate senza modifiche. Non esistono regole future
fittiziamente attive: cookie/banner, completezza delle informative e altri documenti
restano fuori dal catalogo.

UE27 e GB producono valutazioni distinte. Sede **oppure** mercato dichiarato devono
corrispondere al gruppo EU o al paese GB. `worldwide` espande solo questi ambiti;
ordinamenti non supportati restano irrisolti/manuali, mai applicati implicitamente.
Il matching geografico è una selezione di controlli, non una decisione sulla legge
applicabile al trattamento concreto.

Fonti ufficiali, consultate in fase di sviluppo e revisionate il **2026-09-19**:

- [Regolamento (UE) 2016/679, articoli 12 e 13](https://eur-lex.europa.eu/eli/reg/2016/679/oj):
  trasparenza, accessibilità dell'informazione e informazioni alla raccolta.
  Classificazione `regulation`; nessuna verifica integrale degli articoli.
- [ICO, Right to be informed](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/individual-rights/individual-rights/right-to-be-informed/):
  informazione sul trattamento e sulla raccolta. Classificazione `regulator_guidance`.
  La pagina avverte che è in revisione dopo il Data (Use and Access) Act:
  la data di revisione del catalogo non garantisce aggiornamento permanente.

Titolo, URL, riferimento, `kind`, `retrievedAt` e `reviewedOn` sono metadati del
catalogo. Non vengono scaricati a runtime. La fonte UE non è usata per GB.

| Evidenza privacy                                                               | Esito documentale                                                             |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Candidato interno analizzato completamente, con riferimenti coerenti           | `no_concern_observed`, solo reperibilità tecnica; contenuto non verificato    |
| Solo link interno o esterno                                                    | `manual_review_required`, riferimento conservato                              |
| Contenuto parziale/non analizzabile                                            | `inconclusive`                                                                |
| Nessun candidato, riepilogo della raccolta limitata completo e pagine complete | `potential_concern`, rischio low/confidenza low, solo nelle pagine analizzate |
| Nessun candidato, raccolta mancante/parziale/troncata o budget esaurito        | `inconclusive`, rischio null                                                  |
| Errore tecnico che impedisce la raccolta necessaria                            | `technical_error`, rischio null                                               |

La completezza richiede summary coerente, nessuna coda residua o troncamento,
conteggi dei record coerenti, pagine analizzate e prove di trasporto. Non si deduce
completezza dal solo stato del job: il collector mantiene copertura globale parziale
anche quando ha completato la propria coda limitata. `not_observed` significa solo
che il candidato non compare negli input; non prova assenza sul sito.

Per i moduli l'euristica richiede **sia** un campo identificativo (email, tel o
nome generico di campo testuale ammesso) **sia** textarea/campo message. Login con
password e ricerca sono esclusi; soli campi tecnici non attivano il controllo;
moduli ambigui richiedono revisione. Pagina, snippet, label o campi incompleti
producono inconcludenza. Nessun testo libero viene classificato semanticamente.

Si usano i link privacy presenti nell'indice e nella **stessa pagina** del modulo,
anche se non sono il candidato preferito globale. Non si inventa l'associazione
funzionale al form: la presenza sulla pagina è un segnale limitato. Link esterni
richiedono revisione; link interni possono soddisfare la sola presenza del riferimento,
anche se la regola separata di reperibilità richiede ancora verifica del documento.
Assenza di riferimento in una pagina completa è solo un possibile problema.
Checkbox, preselezione e consenso non sono valutati; il collector non conserva
`checked`. Non si assume che ogni form richieda consenso: informazione e base
giuridica sono distinte.

Con più moduli, errori/inconcludenze/manuali prevalgono su un risultato positivo;
la motivazione conserva conteggi per ogni esito. Tutti i riferimenti usati e le
alternative privacy restano referenziati nelle evidenze del report. Esito, rischio
e confidenza sono separati: anche il riscontro tecnico positivo richiede revisione
umana, senza affermare validità del documento. Il riepilogo non è un punteggio legale.

Cookie policy e banner non sono valutabili staticamente: mancano storage/cookie
effettivi, finalità, attivazione prima/dopo scelta, necessità, equivalenza del rifiuto
e registrazione CMP. Le categorie cookie già raccolte rimangono soltanto evidenze.
Nessuna AI, rete, clock implicito o nuova dipendenza è usata dalle valutazioni.

Le osservazioni statiche di consenso (candidati Cookie Policy, contenitori, azioni
distinguibili, indicatori CMP generici) vivono in un flusso additivo separato,
`html-consent@1.0.0`, che i cataloghi 1.0.0/1.1.0 continuano a ignorare: il replay
esplicito produce gli stessi risultati storici con o senza il flusso. Solo il
catalogo 1.2.0 le legge, con una baseline statica prudente: un banner osservato, una
coppia accetta/rifiuta o un'assenza statica non sono prove di conformità né di
violazione, e restano osservazioni che non sostituiscono storage, finalità e
comportamento runtime, che questa raccolta non misura. Nessun hash delle
pubblicazioni 1.0.0/1.1.0 è stato aggiornato.

Le osservazioni statiche dei moduli di contatto vivono in un ulteriore flusso additivo,
`html-contact-form@1.0.0`, che i cataloghi 1.0.0–1.3.0 continuano a ignorare: il replay
esplicito produce gli stessi risultati storici con o senza le nuove evidenze. Solo il
catalogo 1.4.0 le legge. La
classificazione (contatto, supporto, escluso con motivo apparente) e le finalità delle
checkbox sono finalità apparenti dedotte da vocabolari chiusi, mai verdetti; `checked`
nel markup è un solo segnale statico e non prova alcuna scelta dell'utente; una label,
una checkbox o un link vicino non provano un consenso valido e non se ne deduce alcun
consenso. Le associazioni label/aria e il metodo dichiarato restano indizi tecnici,
senza giudizio sull'accessibilità o sulla correttezza del modulo. La copertura del
flusso resta dichiarata: `not_observed` significa soltanto "non trovato nelle pagine
raccolte" e una raccolta incompleta non prova l'assenza reale di un modulo. Nessuna
finalità è accorpata o interpretata oltre quanto il testo chiuso riconosce.

### Pubblicazioni e replay

Il manifest 1.0.0 e il suo SHA-256 restano immutati. L'unico suo sorgente esteso,
`shared/domain.ts`, è conservato byte per byte (newline LF) in
`publications/1.0.0/domain.ts.snapshot`; il test storico risolve quel percorso
allo snapshot. Gli altri sorgenti storici restano in posizione e immutati.
L'estensione del contratto ammette categoria documentale e fonti classificate;
la lettura dei report 1.0.0/1.1.0 resta compatibile. Nessun significato delle
quattro regole di trasporto è cambiato.

`publications/1.1.0.json` vincola anche nuove regole, schemi HTML/indice, selezione
e orchestrazione. I test confrontano le baseline nei due percorsi e verificano
entrambi i lock, inclusa una mutazione sintetica del contenuto. Il motore generico
e il registro restano 1.0.0, invariati; catalogo 1.1.0 non significa schema report 1.2.
`evaluateCatalog` conserva il default tecnico storico;
`evaluateScanEvidence` usa 1.1.0 per default e accetta `catalogVersion: "1.0.0"`
per replay esplicito. Non aggiornare hash pubblicati per accomodare cambiamenti futuri.

`publications/1.2.0.json` pubblica il catalogo additivo di consenso: la sua lista di
file è la superficie 1.1.0 intatta (stessi byte, stesso ordine) più
`shared/consent-evidence.ts`, `rules/consent.ts`, `rules/consent-evaluation.ts` e
`scanner-core/consent/index.ts`, con un proprio SHA-256. 1.2.0 resta disponibile
come replay esplicito; 1.0.0/1.1.0 restano sull'ingresso bloccato e il worker
dispatcia tutte le versioni senza fallback automatico.

`publications/1.3.0.json` pubblica il catalogo additivo aziendale e vincola per
SHA-256 soltanto la nuova superficie semantica: `shared/business-evidence.ts`,
`rules/business.ts`, `rules/business-evaluation.ts`, `scanner-core/business/index.ts`
e `scanner-core/business/evaluate.ts`. Le quattro regole UE27/GB (reperibilità
tecnica della pagina con informazioni aziendali; revisione manuale degli indicatori
osservati) citano soltanto testi ufficiali verificabili — Direttiva 2000/31/CE
art. 5(1) per UE27 con il suo ambito limitato ai prestatori di servizi della
società dell'informazione (recepimento nazionale variabile: revisione legale
necessaria) e Electronic Commerce (EC Directive) Regulations 2002, regulation 6,
per GB — e nessun obbligo uniforme è formulato: la sede UE/GB può rendere
pertinente la baseline, il solo mercato destinatario o worldwide produce revisione
manuale, e nessun campo è dichiarato sempre obbligatorio. 1.3.0 resta disponibile
come replay esplicito; la migrazione forward-only 005 resta in vigore e non è
modificata. Le quattro regole UE27/GB
distinte (reperibilità tecnica della Cookie Policy, revisione manuale dell'interfaccia
di consenso statica) riusano la categoria `documentary_baseline` perché lo schema del
catalogo (bloccato) limita le categorie disponibili e le fonti sono norma e guida
ufficiale: GDPR art. 12-13, 4(11) e 7; ePrivacy 2002/58 art. 5(3); EDPB 05/2020 per
UE27; PECR 2003 reg. 6 e guida ICO per GB. Nessuna fonte è consultata a runtime e le
guide sono dichiarate documenti viventi: la regola resta una baseline tecnica con
revisione legale esplicita. Il barrel bloccato resta l'unico ingresso per il replay
1.0.0/1.1.0; l'ingresso additivo `scanner-core/consent` assembla il report 1.2.0 con
lo stesso schema report 1.1.0 e limita i suoi esiti alla matrice prudente: pagina
interna analizzata → riscontro tecnico positivo con contenuto non verificato; solo
collegamento → revisione manuale; nessun candidato con raccolta completa → possibile
problema con rischio/confidenza prudenti; raccolta incompleta → evidenze insufficienti;
errore di raccolta → errore tecnico; banner con scelte → sempre revisione manuale;
solo accetta → revisione manuale con avviso di assenza di alternativa; hint CMP senza
interfaccia → revisione manuale; nessun banner/CMP → nessuna deduzione di violazione
né di assenza di cookie non essenziali. Nessun esito dipende dall'ordine delle evidenze.

`publications/1.4.0.json` pubblica il catalogo additivo contact-form e vincola per
SHA-256 soltanto la nuova superficie semantica: `shared/contact-form-evidence.ts`,
`rules/contact-form.ts`, `rules/contact-form-evaluation.ts`,
`scanner-core/contact-form/index.ts` e `scanner-core/contact-form/evaluate.ts`.
Cinque regole: quattro UE27/GB distinte (reperibilità dell'informativa privacy presso
un modulo contact/support; revisione statica di eventuali scelte marketing) più una
sola baseline tecnica non geografica sulla configurazione di invio, condivisa dai due
mercati senza duplicazioni. Sono valutati solo i moduli classificati contact o
support: i moduli esclusi o ambigui non diventano moduli di contatto automaticamente.
Un riferimento privacy nel modulo o nella stessa pagina è un riscontro tecnico con
contenuto e adeguatezza non verificati; osservato altrove, revisione manuale; nessun
riferimento con raccolta completa, possibile problema prudente; raccolta incompleta o
troncata, evidenze insufficienti; errore, errore tecnico. Una checkbox di presa
visione della privacy non è un consenso e non è richiesto alcun consenso per il
semplice invio di una richiesta: la base giuridica non è determinabile staticamente.
Una scelta marketing separata e non preselezionata è sempre revisione manuale, mai
prova di consenso valido; `checked`, required o apparentemente accorpata a
privacy/termini è un possibile problema prudente; una checkbox ambigua è revisione
manuale; l'assenza di una checkbox marketing non prova l'assenza di marketing. GET
con categorie di campi personali è un rilievo tecnico prudente; action esterna o file
upload è revisione manuale; POST e same-origin non provano sicurezza e CAPTCHA non
prova conformità. Le fonti sono soltanto testi ufficiali verificabili — GDPR art. 12,
13, 4(11), 6 e 7; ePrivacy 2002/58 art. 13 solo per il marketing elettronico; EDPB
05/2020 per UE27; ICO Right to be informed e PECR 2003 reg. 22 per GB; RFC 9110
§9.2.1/9.3.1 per la baseline tecnica — con norma, guida e interpretazione tecnica
separate; le guide sono dichiarate documenti viventi con data di revisione e nessuna
fonte è consultata a runtime. 1.4.0 è il default risolto per le nuove richieste senza
versione esplicita, salvato nel job prima del fingerprint; la migrazione forward-only
006 ammette la versione senza modificare 001–005. Il dispatcher del worker rimane
esplicito e una versione sconosciuta fallisce senza fallback. Lo schema dei report
storici resta invariato e l'ingresso additivo `scanner-core/contact-form` assembla il
report 1.4.0 con lo stesso schema report 1.1.0. Nessun esito dipende dall'ordine
delle evidenze.

### Corpus offline documentale

`packages/scanner-core/src/html/fixtures/document-corpus.ts` contiene esattamente
sei scenari HTML sintetici su domini `.example`, con ID, sede/mercati, pagine,
completezza attesa, esiti tipizzati e motivazione. `document-corpus.test.ts`
li esegue parametricamente tramite collector reale, indice, rules engine e report
1.1.0. L'adapter in memoria `fixtures/offline-collection.ts` è condiviso con i test
documentali precedenti: nessun fallback di rete, browser o invio di form.

| Scenario                  | Risultato osservato e atteso                                                                    |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| Privacy chiara            | Candidato interno analizzato, reperibilità tecnica positiva                                     |
| Etichetta alternativa     | Pagina raccolta, ma nessun candidato riconosciuto; possibile problema prudente                  |
| Informativa esterna       | Solo riferimento, revisione manuale, destinazione non visitata                                  |
| Informativa non osservata | Possibile problema limitato alle pagine analizzate                                              |
| Modulo di contatto        | Nome/email/messaggio e riferimento sulla stessa pagina osservati; nessuna deduzione di consenso |
| Falso contatto            | Form di ricerca escluso dal controllo di contatto                                               |

Il caso “Protezione dei dati” con percorso `/protezione-dei-dati` documenta un
**falso negativo di riconoscimento**: né etichetta né percorso corrispondono agli
indicatori attuali, anche se la pagina è stata analizzata. Ne deriva una possibile
segnalazione di reperibilità non rappresentativa del documento presente nella
fixture. Non è stato corretto ampliando l'euristica sulla base di un solo esempio;
il contenuto semantico non viene interpretato. Gli altri cinque casi soddisfano
le aspettative tecniche, senza provare assenza generale di falsi positivi/negativi.

Il corpus controlla esiti, ambito UE/GB, riferimenti, linguaggio prudente, esclusione
delle regole non pertinenti e determinismo invertendo l'ordine delle pagine fornite.
“Complete” riguarda la coda limitata: la copertura complessiva resta “partial”.
Non misura precisione statistica, adeguatezza giuridica, visibilità CSS, comportamento
dinamico, consenso o sicurezza del trasporto nativo (coperta da altri test).

Per aggiungere in futuro una fixture, inserire un nuovo `DocumentaryScenario` con
HTML leggibile, aspettative e limite/motivazione espliciti; aggiornare l'inventario
del test e questa tabella. Riutilizzare l'adapter, senza simulare valutazioni o
toccare euristiche/catalog lock per accomodare un risultato inatteso. Il test
parametrico applica automaticamente i controlli comuni; nessuno snapshot del report.
