# Ambito del prodotto

La piattaforma raccoglierà segnali tecnici di siti pubblicamente accessibili per
aiutare a individuare possibili rischi di non conformità e questioni da verificare.
Non stabilisce se un sito sia legale o illegale. Nessun punteggio equivale a una
certificazione o sostituisce l'esame di un professionista competente.

## Input e risultati previsti

Input: URL HTTP(S), paese della sede legale e uno o più paesi/mercati di destinazione.
In una fase successiva: tipo di sito e trattamenti dichiarati, con opzioni esplicite
per le informazioni sconosciute. Le dichiarazioni dell'utente non sono evidenze
tecniche verificate. La sede non determina da sola la normativa applicabile.
Anche il comando one-shot locale richiede sempre sede e mercati dichiarati: nessun
valore predefinito, nessuna deduzione dal dominio o dal contenuto osservato e nessuna
ricerca esterna che li completi; una richiesta senza sede o senza mercati è rifiutata
prima di qualunque rete o database, e i valori dichiarati restano tali nel report.

Segnali previsti: HTTPS e trasporto, cookie e tracker, banner e sue scelte,
informative, dati aziendali, moduli e script di terzi. Il motore dovrà distinguere
scenari prima del consenso, rifiuto e consenso, con contesti browser isolati.
L'interazione con il banner richiederà una policy specifica; mai inviare moduli.

Ogni risultato collegherà fatto osservato, prova tecnica, regola e versione,
fonte normativa, applicabilità, confidenza, rischio potenziale, correzioni suggerite
e quesiti per la verifica umana. Report parziali e limiti di copertura saranno
espliciti. Non osservato non significa assente: un controllo non eseguito resta
inconcludente, con rischio non determinato.

## Incluso nella base attuale

Monorepo funzionante, homepage con modulo di richiesta collegato alle API v1 (disabilitate
per default: senza `SCAN_API_ENABLED=true` mostra che la scansione non è disponibile),
worker con fixture offline e uscita immediata, contratti validati, application layer e
repository in memoria, trasporto HTTP reale con pinning DNS/socket, collector di trasporto
e HTML statico limitato, test offline, documentazione e CI.
Il catalogo tecnico storico 1.0.0 valuta destinazione HTTPS, TLS verificato, downgrade nei
redirect e presenza HSTS. Il catalogo 1.1.0 aggiunge reperibilità della candidata
privacy e riferimento privacy sulla pagina di un possibile modulo di contatto,
separatamente per UE27 e GB. Non certifica l'adeguatezza giuridica. Applicabilità e valutazioni
sono pure, deterministiche e versionate; nessuna AI è usata durante le scansioni.

Il matching distingue sede e mercati e supporta il gruppo UE27 e il paese GB.
`worldwide` seleziona gli ambiti attualmente supportati, non tutte le leggi mondiali;
giurisdizioni sconosciute e copertura incompleta richiedono revisione. Il riepilogo
mostra rischio tecnico massimo e conteggi, mai un punteggio di legalità.

## Prodotto commerciale, preview gratuita ed entitlement del report

Il prodotto iniziale è uno solo ed è descritto in codice in
`packages/shared/src/commercial.ts`: codice stabile `full_report_single_v1`,
acquisto una tantum, ambito `single_report` — un acquisto sblocca un solo report —
valuta EUR, importo canonico in unità minori `890` e forma di presentazione
`€8,90`, IVA inclusa ove applicabile (`priceIncludesTax: true`). Abbonamento,
pacchetto di crediti e rinnovo automatico non esistono e sono esclusi dalla forma
stessa della voce di catalogo (`subscription`, `creditPack` e `autoRenew` sono
`false`): un prodotto futuro sarebbe una voce nuova e separatamente revisionata.

8,90 € è il prezzo del prodotto del catalogo, non un preventivo né un
abbonamento: è il valore descrittivo con cui l'applicazione nomina il prodotto, e
nella risposta di rifiuto del report proviene dal catalogo condiviso. Prezzo,
valuta e codice prodotto non sono mai accettati dal client come fonte autorevole:
nessuna route legge un prezzo, una valuta o un codice prodotto da corpo, query o
header, e l'importo che il fornitore addebita vive soltanto nella configurazione
del server. Il fornitore di pagamento è un registro chiuso — `none` oppure
`paddle`, con `none` come default — e senza configurazione Paddle il checkout non
è un percorso raggiungibile: la sua route risponde `checkout_not_configured`.

### Preview, proprietà ed entitlement

Tre prove distinte, e solo la loro combinazione sblocca il contenuto completo:

