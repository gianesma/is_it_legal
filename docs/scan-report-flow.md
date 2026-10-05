# Pagina scansione, PDF e prompt

Il POST della homepage viene eseguito una sola volta; il client naviga con lo
`scanId` restituito a `/scans/[scanId]`. La route è un contenitore pubblico senza
dati: il client recupera lo stesso job via GET API, anche dopo refresh o link
diretto. Il cookie HttpOnly conserva `Path=/api/v1/scans`; nessun dato di scansione
è memorizzato in localStorage, URL aggiuntivi o cache server. Il 404 API è identico
per scope assente/diverso e job inesistente; la pagina mostra il normale not-found
Next dopo quel GET (il contenitore HTML iniziale, privo di dati, può rispondere 200).
Il polling mantiene budget, backoff, abort e ripresa del job esistenti. Non vengono
mostrati risultati prima del report terminale.

La sintesi usa le categorie esclusive del presenter: `not_observed_static` resta
neutro; soltanto `no_concern_observed` dopo questa riclassificazione alimenta i
positivi. Errori, revisioni manuali e inconclusivi richiedono attenzione. La raccolta
parziale precede ogni lettura positiva. I filtri agiscono sul report completo;
la sintesi resta sempre visibile e indipendente dal filtro.

`GET /api/v1/scans/[scanId]/report.pdf` riutilizza l'handler GET esistente, inclusi
application, controllo di proprietà e presenter pubblico redatto. Solo completed
e partial producono PDF; gli altri stati restituiscono 404. Errori di generazione
producono 503 sanitizzato. Nessun cookie viene emesso. MIME application/pdf,
attachment con nome derivato dall'ID sanificato, no-store e nosniff.

PDFKit 0.17.2 è la sola dipendenza runtime aggiunta: gestisce wrapping, paginazione,
testo selezionabile senza browser headless o servizi esterni. Il PDF usa i font
standard Helvetica, senza conversione dei font proprietari dell'interfaccia:
Cabinet Grotesk e Satoshi restano invariati nel sito. Accenti italiani sono
supportati; caratteri non rappresentabili dal font standard sono mostrati come
codici Unicode espliciti, non scartati. JSON e prompt conservano il testo Unicode.
Il tentativo di installazione offline non ha trovato la metadata cache; download
con versioni fissate e script di installazione disabilitati. @types/pdfkit e jsdom
sono dipendenze di sviluppo per compilazione e test DOM; @playwright/test 1.58.2
verifica il browser Edge locale con API simulate a 320/390/768/1024/1440 px
(`pnpm --filter @site-compliance/web test:browser`). Nessun lock di catalogo,
contratto storico, migrazione o file pubblicato viene modificato.

`publicReportDocument` è una proiezione esplicita del report pubblico, comune a PDF
e prompt: esclude evidenze, payload arbitrari e campi interni. Il prompt è puro e
deterministico, serializza i dati in JSON con escaping dei delimitatori e istruisce
l'assistente a considerarli non fidati. Non può garantire il comportamento di un
modello esterno; non esegue chiamate AI e richiede revisione prima di condividere
il testo. Non è una valutazione o promessa di conformità legale.
