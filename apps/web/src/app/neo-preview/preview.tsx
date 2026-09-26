"use client";

import React, { useRef, useState } from "react";
import { AUDIT_DISCLAIMER, PRODUCT_NAME } from "@site-compliance/shared";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { SUPPORTED_COUNTRIES } from "../../lib/scan-ui/countries";
import {
  buildReportViewModel,
  cardMeta,
  FILTER_LABELS,
  filterCards,
  OUTCOME_PRIORITY,
  reportDownloadFilename,
  serializeReportPayload,
} from "../../lib/scan-ui/report-view";
import type { ReportFilter, ReportViewModel } from "../../lib/scan-ui/report-view";
import s from "./preview.module.css";

export const VIEWS = ["Homepage e form", "Scansione in corso", "Report terminale"] as const;
export const PHASES = [
  "Attesa",
  "Validazione della destinazione",
  "Raccolta delle evidenze",
  "Valutazione",
  "Finalizzazione",
] as const;
const controls = [
  ["↗", "HTTPS", "Trasporto, connessione TLS e presenza di HSTS."],
  ["▤", "Privacy", "Reperibilità dei riferimenti privacy nel contenuto statico."],
  ["◉", "Cookie", "Segnali statici delle interfacce di consenso, da verificare manualmente."],
  [
    "▦",
    "Dati aziendali",
    "Indicatori documentali osservabili, senza verificarne l’adeguatezza legale.",
  ],
  ["⌑", "Moduli", "Riferimenti privacy, scelte marketing e configurazione statica di invio."],
  ["≡", "Evidenze", "Osservazioni, valutazioni e limitazioni tenute distinte."],
];

export function NeoPreview({
  resource,
  initialView = 0,
}: {
  resource: ScanResourceV1;
  initialView?: number;
}) {
  const [view, setView] = useState(initialView);
  const main = useRef<HTMLElement>(null);
  const model = buildReportViewModel(resource);
  if (!model) return null;
  function show(next: number) {
    setView(next);
    main.current?.focus();
    window.scrollTo({ top: 0, behavior: "instant" });
  }
  return (
    <>
      <a className={s.skip} href="#neo-main">
        Salta al contenuto
      </a>
      <header className={s.header}>
        <button
          className={s.brand}
          onClick={() => show(0)}
          aria-label={`${PRODUCT_NAME}: homepage dell’anteprima`}
        >
          <span aria-hidden="true">ϟ</span>
          <span>{PRODUCT_NAME}</span>
        </button>
        <nav aria-label="Viste dell’anteprima" className={s.tabs}>
          {VIEWS.map((label, index) => (
            <button key={label} aria-pressed={view === index} onClick={() => show(index)}>
              {label}
            </button>
          ))}
        </nav>
        <button className={`${s.button} ${s.black} ${s.headerCta}`} onClick={() => show(0)}>
          Esplora il form ↗
        </button>
      </header>
      <main ref={main} tabIndex={-1} id="neo-main">
        <div className={s.lab}>Anteprima sperimentale · dati statici · nessuna scansione reale</div>
        {view === 0 && <Home model={model} onStart={() => show(1)} onReport={() => show(2)} />}
        {view === 1 && <Scan onReport={() => show(2)} />}
        {view === 2 && <Report model={model} resource={resource} onNew={() => show(0)} />}
      </main>
      <footer className={`${s.dark} ${s.footer}`}>
        <div className={s.wrap}>
          <strong>{PRODUCT_NAME}</strong>
          <p>Osservazioni tecniche. Spazio al giudizio umano.</p>
          <p>{AUDIT_DISCLAIMER}</p>
          <small>Font: Cabinet Grotesk e Satoshi — Indian Type Foundry / Fontshare.</small>
        </div>
      </footer>
    </>
  );
}

