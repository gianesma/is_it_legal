"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { AUDIT_DISCLAIMER, PRODUCT_NAME } from "@site-compliance/shared";
import { useRouter } from "next/navigation";
import {
  Alert,
  BrandGlyph,
  Button,
  Field,
  PillHeader,
  Select,
  StatusPill,
  TextInput,
} from "@site-compliance/ui";
import { submitScan } from "../lib/scan-ui/client";
import { SUPPORTED_COUNTRIES } from "../lib/scan-ui/countries";
import type { TargetMarketSelection } from "../lib/scan-ui/countries";
import { MarketSelector } from "../lib/scan-ui/market-selector";
import { SCAN_PHASE_LABELS } from "../lib/scan-ui/summary";

type Flow =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "message"; level: "info" | "error"; text: string };

/** Scan lifecycle progression, shared by the status area. */
const PHASE_ORDER = [
  "waiting",
  "validating_target",
  "collecting_evidence",
  "evaluating",
  "finalizing",
] as const;

/** What the scanner observes — the field of observation, stated before any run. */
const CONTROLS = [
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
] as const;

export default function HomePage() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [operatorCountry, setOperatorCountry] = useState("");
  const [marketCodes, setMarketCodes] = useState<string[]>([]);
  const [worldwide, setWorldwide] = useState(false);
  const [flow, setFlow] = useState<Flow>({ kind: "idle" });
  const [paused, setPaused] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const busy = flow.kind === "submitting";
  const canSubmit =
    url.trim() !== "" && operatorCountry !== "" && (worldwide || marketCodes.length > 0) && !busy;

  const selection: TargetMarketSelection = worldwide
    ? { kind: "worldwide" }
    : { kind: "countries", codes: marketCodes };

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSubmit) return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setFlow({ kind: "submitting" });
    const idempotencyKey = crypto.randomUUID();
    const result = await submitScan(
      { url: url.trim(), operatorCountry, targetMarkets: selection },
      idempotencyKey,
      { signal: controller.signal },
    );
    if (controller.signal.aborted) return;
    switch (result.kind) {
      case "accepted":
        router.push(`/scans/${encodeURIComponent(result.scanId)}`);
        break;
      case "problem":
        setFlow({
          kind: "message",
          level: "error",
          text: `${result.title}. ${result.detail}`,
        });
        break;
      case "disabled":
        setFlow({
          kind: "message",
          level: "info",
          text: "Le scansioni non sono ancora disponibili su questa istanza.",
        });
        break;
      case "unavailable":
        setFlow({
          kind: "message",
          level: "error",
          text: "Servizio temporaneamente non disponibile. Riprova più tardi.",
        });
        break;
      case "cancelled":
        break;
    }
  }

  return (
    <div className="nb-root nb-offset">
      <a className="nb-skip" href="#contenuto">
        Salta al contenuto
      </a>

      <PillHeader
        brand={
          <>
            <BrandGlyph />
            <span>{PRODUCT_NAME}</span>
          </>
        }
        nav={
          <>
            <a href="#scansione">Verifica</a>
            <a href="#metodo">Come funziona</a>
          </>
        }
        action={
          <a className="nb-button nb-button-black" href="#scansione">
            Avvia verifica ↗
          </a>
        }
      />

      <main id="contenuto">
        <section className="nb-yellow nb-pattern">
          <div className="nb-wrap nb-hero">
            <div>
              <span className="nb-badge">OSSERVARE. CAPIRE. APPROFONDIRE.</span>
              <h1>
                Il tuo sito,
                <br />
                sotto <span className="nb-outline">osservazione.</span>
              </h1>
              <p className="nb-lead">
                Dai segnali tecnici alle domande giuste. Esplora HTTPS, documenti e moduli con
                evidenze leggibili e limiti sempre in chiaro.
              </p>
              <div className="nb-button-row">
                <a className="nb-button nb-button-black" href="#scansione">
                  Imposta una scansione ↗
                </a>
              </div>
              <p className="nb-fine">Un audit informativo. Nessuna certificazione di conformità.</p>
            </div>
            <ScanConsole flow={flow} />
          </div>
        </section>

        <div className="nb-dark nb-marquee">
          <div style={{ animationPlayState: paused ? "paused" : undefined }}>
            {[0, 1].map((copy) => (
              <span key={copy} aria-hidden={copy === 1 ? true : undefined}>
                {CONTROLS.map(([, title]) => (
                  <span key={title}>✳ {title}</span>
                ))}
              </span>
            ))}
          </div>
          <button
            type="button"
            className="nb-motion-button"
            aria-pressed={paused}
            onClick={() => setPaused(!paused)}
          >
            {paused ? "Riprendi animazione" : "Pausa animazione"}
          </button>
        </div>

        <section id="fuoco" className="nb-wrap nb-section">
          <div className="nb-section-head">
            <span className="nb-eyebrow">01 / METTERE A FUOCO</span>
            <h2>
              Meno supposizioni.
              <br />
              Più elementi da leggere.
            </h2>
          </div>
          <div className="nb-two">
            <article className="nb-card nb-sage">
              <span className="nb-badge">IL PROBLEMA</span>
              <h3>Un’assenza non è una risposta.</h3>
              <p>Una pagina non trovata o un segnale non osservato non dimostrano conformità.</p>
              <ul>
                <li>× Il markup statico non racconta tutto.</li>
                <li>× La raccolta può essere incompleta.</li>
                <li>× Il contesto richiede giudizio umano.</li>
              </ul>
            </article>
            <article className="nb-card nb-yellow">
              <span className="nb-badge">IL METODO</span>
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

        <section id="campo" className="nb-yellow nb-section">
          <div className="nb-wrap">
            <div className="nb-section-head">
              <span className="nb-eyebrow">02 / CAMPO DI OSSERVAZIONE</span>
              <h2>
                Cosa guardiamo.
                <br />E cosa resta da verificare.
              </h2>
            </div>
            <div className="nb-three">
              {CONTROLS.map(([icon, title, description]) => (
                <article className="nb-card" key={title}>
                  <span className="nb-icon" aria-hidden="true">
                    {icon}
                  </span>
                  <h3>{title}</h3>
                  <p>{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="metodo" className="nb-dark nb-section">
          <div className="nb-wrap">
            <span className="nb-eyebrow">03 / COME FUNZIONA</span>
            <h2>Un percorso leggibile.</h2>
            <div className="nb-three">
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
                <article className="nb-step" key={n}>
                  <span>{n}</span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="lavoro" className="nb-wrap nb-section">
          <span className="nb-eyebrow">04 / DAL REPORT AL LAVORO</span>
          <h2>Uno strumento. Più letture.</h2>
          <div className="nb-three">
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
                className={`nb-card ${i === 0 ? "nb-sage" : i === 1 ? "nb-yellow" : "nb-dark"}`}
              >
                <span className="nb-badge">{tag}</span>
                <h3>{title}</h3>
                <p>{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="principi" className="nb-sage nb-section">
          <div className="nb-wrap">
            <span className="nb-eyebrow">05 / PRINCIPI, NON PROMESSE</span>
            <h2>Limiti chiari. Fin dall’inizio.</h2>
            <div className="nb-three">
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
                <article className="nb-card nb-asymmetric" key={title}>
                  <span aria-hidden="true">✳</span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="scansione" className="nb-yellow nb-pattern nb-section">
          <div className="nb-wrap nb-two">
            <div>
              <span className="nb-eyebrow">06 / IL PUNTO DI PARTENZA</span>
              <h2>
                Partiamo
                <br />
                dal contesto.
              </h2>
              <p className="nb-lead">
                Tre dichiarazioni esplicite per definire l’ambito dell’osservazione.
              </p>
              <p>{AUDIT_DISCLAIMER}</p>
            </div>

            <form className="nb-card" onSubmit={onSubmit}>
              <h3>Imposta la scansione</h3>
              <Field id="website-url" label="URL del sito">
                <TextInput
                  id="website-url"
                  name="url"
                  type="url"
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://example.com"
                  autoComplete="url"
                  required
                />
              </Field>
              <Field id="legal-country" label="Paese della sede legale">
                <Select
                  id="legal-country"
                  value={operatorCountry}
                  onChange={(event) => setOperatorCountry(event.target.value)}
                  required
                >
                  <option value="">Seleziona il paese</option>
                  {SUPPORTED_COUNTRIES.map((country) => (
                    <option key={country.code} value={country.code}>
                      {country.name} ({country.code})
                    </option>
                  ))}
                </Select>
              </Field>
              <fieldset>
                <legend>Paesi o mercati di destinazione</legend>
                <MarketSelector
                  worldwide={worldwide}
                  onWorldwideChange={(value) => {
                    setWorldwide(value);
                    if (value) setMarketCodes([]);
                  }}
                  markets={marketCodes}
                  onMarketsChange={setMarketCodes}
                />
              </fieldset>

              <Button type="submit" disabled={!canSubmit} loading={busy} size="lg">
                {busy ? "Scansione in corso…" : "Avvia scansione"}
              </Button>
              <p className="nb-fine">{AUDIT_DISCLAIMER}</p>

              <div id="scan-status" aria-live="polite">
                {flow.kind === "submitting" && (
                  <p>
                    <StatusPill state="running" label="Invio della richiesta…" />
                  </p>
                )}
                {flow.kind === "message" && (
                  <Alert variant={flow.level === "error" ? "danger" : "info"}>
                    <p>{flow.text}</p>
                  </Alert>
                )}
              </div>
            </form>
          </div>
        </section>
      </main>

      <footer className="nb-dark nb-footer">
        <div className="nb-wrap">
          <strong>{PRODUCT_NAME}</strong>
          <p>Osservazioni tecniche. Spazio al giudizio umano.</p>
          <p>{AUDIT_DISCLAIMER}</p>
          <small>Font: Cabinet Grotesk e Satoshi — Indian Type Foundry / Fontshare.</small>
        </div>
      </footer>
    </div>
  );
}

/** Presentation only: accepted jobs are followed on their dedicated route. */
function ScanConsole({ flow }: { flow: Flow }) {
  return (
    <div className="nb-console">
      <div className="nb-console-bar">
        <span aria-hidden="true">● ● ●</span>
        <span>IL PERCORSO</span>
      </div>
      <div className="nb-console-body">
        <span className="nb-badge">NESSUNA SCANSIONE IN CORSO</span>
        <h2>Dalla richiesta alle osservazioni.</h2>
        <p>Segui i passaggi e consulta il report in una pagina dedicata alla tua scansione.</p>
        <ol className="nb-timeline">
          {PHASE_ORDER.map((phase) => (
            <li key={phase}>
              <span aria-hidden="true">○</span>
              <strong>{SCAN_PHASE_LABELS[phase] ?? phase}</strong>
            </li>
          ))}
        </ol>
        {flow.kind === "submitting" && <p>Invio della richiesta…</p>}
      </div>
    </div>
  );
}
