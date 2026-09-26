# Routes and rendered branches

Next.js App Router; no separate router configuration. All visual pages use `apps/web/src/app/layout.tsx` plus `globals.css`.

| URL                    | Source                                          | Actual rendering                                                                                                                            |
| ---------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| /                      | apps/web/src/app/page.tsx                       | Only production UI route: homepage, declaration form, async status/messages, completed or partial ReportView, failed fallback.              |
| /preview               | apps/web/src/app/preview/page.tsx               | Dev-only public redacted report fixture. Requires development and SCAN_PREVIEW_REPORT=1; otherwise notFound. Same ReportView as production. |
| /api/v1/scans          | apps/web/src/app/api/v1/scans/route.ts          | API, not a UI page. Do not invoke or change.                                                                                                |
| /api/v1/scans/[scanId] | apps/web/src/app/api/v1/scans/[scanId]/route.ts | API, not a UI page. Do not invoke or change.                                                                                                |
| /api/health/live       | apps/web/src/app/api/health/live/route.ts       | Health endpoint, not a UI page.                                                                                                             |
| /api/health/ready      | apps/web/src/app/api/health/ready/route.ts      | Readiness endpoint, not a UI page.                                                                                                          |

## Homepage and form

Product name: site-compliance-scanner. Tagline: analisi tecnica dei requisiti web. Navigation anchors Verifica → #scansione, Come funziona → #servizio and Avvia verifica. Hero: “Verifica il sito in pochi secondi, con prove e limiti dichiarati.” Eyebrow: “osservazioni tecniche · nessun verdetto legale”. Preserve the introductory audit explanation and three service promises: Scansione passiva, Dati minimizzati, Nessuna AI runtime.

URL del sito, Paese della sede legale, Paesi o mercati di destinazione are the form's three semantic declarations. URL placeholder https://example.com. Supported choices are EU27 and GB from countries.ts. Worldwide clears countries and disables the country panel; warning: “Ambito esteso soggetto a revisione: non significa copertura mondiale.” The panel supports country name/code search, toggles, selected count, clear and no matches. Start action disabled when URL/country/markets missing or busy. Source presently initializes country to IT; preserve this in the exact reproduction, but fresh designs must require an explicit declaration per project instructions, never infer country from URL or markets. This note is a design constraint, not a production code change.

Disclaimer: “Audit informativo: non costituisce consulenza legale né certificazione di conformità.”

## Lifecycle and error states

- idle: form with disabled submit until requirements are met.
- submitting: “Invio della richiesta…” and loading/disabled “Scansione in corso…”.
- watching with no resource: “Richiesta accettata, in attesa dello stato…”, in-coda label.
- watching with resource: actual status and phase labels, deterministic phase position, five ordered phase chips. No countdown or invented elapsed/percentage result.
- phases: In attesa di elaborazione; Verifica della destinazione; Raccolta delle osservazioni; Valutazione dei controlli; Finalizzazione del report.
- status labels: In coda, In corso, Completata, Completata con limitazioni, Non completata.
- service disabled: “Le scansioni non sono ancora disponibili su questa istanza.”
- unavailable: “Servizio temporaneamente non disponibile. Riprova più tardi.”
- not found: “La scansione richiesta non è più disponibile.”
- polling timeout: preserve “La verifica richiede più tempo del previsto ed è stata interrotta qui. Lo stato della scansione non è andato perso.” and Aggiorna stato for the same job, never resubmit.
- problem response: title and detail shown as error.
- failed terminal: sanitized error message or “La scansione non ha prodotto un report consultabile.” plus Nuova scansione.
- completed/partial terminal: ReportView; reset returns idle, retaining field values as current source does.

## Report requirements

Sticky hostname/action strip with Stampa, Scarica report (JSON), Nuova scansione. Partial-collection warning precedes any positive summary. Summary includes hostname, date, job status, catalog version, overall qualified message, maximum technical risk and human-review flag. Seven mutually exclusive presentation outcome counts and matching filters: Possibili criticità, Tecnici, Revisione manuale, Inconclusivi, Senza segnali statici, Senza rilievi, Non applicabili; plus Tutti. Counts must add up, never convert to legal compliance score. “Cosa richiede attenzione” remains visible and themes group controls into Trasporto e HTTPS, Privacy, Cookie e consenso, Dati aziendali, Moduli, Altri controlli. Empty filters have explicit state. Expandable rules preserve title, identifier, structured jurisdiction, risk/confidence/human-review metadata, original outcome when reclassified, applicability, rationale, static-absence note, suggestions and HTTPS source links. Suggestions only for attention outcomes; static absence is not success or corrective instruction. Limitations include translated known text and unknown original text. Technical details retain engine, registry, evaluation time, evidence/considered/applied/nonapplicable/undetermined counts. Repeat disclaimer. Print hides chrome, opens all details and prints source URLs; JSON remains exact public payload.

## Accessibility and responsive

Native form and disclosures; explicit labels, aria-live polite status, role alert for errors, aria-busy and disabled loading, aria-pressed category filters and aria-expanded market selector; visible 2px offset focus; 44px minimum interactive targets; color plus text for every outcome. No large horizontal overflow, break long hostnames/identifiers, wrapping actions/filters, one column below 640px. Honor prefers-reduced-motion. Inter only; system monospace only for technical data when necessary.
