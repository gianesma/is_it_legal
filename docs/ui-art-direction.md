# Direzione grafica dell'interfaccia

Stato: **Neo-Brutalist**, promossa dall'anteprima approvata `/neo-preview` (commit `0226dc8`,
"proposta nuova UI"), ora rimossa. Questo documento è la fonte di riferimento per
l'implementazione e non va reinterpretato senza una nuova approvazione.

## Perché uno stile globale e non un CSS Module

L'anteprima approvata usava un CSS Module locale alla route. La promozione a interfaccia reale
ha richiesto una scelta diversa, per un vincolo tecnico preciso:

- `packages/ui` viene compilato con `tsc` in `dist/` e non gestisce import CSS: un CSS Module
  non può essere consumato dalle primitive condivise.
- Le primitive condivise (`Button`, `Alert`, `AuditDisclosure`, …) restano il livello
  componente della produzione: l'anteprima non le usava affatto, ma il compito richiede di
  collegare lo stile ai componenti e agli stati produttivi **già esistenti**, non di
  sostituirli con markup dimostrativo.

Per questo il design system vive in `apps/web/src/app/globals.css` come classi globali con
prefisso `nb-` (Neo-Brutalist), un'unica fonte di verità consumabile sia dall'app web sia da
`packages/ui`. È lo stesso modello già in uso per le utility Tailwind, che l'app fornisce alle
primitive tramite `@source`.

Le classi sono fedeli a `preview.module.css`: stessi token, stesse geometrie, stesse ombre,
stessa alternanza di sezioni. La fedeltà è garantita dal fatto che i valori numerici
(colori, raggi, offset delle ombre, breakpoint, tempi) sono ripresi uno a uno.

## Token

| Token           | Valore          | Uso                                |
| --------------- | --------------- | ---------------------------------- |
| `--nb-yellow`   | `#ffe17c`       | superfici primarie, evidenziazione |
| `--nb-charcoal` | `#171e19`       | sezioni scure, testo su giallo     |
| `--nb-sage`     | `#b7c6c2`       | sezioni neutre, metriche           |
| bianco / nero   | `#fff` / `#000` | superfici e bordi                  |

Regole non negoziabili: bordi neri da **2px**, ombre **rigide senza blur**
(`4px 4px 0`, `8px 8px 0`, `12px 12px 0`), pulsanti con **pressione fisica**
(`transform: translate(4px, 4px)` con ombra che collassa).

## Tipografia

- **Cabinet Grotesk** — titoli, `strong`, numeri. Variabile, peso 800, `letter-spacing: -0.035em`.
- **Satoshi** — corpo e interfaccia. Variabile, peso 500.

Entrambi self-hosted con `next/font/local`, nessuna CDN runtime, `display: swap`.
File, provenienza, licenza e hash in `apps/web/src/fonts/README.md`.

## Accessibilità e confini

- Bersagli touch ≥ 44px su ogni controllo interattivo.
- `:focus-visible` con outline 3px (bianco sulle superfici scure).
- Il colore non è mai l'unico segnale: ogni esito viaggia con la sua etichetta.
- `prefers-reduced-motion` disattiva ogni animazione e transizione.
- Stampa: chrome nascosto, contenuti espansi, link con URL, superfici scure appiattite.

## Responsive

Breakpoint ripresi dall'anteprima: 1100px, 800px, 480px. Nessuna larghezza fissa di layout:
il contenitore usa `min(100% - gutter, 1280px)`.
