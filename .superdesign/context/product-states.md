# Existing functional states and display data

Source inventory: apps/web/src/app/page.tsx, lib/scan-ui/{report-view,summary,
report-i18n,countries,preview-fixture}.ts. This compact projection replaces pure
network/data logic in the design payload, not any visual render source.

## Prototype boundary

ONE draft contains the whole experience. Use a small labelled `Stati anteprima`
switcher (outside product chrome) to inspect idle/form, sending, queued/running,
message and report states. No backend calls, no real scanning, no external site
visit. All fixtures are illustrative and must be labelled `Dati dimostrativi`.
Default to actual homepage/form; report must be directly reachable in preview.
No false impression of scanning a typed real site. Production functionality is
documented below; preview interactions operate locally only.

## Home/form

Product name site-compliance-scanner. Navigation: Verifica -> #scansione;
Come funziona -> #servizio; action Avvia verifica -> #scansione.
Badge: osservazioni tecniche · nessun verdetto legale.
Headline: Verifica il sito in pochi secondi, con prove e limiti dichiarati.
Body: Audit tecnico di siti web pubblicamente accessibili: fatti osservati, prove,
regole applicate e possibili rischi di non conformità, con l'indicazione degli
elementi che richiedono una verifica umana.
Fields: URL del sito; Paese della sede legale; Paesi o mercati di destinazione.
URL placeholder https://example.com. Native URL input. Existing initial country
IT; markets empty, worldwide false. Submit disabled until URL nonempty, country
selected, and at least one market or worldwide, and not busy. All are user
declarations, never inferred from URL. Show country names and codes from countries.ts.
Worldwide label: Mercato mondiale (worldwide).
Warning: Ambito esteso soggetto a revisione: non significa copertura mondiale.
Worldwide clears and disables individual markets; searchable expanded country
checkbox list, count, svuota action, empty search result. All keyboard-operable.
Button: Avvia scansione / Scansione in corso… while busy.
Disclaimer: Audit informativo: non costituisce consulenza legale né certificazione di conformità.
Three method notes: Scansione passiva — Nessuna interazione con il sito analizzato.
Dati minimizzati — Solo osservazioni pubbliche e redatte.
Nessuna AI runtime — Regole deterministiche e documentate.

## Lifecycle and recovery copy

submitting: Invio della richiesta…
accepted awaiting data: Richiesta accettata, in attesa dello stato…
queued: In coda; running: In corso; completed: Completata;
partial: Completata con limitazioni; failed: Non completata.
Five ordered phases: In attesa di elaborazione; Verifica della destinazione;
Raccolta delle osservazioni; Valutazione dei controlli; Finalizzazione del report.
Final phase: Completata. Progress reflects phases only, no fabricated percentage.
Disabled service: Le scansioni non sono ancora disponibili su questa istanza.
Unavailable: Servizio temporaneamente non disponibile. Riprova più tardi.
Not found: La scansione richiesta non è più disponibile.
Timeout: La verifica richiede più tempo del previsto ed è stata interrotta qui.
Lo stato della scansione non è andato perso.
Timeout/error with existing scan ID offers Aggiorna stato for the SAME job,
never creates another scan. Failure offers Nuova scansione; fallback:
La scansione non ha prodotto un report consultabile.
Sanitized API title/detail messages can render in the existing alert. No invented
backend reason or raw stack. Reset aborts watching and returns to form.

## Terminal report structure and semantics

Sticky actions: Stampa; Scarica report (JSON); Nuova scansione. Download original
public resource (prototype may download its explicitly synthetic fixture).
Header hostname, finish date, lifecycle status, catalog version, overall level,
technical risk and human-review flag. Unknown hostname: Destinazione non disponibile.
Partial warning precedes positive readings:
Raccolta parziale — La raccolta delle osservazioni non è completa: gli esiti qui
sotto non rappresentano una copertura totale del sito.

Seven mutually exclusive categories in priority order:

| key                    | Filter                | Outcome                           |
| ---------------------- | --------------------- | --------------------------------- |
| potential_concern      | Possibili criticità   | Possibile aspetto di attenzione   |
| technical_error        | Tecnici               | Controllo non riuscito            |
| manual_review_required | Revisione manuale     | Richiede verifica umana           |
| inconclusive           | Inconclusivi          | Esito non determinato             |
| not_observed_static    | Senza segnali statici | Nessun segnale statico osservato  |
| no_concern_observed    | Senza rilievi         | Nessun problema tecnico osservato |
| not_applicable         | Non applicabili       | Controllo non applicabile         |

Tutti is exactly the sum of these seven counts. Include zero-count categories.
The attention section includes concern, technical_error, manual_review and
inconclusive regardless of selected report theme filter. No double-counting.
Sections: Cosa richiede attenzione; Trasporto e HTTPS; Privacy; Cookie e consenso;
Dati aziendali; Moduli; Altri controlli (only when present); Suggerimenti;
Limitazioni della raccolta; limitazioni tecniche non riconosciute (testo originale);
dettagli tecnici; disclaimer. Preserve empty-filter feedback.