| Prova                                  | Cosa dimostra                                               | Cosa sblocca                                                          |
| -------------------------------------- | ----------------------------------------------------------- | --------------------------------------------------------------------- |
| Cookie di ambito anonimo (solo digest) | Il possesso della scansione da parte del visitatore anonimo | Seguire la scansione e leggere la preview gratuita                    |
| Account proprietario                   | Il possesso della scansione da parte dell'account           | Da sola nulla: è prova di possesso, non di acquisto                   |
| Entitlement attivo                     | L'acquisto verificato del prodotto per quella scansione     | Il contenuto completo, e solo per l'account che possiede la scansione |

L'entitlement di un altro account non è soltanto ignorato: non viene proprio
letto, perché `authorizeReport` interroga il repository solo con l'account che
possiede il job. Lo schema `ReportEntitlement` è provider-neutral: non nomina
alcun fornitore di pagamento e non contiene email, carta, ricevuta o altri dati
personali, ma tre identificatori opachi (entitlement, account, scansione), il
codice prodotto, una chiave provider minuscola e il riferimento di transazione del
fornitore. Lo stato `expired` non è memorizzato: la riga conserva `active` o
`revoked` e il terzo stato è derivato dal clock PostgreSQL a ogni lettura, con lo
stesso risultato osservabile di una revoca.

### Cosa è visibile gratuitamente

La route di stato restituisce, per una scansione terminale, soltanto la
proiezione `preview` definita da `reportPreviewSchema`:
`schemaVersion`, `destination` (solo host name, redatto), `status`, `finishedAt`,
`catalogVersion`, `coverage`, `message`, `maxTechnicalRisk`, `requiresHumanReview`,
`counts`, `totalChecks`, `limitations`, `disclaimer` e `commercial`.

Il contratto è chiuso (`strictObject` più refinement): un campo sconosciuto, un
messaggio non canonico, limitazioni diverse da quelle canoniche o conteggi che non
sommano a `totalChecks` fanno fallire la validazione. Nella preview non possono
comparire: identificatori e titoli di regola, motivazioni, evidenze, suggerimenti,
fonti, URL osservati, dettagli tecnici, metadati interni, il testo del report
completo, il contenuto del prompt AI, token, cookie o lease.

La preview è costruita sul server dal report memorizzato e il report completo non
viaggia mai accanto a essa. L'area bloccata della pagina è soltanto una
presentazione di _questo_ oggetto: l'oscuramento è una composizione di nomi
generici, descrizioni generiche, conteggi già consentiti e barre senza testo, e i
dati completi non raggiungono mai il browser, l'HTML, gli attributi, lo stato
React o il payload RSC, né sono nascosti soltanto via CSS. `message` è sempre una delle cinque costanti canoniche, scelte con un ordine
di severità fisso (potenziale criticità, errore tecnico, revisione umana o
inconcludente, copertura parziale, infine nessun problema osservato), e
`limitations` è sempre l'elenco canonico: una preview non è un verdetto, una
certificazione o una consulenza legale.

### Matrice di autorizzazione delle superfici

La stessa decisione — `decideReportAccess`, calcolata una sola volta da
`authorizeReport` — vale per la vista report, il PDF, il download JSON completo e
il prompt AI; nessuna route la duplica. `401` significa "serve una sessione
account", `402` significa "manca, è scaduto o è revocato l'entitlement" ed è
indistinguibile nei tre casi, `404` è il diniego non enumerabile per una scansione
inesistente o non propria: nessuna superficie distingue "non esiste" da "non è
tuo".

| Superficie                                      | Anonimo proprietario                              | Account proprietario senza entitlement, o con entitlement scaduto/revocato | Account proprietario con entitlement attivo                                | Non proprietario o scansione inesistente |
| ----------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ---------------------------------------- |
| Stato `GET /api/v1/scans/{id}`                  | `200` con `preview`, nessun entitlement richiesto | `200` con `preview`                                                        | `200` con `preview` (`commercial: "unlocked"`)                             | `404`                                    |
| Report completo `GET /api/v1/scans/{id}/report` | `401` (`authentication_required`)                 | `402` (`report_locked`)                                                    | `200` con il report completo                                               | `404`                                    |
| PDF `GET /api/v1/scans/{id}/report.pdf`         | `401`                                             | `402`                                                                      | `200` `application/pdf`, solo per `completed`/`partial`                    | `404`                                    |
| Download JSON completo                          | nessun payload da scaricare                       | nessun payload da scaricare                                                | File JSON costruito nel client dal payload ottenuto dalla route del report | —                                        |
| Prompt AI                                       | nessun payload da usare                           | nessun payload da usare                                                    | Testo costruito nel client dal documento pubblico del report               | —                                        |

