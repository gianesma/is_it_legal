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
testo selezionabile senza browser headless o servizi esterni. Il PDF incorpora
DejaVu Sans Regular e Bold locali, con licenza redistribuibile inclusa in
`apps/web/src/fonts/pdf`. Cabinet Grotesk e Satoshi restano invariati nel sito.
Accenti, apostrofi tipografici, simboli e gli altri caratteri coperti dai due font
conservano i code point originali, con mappa ToUnicode; nessuna traslitterazione,
sequenza di escape o carattere sostitutivo. Prima di generare il documento viene
verificata la copertura: caratteri non supportati o U+FFFD producono il normale
503 sanitizzato, mai un PDF con testo alterato. Non è una copertura universale
degli alfabeti o emoji. I TTF e la licenza sono inclusi nel tracing della route.
Il tentativo di installazione offline non ha trovato la metadata cache; download
con versioni fissate e script di installazione disabilitati. @types/pdfkit e jsdom
sono dipendenze di sviluppo per compilazione e test DOM; @playwright/test 1.58.2
verifica il browser Edge locale con API simulate a 320/390/768/1024/1440 px
(`pnpm --filter @site-compliance/web test:browser`). Nessun lock di catalogo,
contratto storico, migrazione o file pubblicato viene modificato.

Il test PDF copre glifi incorporati, mappe Unicode, paginazione lunga, rifiuto dei
caratteri non supportati e redazione. Con `PDF_UNICODE_QA=true` salva anche un PDF
di fixture nella directory temporanea per verifica indipendente con Poppler/pypdf.
La build di produzione supporta l'API abilitata: con `SCAN_API_ENABLED=true` la
configurazione è validata fail-fast dal gate del layout attraverso il contratto
condiviso, che in produzione esige `SCAN_RATE_LIMIT_ENABLED=true` e rifiuta
l'API attiva senza quote. Forzare `SCAN_API_ENABLED=false` nel processo di check
non è più necessario; il flag resta nell'elenco `env` della pipeline di build
perché l'output statico dipende da esso. La composizione PostgreSQL resta lazy:
`pg` è importato dinamicamente e nessun pool nasce alla costruzione, quindi la
build non apre connessioni. Readiness e runtime verificano invece separatamente
database e migrazioni: connessione, schema atteso e checksum di
`schema_migrations` in sola lettura, con timeout breve e senza applicare nulla.

`publicReportDocument` è una proiezione esplicita del report pubblico, comune a PDF
e prompt: esclude evidenze, payload arbitrari e campi interni. Il prompt è puro e
deterministico, serializza i dati in JSON con escaping dei delimitatori e istruisce
l'assistente a considerarli non fidati. Non può garantire il comportamento di un
modello esterno; non esegue chiamate AI e richiede revisione prima di condividere
il testo. Non è una valutazione o promessa di conformità legale.
