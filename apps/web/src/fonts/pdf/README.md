# Font del PDF

DejaVu Sans Regular e Bold, copiati senza modifiche dall'installazione locale di
Matplotlib (`mpl-data/fonts/ttf`). Non sono scaricati né richiesti a runtime.
La licenza completa Bitstream/DejaVu/Arev è in `LICENSE_DEJAVU.txt` e accompagna i
font nel packaging server. Consente incorporazione e distribuzione con il software.
PDFKit incorpora solo i glifi usati, con mappa ToUnicode per testo selezionabile.
I font proprietari dell'interfaccia non sono modificati o convertiti.

`coverage.ts` contiene gli intervalli di code point comuni alle cmap Unicode dei
due TTF originali (5.766 caratteri), estratti con fontTools `getBestCmap()`: è un
modulo TypeScript, non un JSON, perché il report PDF viene caricato anche da Node
in modalità ESM (Playwright), dove un import JSON richiederebbe un attributo di
tipo e fallirebbe a runtime.
La verifica preventiva rifiuta caratteri fuori copertura e U+FFFD; nessuna
traslitterazione, sostituzione o sequenza di escape viene aggiunta al report.
Il repertorio comprende latino esteso, greco, cirillico e numerosi simboli, ma non
tutti gli alfabeti Unicode o emoji. La nuova copertura va rigenerata dalle cmap se
si sostituiscono i font, mai ampliata senza glifi reali.