Il download JSON completo e il prompt AI non hanno una route propria: derivano dal
payload già ottenuto attraverso la route del report, quindi ereditano la stessa
decisione e non sono raggiungibili senza di essa. Una scansione non terminale è
comunque un `404`, anche con entitlement attivo: `readReport` restituisce
`not_found` quando il report non esiste ancora.

### Stato commerciale dopo lo sblocco: pre-checkout e capability di pagamento

Il funnel è completo fino alla soglia del pagamento e si ferma lì: preview
gratuita → invito allo sblocco → accesso senza password → riscatto automatico
della scansione → schermata pre-checkout. La schermata finale mostra il riepilogo
del prodotto (importo `€8,90`, pagamento una tantum, un solo report, disponibilità
di 365 giorni per il report sbloccato, elenco di ciò che si sblocca) con il
pulsante `Continua al pagamento`.

Con nessun fornitore configurato il pulsante non è attivo e dice `Pagamento non
ancora disponibile`. Quella indisponibilità non è una costante del componente né
una lettura di `NODE_ENV`: è una capability risolta sul server
(`resolveCheckoutCapability` in `shared/checkout.ts`, registro chiuso `none` |
`paddle`) e passata alla pagina come proprietà. La schermata non simula un
pagamento, non crea entitlement, non inventa URL, non apre pagine esterne e non
mostra alcun successo; nessun endpoint pubblico, di amministrazione o di debug
può creare un entitlement. `grantReportEntitlement` accetta account, scansione,
prodotto, provider e riferimento solo da codice interno attendibile — la notifica
Paddle dopo la verifica della propria firma, oppure un test — e mai da un corpo o
da una query HTTP.

### Checkout lato server: intento, transazione e concessione

Con il provider `paddle` configurato il server sa avviare un acquisto:
`POST /api/v1/scans/{scanId}/checkout` crea o riusa un tentativo per quella
scansione e chiede al fornitore una transazione una tantum da €8,90, di cui
restituisce al chiamante soltanto transaction ID e ambiente. La concessione ha una
via sola: la notifica firmata `transaction.completed`, verificata contro il
tentativo memorizzato. Il browser non può concedere nulla — né un callback
JavaScript, né un redirect di ritorno, né un parametro di query, né un transaction
ID inviato dal client — e la matrice di fiducia in [security.md](security.md) lo
dichiara riga per riga.

### Checkout nel browser: dal pulsante all'entitlement

