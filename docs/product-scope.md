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

## Escluso

Crawling completo, browser automation, scansioni avviabili dalla UI/CLI, deduzione automatica della legge applicabile, catalogo di
leggi pronto all'uso, code e scheduler reali, schema/driver PostgreSQL,
autenticazione, pagamenti, email, AI/API esterne, dashboard, deploy e branding.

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
