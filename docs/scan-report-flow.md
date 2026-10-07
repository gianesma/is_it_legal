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

## Flusso completo: dalla scansione anonima al report a pagamento

1. **Invio anonimo**: `POST /api/v1/scans` crea il job e il cookie `scan_client`
   (solo digest conservato) ne identifica lo scope; la pagina naviga con lo
   `scanId` a `/scans/[scanId]`.
2. **Polling e preview gratuita**: la pagina interroga `GET /api/v1/scans/{id}` e,
   per una scansione terminale, riceve la proiezione `preview`. Questa lettura non
   richiede alcun entitlement: `commercial` vale `"locked"` finché l'account
   proprietario non ha un entitlement attivo e `"unlocked"` quando ce l'ha.
3. **Invito e accesso senza password**: sotto la proiezione la pagina mostra
   l'area bloccata e l'invito `Sblocca il report completo — €8,90`, che apre un
   dialogo di accesso nella stessa pagina — mai una homepage separata. Il dialogo
   ha due passi, indirizzo e codice a sei cifre, senza password e senza creare
   nulla; chiuderlo lascia la proiezione leggibile e riporta il focus all'invito.
   Il ponte verso le superfici di lettura resta il seam `createAccountResolver`
   (`session-account.ts`): risolve una sessione verificata nell'account interno,
   risponde `null` quando l'autenticazione è disattivata o la sessione manca, e
   può soltanto restringere l'accesso.
4. **Claim della proprietà, automatico**: appena la verifica riesce la pagina
   rilegge la sessione dal server e riscatta da sola la scansione anonima con il
   cookie originale, `POST /api/v1/scans/{id}/claim`, senza chiedere altro e con
   un corpo vuoto. È atomico e idempotente; dopo il claim l'accesso anonimo è
   negato e solo l'account proprietario vede il job. Se la sessione cade prima
   del riscatto la pagina torna al passo dell'indirizzo senza perdere la
   scansione.
5. **Pre-checkout e pagamento**: con la scansione riscattata e nessun entitlement
   attivo la pagina mostra il riepilogo del prodotto — importo, pagamento una
   tantum, un solo report, disponibilità di 365 giorni, contenuti inclusi — con il
   pulsante `Continua al pagamento`. La disponibilità è una capability risolta sul
   server (`resolveCheckoutCapability` in `shared/checkout.ts`, registro chiuso
   `none` | `paddle`) e passata alla pagina come proprietà: senza fornitore, o con
   una configurazione incompleta, il pulsante è inattivo e dice `Pagamento non
ancora disponibile`. Con il fornitore completo il click chiede al server la
   transazione (`POST /api/v1/scans/{id}/checkout`, body vuoto) e apre il checkout
   Paddle in overlay sopra la pagina; la libreria del fornitore è caricata solo
   dopo quel click. Nessun pagamento viene simulato, nessun entitlement creato dal
   browser, nessun URL inventato e nessun successo mostrato: l'evento
   `checkout.completed` chiude lo stato e avvia una lettura del server, e il
   report compare solo quando la proiezione risponde `"unlocked"`, cioè dopo la
   notifica firmata. Se la notifica tarda, la pagina lo dice e offre
   `Aggiorna stato` — non un secondo pagamento. L'unico ingresso di scrittura
   resta `grantReportEntitlement`, riservato a codice interno attendibile o al
   webhook dopo la verifica della propria firma; un rifiuto `402` non contiene
   alcun indizio su come sbloccare il report.
6. **Contenuto completo**: quando la preview vale `"unlocked"`, la pagina chiama
   `GET /api/v1/scans/{id}/report` e solo la risposta `200` porta il report. Il
   PDF riusa la stessa route con lo stesso esito; il download JSON e il prompt AI
   sono costruiti nel client dal payload già ottenuto, quindi non sono
   raggiungibili senza quella decisione.
7. **Rifiuti**: `401` quando serve una sessione, `402` quando l'entitlement
   manca, è scaduto o è revocato, `404` per una scansione inesistente, non
   propria o non ancora terminale. "Non esiste" e "non è tuo" restano
   indistinguibili.

Il PDF e il prompt non aprono percorsi alternativi: la pagina non richiede il
report in anticipo e non ne conserva una copia parziale; `readFirst` prova prima
l'account e poi la prova anonima, e un esito diverso da `not_found` è definitivo,
quindi una scansione raggiunta dall'account non ricade mai su una prova più debole.