Each rule shows title, rule ID, structured jurisdiction (Unione europea, Regno
Unito, Baseline tecnica globale), technical risk, confidence, human review flag,
outcome, explanation, rationale, original catalog outcome if different,
applicability, note, suggestions when relevant, source links. Display facts and
interpretations separately. Never turn static absence into a pass or remediation.
Static absence note: Limite statico: l'assenza di un segnale nel markup non prova
nulla e richiede una verifica dinamica o manuale, non una correzione.
Technical metadata: Motore; Registro giurisdizioni; Valutazione; Osservazioni
raccolte; Regole considerate; Regole applicate; Regole non applicabili;
Regole indeterminate. Preserve unknown text rather than inventing translations.

Overall labels/messages:

- Richiede attenzione: Sono stati osservati aspetti che richiedono attenzione:
  nessuna conclusione automatica, è necessaria una revisione qualificata.
- Controlli incompleti: Alcuni controlli non sono stati completati per un errore
  tecnico: il quadro osservato è incompleto.
- Verifica umana necessaria: Alcuni aspetti richiedono una verifica umana prima
  di ogni conclusione.
- Nessun rilievo osservato: Nessun problema tecnico osservato nei controlli
  applicati: il quadro non sostituisce una valutazione qualificata e non esclude
  rischi fuori dall'ambito osservato.
- Osservazione statica limitata: Per diversi controlli non è stato osservato alcun
  segnale statico: il quadro si limita al markup statico e non permette conclusioni
  né conferme.

## Same fixture for all three drafts

Use reserved example.com (no request), 21 settembre 2026, catalogo 1.4.0,
Completata con limitazioni. Counts reflect the existing local synthetic fixture:
21 total = 5 potential concerns + 0 technical errors + 4 manual reviews +
0 inconclusive + 6 static absence + 4 without concerns + 2 not applicable.
Max observed technical risk Rischio tecnico basso; human review required.
Use the existing 21 rule IDs/titles below and same details across drafts, not
made-up audit results. Sources may be labelled illustrative and must not imply
a legal conclusion; do not fetch any source.

| Group             | Title                                                  | Jurisdiction             | category               |
| ----------------- | ------------------------------------------------------ | ------------------------ | ---------------------- |
| Trasporto e HTTPS | La destinazione finale usa HTTPS                       | Baseline tecnica globale | no_concern_observed    |
| Trasporto e HTTPS | Connessione TLS verificata osservata                   | Baseline tecnica globale | no_concern_observed    |
| Trasporto e HTTPS | Intestazione HSTS presente su HTTPS                    | Baseline tecnica globale | no_concern_observed    |
| Trasporto e HTTPS | Nessun downgrade da HTTPS a HTTP osservato             | Baseline tecnica globale | not_applicable         |
| Dati aziendali    | Indicatori aziendali                                   | Unione europea           | not_observed_static    |
| Dati aziendali    | Reperibilità delle informazioni aziendali              | Unione europea           | not_observed_static    |
| Dati aziendali    | Indicatori aziendali                                   | Regno Unito              | not_observed_static    |
| Dati aziendali    | Reperibilità delle informazioni aziendali              | Regno Unito              | not_observed_static    |
| Cookie e consenso | Interfaccia di consenso (banner/CMP)                   | Unione europea           | not_observed_static    |
| Cookie e consenso | Reperibilità dell'informativa cookie                   | Unione europea           | potential_concern      |
| Cookie e consenso | Interfaccia di consenso (banner/CMP)                   | Regno Unito              | not_observed_static    |
| Cookie e consenso | Reperibilità dell'informativa cookie                   | Regno Unito              | no_concern_observed    |
| Moduli            | Scelte di marketing nei moduli                         | Unione europea           | manual_review_required |
| Moduli            | Reperibilità dell'informativa privacy presso il modulo | Unione europea           | manual_review_required |
| Moduli            | Scelte di marketing nei moduli                         | Regno Unito              | manual_review_required |
| Moduli            | Reperibilità dell'informativa privacy presso il modulo | Regno Unito              | manual_review_required |
| Moduli            | Configurazione di invio dei moduli                     | Baseline tecnica globale | not_applicable         |
| Privacy           | Contatti e accesso privacy                             | Unione europea           | potential_concern      |
| Privacy           | Reperibilità dell'informativa privacy                  | Unione europea           | potential_concern      |
| Privacy           | Contatti e accesso privacy                             | Regno Unito              | potential_concern      |
| Privacy           | Reperibilità dell'informativa privacy                  | Regno Unito              | potential_concern      |

Generic synthetic rationale from existing fixture: Osservazione statica raccolta
durante la scansione; nessun verdetto. Do not imply real observation on example.com.
Reuse exact rule-specific copy and limitations from report-i18n.ts. Print light,
expanded disclosures and source URLs. No extra metrics, scores or fictitious tools.