function Home({
  model,
  onStart,
  onReport,
}: {
  model: ReportViewModel;
  onStart: () => void;
  onReport: () => void;
}) {
  const [paused, setPaused] = useState(false);
  return (
    <>
      <section className={`${s.yellow} ${s.pattern}`}>
        <div className={`${s.wrap} ${s.hero}`}>
          <div>
            <span className={s.badge}>OSSERVARE. CAPIRE. APPROFONDIRE.</span>
            <h1>
              Il tuo sito,
              <br />
              sotto <span className={s.outline}>osservazione.</span>
            </h1>
            <p className={s.lead}>
              Dai segnali tecnici alle domande giuste. Esplora HTTPS, documenti e moduli con
              evidenze leggibili e limiti sempre in chiaro.
            </p>
            <div className={s.actions}>
              <a className={`${s.button} ${s.black}`} href="#neo-form">
                Imposta una scansione ↗
              </a>
              <button className={s.button} onClick={onReport}>
                Esplora il report ↓
              </button>
            </div>
            <p className={s.fine}>Un audit informativo. Nessuna certificazione di conformità.</p>
          </div>
          <div className={s.mockup}>
            <div className={s.browser}>
              <span aria-hidden="true">● ● ●</span>
              <span>REPORT / ANTEPRIMA</span>
            </div>
            <div className={s.mockBody}>
              <span className={s.badge}>! RACCOLTA PARZIALE</span>
              <h2>{model.hostname}</h2>
              <p>Il quadro osservato è incompleto. Serve una verifica umana.</p>
              <div className={s.mockMetrics}>
                <div>
                  <strong>{model.orderedCards.length}</strong>controlli
                </div>
                <div>
                  <strong>{model.presentationCounts.potential_concern}</strong>possibili criticità
                </div>
              </div>
              {model.orderedCards.slice(0, 2).map((card) => (
                <div className={s.mockRow} key={card.evaluationId}>
                  <span aria-hidden="true">↗</span>
                  <span>
                    {card.title}
                    <small>{card.outcomeLabel}</small>
                  </span>
                </div>
              ))}
              <button className={s.textButton} onClick={onReport}>
                Apri tutte le osservazioni ↗
              </button>
              <small>Fixture pubblica redatta · esempio statico</small>
            </div>
          </div>
        </div>
      </section>
      <div className={`${s.dark} ${s.marquee}`}>
        <div style={{ animationPlayState: paused ? "paused" : undefined }}>
          {[0, 1].map((copy) => (
            <span key={copy} aria-hidden={copy === 1 ? true : undefined}>
              {controls.map(([, title]) => (
                <span key={title}>✳ {title}</span>
              ))}
            </span>
          ))}
        </div>
        <button className={s.motionButton} aria-pressed={paused} onClick={() => setPaused(!paused)}>
          {paused ? "Riprendi animazione" : "Pausa animazione"}
        </button>
      </div>
      <section className={`${s.wrap} ${s.section}`}>
        <div className={s.sectionHead}>
          <span className={s.eyebrow}>01 / METTERE A FUOCO</span>
          <h2>
            Meno supposizioni.
            <br />
            Più elementi da leggere.
          </h2>
        </div>
        <div className={s.two}>
          <article className={`${s.card} ${s.sage}`}>
            <span className={s.badge}>IL PROBLEMA</span>
            <h3>Un’assenza non è una risposta.</h3>
            <p>Una pagina non trovata o un segnale non osservato non dimostrano conformità.</p>
            <ul>
              <li>× Il markup statico non racconta tutto.</li>
              <li>× La raccolta può essere incompleta.</li>
              <li>× Il contesto richiede giudizio umano.</li>
            </ul>
          </article>
          <article className={`${s.card} ${s.yellow}`}>
            <span className={s.badge}>IL METODO</span>
            <h3>Ogni osservazione, nel suo contesto.</h3>
            <p>Evidenze e valutazioni separate. Un punto di partenza per approfondire.</p>
            <ul>
              <li>↗ Fatti osservati e fonti consultabili.</li>
              <li>↗ Limiti visibili prima delle conclusioni.</li>
              <li>↗ Suggerimenti per la revisione manuale.</li>
            </ul>
          </article>
        </div>
      </section>
      <section className={`${s.yellow} ${s.section}`}>
        <div className={s.wrap}>
          <div className={s.sectionHead}>
            <span className={s.eyebrow}>02 / CAMPO DI OSSERVAZIONE</span>
            <h2>
              Cosa guardiamo.
              <br />E cosa resta da verificare.
            </h2>
          </div>
          <div className={s.three}>
            {controls.map(([icon, title, description]) => (
              <article className={s.card} key={title}>
                <span className={s.icon} aria-hidden="true">
                  {icon}
                </span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className={`${s.dark} ${s.section}`}>
        <div className={s.wrap}>
          <span className={s.eyebrow}>03 / COME FUNZIONA</span>
          <h2>Un percorso leggibile.</h2>
          <div className={s.three}>
            {[
              [
                "01",
                "Dichiara il contesto",
                "URL, sede legale e mercati: valori espliciti, mai dedotti dal dominio.",
              ],
              [
                "02",
                "Osserva i passaggi",
                "Attesa, raccolta, valutazione e finalizzazione. Senza percentuali arbitrarie.",
              ],
              [
                "03",
                "Approfondisci il report",
                "Leggi evidenze, criticità e limiti. Valuta cosa richiede una revisione qualificata.",
              ],
            ].map(([n, title, text]) => (
              <article className={s.step} key={n}>
                <span>{n}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section className={`${s.wrap} ${s.section}`}>
        <span className={s.eyebrow}>04 / DAL REPORT AL LAVORO</span>
        <h2>Uno strumento. Più letture.</h2>
        <div className={s.three}>
          {[
            [
              "ESPLORAZIONE TECNICA",
              "Individuare i segnali",
              "Esaminare trasporto, documenti e moduli nel perimetro raccolto.",
            ],
            [
              "REVISIONE MANUALE",
              "Preparare le domande",
              "Organizzare gli aspetti da approfondire con una persona qualificata.",
            ],
            [
              "DOCUMENTAZIONE",
              "Conservare il contesto",
              "Consultare fonti e limitazioni, stampare il report o scaricarne il JSON.",
            ],
          ].map(([tag, title, text], i) => (
            <article
              key={tag}
              className={`${s.card} ${i === 0 ? s.sage : i === 1 ? s.yellow : s.dark}`}
            >
              <span className={s.badge}>{tag}</span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>
      <section className={`${s.sage} ${s.section}`}>
        <div className={s.wrap}>
          <span className={s.eyebrow}>05 / PRINCIPI, NON PROMESSE</span>
          <h2>Limiti chiari. Fin dall’inizio.</h2>
          <div className={s.three}>
            {[
              [
                "Scansione passiva",
                "Nessuna compilazione o invio di moduli. Nessun accesso autenticato.",
              ],
              [
                "Dati minimizzati",
                "Le evidenze pubbliche non includono HTML grezzo, cookie o valori dei campi.",
              ],
              [
                "Nessuna AI runtime",
                "Controlli deterministici. Nessun modello AI durante le scansioni.",
              ],
            ].map(([title, text]) => (
              <article className={`${s.card} ${s.asymmetric}`} key={title}>
                <span aria-hidden="true">✳</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
      <section id="neo-form" className={`${s.yellow} ${s.pattern} ${s.section}`}>
        <div className={`${s.wrap} ${s.two}`}>
          <div>
            <span className={s.eyebrow}>06 / IL PUNTO DI PARTENZA</span>
            <h2>
              Partiamo
              <br />
              dal contesto.
            </h2>
            <p className={s.lead}>
              Tre dichiarazioni esplicite per definire l’ambito dell’osservazione.
            </p>
            <p>{AUDIT_DISCLAIMER}</p>
            <p className={s.badge}>Questa anteprima non invia dati.</p>
          </div>
          <PreviewForm onStart={onStart} />
        </div>
      </section>
    </>
  );
}

function PreviewForm({ onStart }: { onStart: () => void }) {
  const [worldwide, setWorldwide] = useState(false);
  const [markets, setMarkets] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  return (
    <form
      className={s.card}
      onSubmit={(event) => {
        event.preventDefault();
        if (!worldwide && markets.length === 0) {
          setError("Seleziona almeno un mercato oppure worldwide.");
          return;
        }
        setError("");
        onStart();
      }}
    >
      <h3>Imposta la scansione</h3>
      <p>
        Simulazione locale: il report successivo resta la fixture pubblica, indipendentemente dai
        valori inseriti.
      </p>
      <label className={s.field}>
        URL
        <input name="url" type="url" required placeholder="https://esempio.it" autoComplete="off" />
      </label>
      <label className={s.field}>
        Sede legale
        <select name="operatorCountry" required defaultValue="">
          <option value="" disabled>
            Seleziona il paese
          </option>
          {SUPPORTED_COUNTRIES.map((country) => (
            <option key={country.code} value={country.code}>
              {country.name} ({country.code})
            </option>
          ))}
        </select>
      </label>
      <fieldset>
        <legend>Mercati di destinazione</legend>
        <label className={s.check}>
          <input
            type="checkbox"
            checked={worldwide}
            onChange={(event) => {
              setWorldwide(event.target.checked);
              setMarkets([]);
            }}
          />
          Worldwide — tutti gli ambiti supportati
        </label>
        <p className={s.fine}>
          Worldwide non indica copertura mondiale: gli ambiti non supportati richiedono revisione.
        </p>
        {!worldwide && (
          <details className={s.market}>
            <summary>Seleziona mercati ({markets.length})</summary>
            <label className={s.field}>
              Cerca paese
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <div className={s.countryList}>
              {SUPPORTED_COUNTRIES.filter((country) =>
                `${country.name} ${country.code}`.toLowerCase().includes(search.toLowerCase()),
              ).map((country) => (
                <label className={s.check} key={country.code}>
                  <input
                    type="checkbox"
                    checked={markets.includes(country.code)}
                    onChange={(event) =>
                      setMarkets(
                        event.target.checked
                          ? [...markets, country.code]
                          : markets.filter((code) => code !== country.code),
                      )
                    }
                  />
                  {country.name} ({country.code})
                </label>
              ))}
            </div>
          </details>
        )}
        <p aria-live="polite">
          {worldwide ? "worldwide" : markets.join(", ") || "Nessun mercato selezionato"}
        </p>
      </fieldset>
      {error && <p role="alert">! {error}</p>}
      <button className={`${s.button} ${s.black}`} type="submit">
        Avvia scansione ↗
      </button>
      <p className={s.fine}>Solo una simulazione visiva. Nessuna richiesta viene inviata.</p>
    </form>
  );
}

function Scan({ onReport }: { onReport: () => void }) {
  const [phase, setPhase] = useState(0);
  const [condition, setCondition] = useState("running");
  return (
    <section className={`${s.yellow} ${s.pattern} ${s.section} ${s.scan}`}>
      <div className={s.wrap}>
        <span className={s.eyebrow}>SCANSIONE / SIMULAZIONE DETERMINISTICA</span>
        <h1>
          Ogni passaggio,
          <br />
          in chiaro.
        </h1>
        <div className={s.two}>
          <div className={s.card}>
            <span className={s.badge}>↻ STATO DELLA SCANSIONE</span>
            <h2 aria-live="polite">
              {condition === "timeout"
                ? "Attesa prolungata"
                : condition === "error"
                  ? "Errore di scansione"
                  : PHASES[phase]}
            </h2>
            <p>
              {condition === "timeout"
                ? "La verifica richiede più tempo del previsto ed è stata interrotta qui."
                : condition === "error"
                  ? "Servizio temporaneamente non disponibile. Riprova più tardi."
                  : "Questa simulazione avanza solo quando premi Aggiorna stato. Non è in corso alcuna raccolta."}
            </p>
            <button
              className={`${s.button} ${s.black}`}
              onClick={() => {
                if (condition !== "running") {
                  setCondition("running");
                  return;
                }
                if (phase < PHASES.length - 1) setPhase(phase + 1);
                else onReport();
              }}
            >
              Aggiorna stato ↗
            </button>
            <div className={s.actions}>
              <button className={s.button} onClick={() => setCondition("timeout")}>
                Mostra timeout
              </button>
              <button className={s.button} onClick={() => setCondition("error")}>
                Mostra errore
              </button>
            </div>
            <p className={s.fine}>
              Il pulsante ripristina lo stato simulato dopo timeout o errore. Alla fine apre il
              report statico.
            </p>
          </div>
          <ol className={s.timeline}>
            {PHASES.map((label, index) => (
              <li
                key={label}
                aria-current={condition === "running" && index === phase ? "step" : undefined}
              >
                <span aria-hidden="true">{index < phase ? "✓" : index === phase ? "→" : "○"}</span>
                <div>
                  <strong>{label}</strong>
                  <small>
                    {index < phase
                      ? "Passaggio simulato completato"
                      : index === phase
                        ? "Passaggio corrente"
                        : "In attesa"}
                  </small>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function Report({
  model,
  resource,
  onNew,
}: {
  model: ReportViewModel;
  resource: ScanResourceV1;
  onNew: () => void;
}) {
  const [filter, setFilter] = useState<ReportFilter>("all");
  function download() {
    const url = URL.createObjectURL(
      new Blob([serializeReportPayload(resource)], { type: "application/json" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = reportDownloadFilename(resource.id);
    anchor.click();
    URL.revokeObjectURL(url);
  }
  return (
    <div className={s.report}>
      <section className={`${s.yellow} ${s.section}`}>
        <div className={s.wrap}>
          <div className={s.reportTop}>
            <div>
              <span className={s.eyebrow}>REPORT TECNICO / FIXTURE PUBBLICA REDATTA</span>
              <h1>{model.hostname}</h1>
              <p>
                {model.finishedAt} · Catalogo {model.catalogVersion}
              </p>
            </div>
            <div className={`${s.actions} ${s.noPrint}`}>
              <button className={s.button} onClick={() => window.print()}>
                Stampa ↗
              </button>
              <button className={s.button} onClick={download}>
                Scarica report (JSON) ↓
              </button>
              <button className={`${s.button} ${s.black}`} onClick={onNew}>
                Nuova scansione ↗
              </button>
            </div>
          </div>
          {model.coverage.partialEvidence && (
            <aside className={`${s.card} ${s.coverage}`}>
              <strong>! RACCOLTA PARZIALE</strong>
              <h2>La raccolta delle osservazioni non è completa.</h2>
              <p>
                I risultati descrivono solo l’ambito osservato. Un’assenza statica non dimostra
                conformità né esclude rischi.
              </p>
              {model.coverage.warnings.map((warning) => (
                <p key={warning}>{warning}</p>
              ))}
            </aside>
          )}
        </div>
      </section>
      <section className={`${s.dark} ${s.section}`}>
        <div className={s.wrap}>
          <span className={s.eyebrow}>IL QUADRO OSSERVATO</span>
          <h2>Da leggere con attenzione.</h2>
          <p className={s.lead}>{model.overall.message}</p>
          <div className={s.actions}>
            <span className={s.badge}>
              ! Rischio tecnico massimo: {model.maxRisk ?? "Non determinato"}
            </span>
            <span className={s.badge}>
              ↗ Verifica umana:{" "}
              {model.requiresHumanReview ? "necessaria" : "non richiesta dai controlli"}
            </span>
          </div>
          <div className={s.kpis}>
            {OUTCOME_PRIORITY.map((key) => (
              <div key={key}>
                <strong>{model.presentationCounts[key]}</strong>
                <span>{FILTER_LABELS[key]}</span>
              </div>
            ))}
          </div>
          <p>{model.orderedCards.length} controlli · ogni esito compare in una sola categoria.</p>
        </div>
      </section>
      <section className={`${s.wrap} ${s.section}`}>
        <span className={s.eyebrow}>OSSERVAZIONI / APRI I DETTAGLI</span>
        <h2>Dentro ogni controllo.</h2>
        <div className={`${s.filters} ${s.noPrint}`} role="group" aria-label="Filtra gli esiti">
          {(["all", ...OUTCOME_PRIORITY] as const).map((key) => (
            <button
              className={s.button}
              key={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {FILTER_LABELS[key]} (
              {key === "all" ? model.orderedCards.length : model.presentationCounts[key]})
            </button>
          ))}
        </div>
        <p aria-live="polite">
          {filterCards(model.orderedCards, filter).length} controlli visualizzati
        </p>
        {filterCards(model.orderedCards, filter).map((card) => (
          <details
            className={s.audit}
            key={card.evaluationId}
            data-outcome={card.presentationOutcome}
          >
            <summary>
              <span aria-hidden="true">↗</span>
              <span>
                <strong>{card.title}</strong>
                <small>{card.outcomeLabel}</small>
              </span>
              <span className={s.jurisdiction}>{card.jurisdiction}</span>
            </summary>
            <div className={s.auditBody}>
              <p>{card.explanation}</p>
              <p>{card.rationale}</p>
              {card.note && <p className={s.note}>ⓘ {card.note}</p>}
              <p>{cardMeta(card)}</p>
              {card.originalOutcomeLabel && (
                <p>Esito originale del catalogo: {card.originalOutcomeLabel}</p>
              )}
              {card.applicability && (
                <p>
                  Applicabilità: {card.applicability.status} · {card.applicability.reason}
                </p>
              )}
              {card.suggestions.length > 0 && (
                <>
                  <h3>Suggerimenti</h3>
                  <ul>
                    {card.suggestions.map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                </>
              )}
              <h3>Fonti</h3>
              {card.sources.length ? (
                <ul>
                  {card.sources.map((source) => (
                    <li key={source.url}>
                      <a href={source.url} target="_blank" rel="noopener noreferrer">
                        {source.label} ↗
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Nessuna fonte associata al controllo.</p>
              )}
            </div>
          </details>
        ))}
      </section>
      <section className={`${s.sage} ${s.section}`}>
        <div className={`${s.wrap} ${s.two}`}>
          <div>
            <span className={s.eyebrow}>PASSI SUCCESSIVI</span>
            <h2>Una traccia per approfondire.</h2>
            <ol className={s.suggestions}>
              {model.suggestions.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ol>
          </div>
          <div className={s.card}>
            <span className={s.badge}>! LIMITAZIONI</span>
            <h2>Il perimetro conta.</h2>
            <ul>
              {model.limitations.map((item) => (
                <li key={item.key}>{item.text}</li>
              ))}
              {model.unknownLimitations.map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>
      <section className={`${s.wrap} ${s.section}`}>
        <details className={s.audit}>
          <summary>↗ Dettagli tecnici e provenienza</summary>
          <div className={s.auditBody}>
            <dl>
              {[
                ["Motore", model.technical.engineVersion],
                ["Registro giurisdizioni", model.technical.jurisdictionRegistryVersion],
                ["Valutazione", model.technical.evaluatedAt],
                ["Evidenze", model.technical.evidenceCount],
                ["Regole considerate", model.technical.consideredRules],
                ["Applicate", model.technical.appliedRules],
                ["Non applicabili", model.technical.notApplicableRules],
                ["Non determinate", model.technical.undeterminedRules],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <p>
              Anteprima costruita esclusivamente con la fixture pubblica redatta già presente nel
              progetto. Il download conserva il payload originale.
            </p>
          </div>
        </details>
        <p>{model.disclaimer}</p>
      </section>
    </div>
  );
}