## La pagina terminale: gerarchia, area bloccata e macchina a stati

Per una scansione terminale la pagina presenta, nell'ordine: l'intestazione
compatta con host, stato, data, versione di catalogo e copertura; l'avviso di
raccolta parziale, che precede ogni lettura positiva; la sintesi gratuita
immediatamente leggibile con rischio tecnico massimo, necessità di verifica umana
e conteggi esclusivi; le limitazioni; l'area bloccata del report completo; l'invito
commerciale; la nota di conservazione della proiezione gratuita — 7 giorni dalla
conclusione, e il report completo non è compreso in quei 7 giorni. L'intera
proiezione arriva dalla preview: la pagina non chiede il report finché la
proiezione non dichiara il chiamante sbloccato, e non lo chiede mai in anticipo.

L'area bloccata è una composizione ordinata, non una massa sfocata: le nove
sezioni del report con i nomi generici del prodotto, quattro con barre decorative
senza testo, poi il riquadro dell'invito con il prezzo canonico. Le barre sono
`aria-hidden`, nessun testo reale è reso invisibile e chi usa uno screen reader
riceve una frase che spiega il blocco; i controlli interattivi rispettano il
bersaglio di 44 px già imposto dal design system, il contrasto è quello delle
primitive e il movimento resta quello previsto da `prefers-reduced-motion`. Nella
stampa le barre decorative spariscono, restano l'etichetta e l'invito, e la
pagina resta una proiezione.

Il flusso è uno state machine esplicito (`funnel.ts`, riduttore puro): sessione,
passo, dialogo, avviso ed esito commerciale sono un solo stato, non un insieme di
booleani indipendenti. Ogni effetto parte da un passo — `step === "claim"` è
l'unica cosa che avvia un riscatto — quindi un re-render, un doppio clic o un
ritorno sulla pagina non producono una seconda richiesta, e il refresh a ogni
fase rilegge lo stesso job con la stessa macchina. Quando il report è già
sbloccato il paywall non esiste: la pagina mostra il report vero e ripristina
PDF, JSON e prompt. Quando la sessione scade si torna al passo dell'indirizzo
senza perdere la scansione, e la pagina non mostra mai la differenza tra
entitlement assente, scaduto o revocato.

Limiti residui: nessun pagamento reale è stato eseguito — il flusso di checkout è
verificato con una libreria Paddle finta, e la prima prova in Sandbox resta da
fare — e nessuna email reale parte senza un adapter di invio configurato;
con l'autenticazione disattivata l'invito è visibile ma non attivo e il dialogo
non si apre. Le verifiche stanno nei test DOM e browser con adapter iniettati
(`unlock-funnel.test.tsx`, `browser-tests/unlock-funnel.spec.ts` e
`browser-tests/payment.spec.ts`), senza endpoint
di test e senza bypass di runtime.

La sintesi usa le categorie esclusive del presenter: `not_observed_static` resta
neutro; soltanto `no_concern_observed` dopo questa riclassificazione alimenta i
positivi. Errori, revisioni manuali e inconclusivi richiedono attenzione. La raccolta
parziale precede ogni lettura positiva. I filtri agiscono sul report completo;
la sintesi resta sempre visibile e indipendente dal filtro.

`GET /api/v1/scans/[scanId]/report.pdf` riutilizza l'handler GET del report, inclusi
application, controllo di proprietà, decisione sull'entitlement e presenter pubblico
redatto: `404`, `401` e `402` sono restituiti esattamente come dalla route JSON, e
nulla viene renderizzato prima che la lettura sia riuscita. Solo completed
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
e prompt: esclude evidenze, payload arbitrari e campi interni. Sia il download JSON
(semplice serializzazione del payload pubblico ricevuto) sia il prompt partono da un
`ScanResourceV1` ottenuto esclusivamente dalla route del report: nessun percorso li
costruisce da una preview o da dati non sbloccati, quindi ereditano la stessa
decisione di accesso. Il prompt è puro e deterministico, serializza i dati in JSON
con escaping dei delimitatori e istruisce l'assistente a considerarli non fidati.
Non può garantire il comportamento di un modello esterno; non esegue chiamate AI e
richiede revisione prima di condividere il testo. Non è una valutazione o promessa
di conformità legale.
