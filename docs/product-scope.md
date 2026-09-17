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

Monorepo funzionante, homepage neutra, worker di solo avvio, contratti validati,
valutatore puro, repository astratto, trasporto HTTP reale con pinning DNS/socket,
collector di sole evidenze di trasporto, test offline, documentazione e CI. Il catalogo normativo è intenzionalmente vuoto.

## Escluso

Crawling, scansioni avviabili dalla UI/CLI, deduzione automatica della giurisdizione, catalogo di
leggi pronto all'uso, code e scheduler reali, schema/driver PostgreSQL,
autenticazione, pagamenti, email, AI/API esterne, dashboard, deploy e branding.

## Criteri per la prossima fase

Prima di attivare un servizio di scansione: verifica infrastrutturale del trasporto
protetto, isolamento egress, quote globali, policy di conservazione/redazione,
applicabilità e prime regole revisionate. Fonti e date devono essere controllate
prima di pubblicare regole; i test sintetici non costituiscono fonti normative.