Con il fornitore completo (backend Paddle **e** token client configurati) il
pulsante `Continua al pagamento` avvia il flusso: chiede al server la transazione
già preparata, apre il checkout Paddle in overlay sopra la pagina e attende che
la notifica firmata renda attivo l'entitlement. Il browser non carica nulla del
fornitore prima di quel click — non alla scansione, non all'apertura della
preview, e mai se il report è già sbloccato — e non decide nulla: l'esito
`checkout.completed` del checkout è un fatto di interfaccia che chiude lo stato e
avvia una lettura del server, non una prova di pagamento. Il report completo
compare soltanto quando la proiezione commerciale risponde che il diritto è
attivo, cioè dopo la notifica verificata; nessun evento, nessun redirect e nessun
parametro possono anticiparlo. La schermata distingue la creazione della
transazione dal caricamento del checkout, l'attesa dalla sua scadenza: se la
notifica tarda, dice che il pagamento è stato ricevuto e che lo sblocco richiede
più tempo, e offre `Aggiorna stato` invece di chiedere di pagare di nuovo. Ogni
fase è uno stato esplicito della macchina a stati in `lib/scan-ui/funnel.ts`, e
ogni effetto parte da una transizione, non da un booleano letto a ogni
re-render — dettagli in
[architecture.md](architecture.md#checkout-nel-browser-paddlejs-macchina-a-stati-e-attesa-dellentitlement).

### Limiti dichiarati di questo incremento

Nessun pagamento reale è stato eseguito: il flusso è completo e verificato con
una libreria Paddle finta — nessuna chiamata al fornitore, nessun checkout
Sandbox, nessuna notifica reale — quindi la prima prova in Sandbox resta da fare
(procedura in [runbook.md](runbook.md)). La preview gratuita dura 7 giorni dalla conclusione della
scansione, ma il report completo non è compreso in quei 7 giorni: la proiezione
gratuita e il contenuto completo restano due cose diverse. L'interfaccia non
promette conformità, certificazione, esito legale o correzione automatica.

## Escluso

Crawling completo, browser automation, scansioni avviabili dalla UI/CLI, deduzione automatica della legge applicabile, catalogo di
leggi pronto all'uso, code e scheduler reali, schema/driver PostgreSQL,
abbonamenti, coupon e pacchetti, portale cliente, rimborsi,
invio reale delle email,
AI/API esterne, dashboard, deploy e branding.

## Criteri per la prossima fase

Prima di attivare un servizio di scansione: verifica infrastrutturale del trasporto
protetto, isolamento egress, quote globali, policy di conservazione/redazione,
applicabilità e prime regole revisionate. Fonti e date devono essere controllate
prima di pubblicare regole; i test sintetici non costituiscono fonti normative.
Cookie/banner dinamici, adeguatezza dei contenuti delle informative e dati aziendali
restano rinviati: il collector HTML produce soltanto candidati e strutture statiche.
Le due nuove condizioni documentali usano fonti ufficiali UE/ICO revisionate il
2026-09-19, senza consultarle a runtime. Moduli ambigui, link esterni e dati
incompleti richiedono revisione; nessun candidato osservato non equivale ad assenza
dal sito. Informazione privacy, base giuridica e consenso sono concetti distinti.
L'interpretazione normativa richiederà
revisione umana qualificata; la presenza di HTTPS o HSTS non la sostituisce.

## Perimetro della raccolta HTML

Fino a 10 pagine e 50 richieste in una sessione protetta, stessa origine della
homepage finale e nessuna risorsa secondaria scaricata. Dopo la homepage vengono
prioritizzati candidati privacy, cookie, note legali, termini e contatti IT/EN.
Link esterni sono registrati ma non visitati; query, azioni e percorsi di accesso
sono esclusi. La selezione è deliberatamente incompleta e riproducibile.

Si osservano metadati di pagina, link, form e associazioni checkbox/label,
indicatori aziendali mascherati, riferimenti statici e hash di script inline.
Sul consenso si registrano solo candidati Cookie Policy, contenitori statici, azioni
distinguibili (accetta, rifiuta, preferenze, chiudi) e indicatori generici ricavati
dagli URL delle risorse esterne: nessun valore di cookie, nessun nome di fornitore e
nessuna lettura degli script inline. Sono osservazioni additive (`html-consent`), che
i cataloghi 1.0.0/1.1.0 non leggono e che non modificano le evidenze esistenti; il
catalogo 1.2.0 le valuta con una baseline statica prudente, senza alcun verdetto di
conformità o di validità del consenso. Sulle informazioni aziendali si registrano
solo segnali statici di presenza (`html-business`: note legali, forma societaria,
identificativi, indirizzo, contatti, riferimenti a registri) senza mai conservare
valori: il catalogo 1.3.0 non esegue lookup o verifiche di autenticità e non deduce
natura privata o non commerciale.
Sui moduli di contatto si registrano osservazioni additive e versionate
(`html-contact-form@1.0.0`): finalità apparente del modulo, categoria dei campi,
`required`, presenza di `autocomplete`, tipo di associazione label/aria, metodo e sola
relazione dell'azione, checkbox e radio con `checked` statico e finalità apparente,
riferimenti a Privacy Policy o termini e presenza generica di CAPTCHA/antispam. Non
vengono mai conservati valori, nomi tecnici dei campi, token nascosti, testi liberi,
email, telefoni, azioni complete o chiavi CAPTCHA, nessun modulo è inviato e nessun
JavaScript è eseguito: `checked` nel markup resta un solo segnale statico e una label o
un link vicino non sono un consenso. I cataloghi 1.0.0–1.3.0 restano ciechi a questo
flusso; il solo catalogo 1.4.0 lo valuta con cinque regole prudenti (reperibilità
dell'informativa privacy presso i moduli contact/support, revisione statica delle
scelte marketing per UE27 e GB, e una baseline tecnica globale condivisa sulla
configurazione di invio), senza mai dedurre consensi, sicurezza o conformità da
checkbox, link, POST o CAPTCHA.
Nessun corpo persistito, esecuzione JS, invio di form, autenticazione o classificazione
di tracker/finalità. Le evidenze non stabiliscono conformità, correttezza documentale
o validità del consenso: un banner o una coppia accetta/rifiuta osservati non provano
un consenso valido e un'assenza statica non prova un'assenza reale. L'MVP resta
completamente senza AI a runtime.

## Ciclo di vita asincrono locale

Una richiesta canonica crea un job in coda, con catalogo fissato e idempotenza
opzionale. Un worker acquisisce un job, avanza per fasi e salva un report oppure
un errore pubblico sicuro. ID e tempo sono dipendenze esplicite. L'esecuzione
dimostrativa usa le fixture offline esistenti e termina anche a coda vuota.

Non esistono ancora API, scansioni pubbliche o persistenza: il repository perde
i dati al termine del processo. L'atomicità riguarda soltanto la stessa istanza
in memoria, senza lease, retry automatici o recupero da crash. Il passo successivo
è un adapter PostgreSQL con transazioni e acquisizione distribuita, prima di
collegare richieste web o scansioni reali.
