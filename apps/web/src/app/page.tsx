"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { AUDIT_DISCLAIMER, PRODUCT_NAME } from "@site-compliance/shared";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import {
  Alert,
  Badge,
  Button,
  Card,
  Field,
  Select,
  Section,
  Steps,
  TextInput,
} from "@site-compliance/ui";
import { readScan, submitScan } from "../lib/scan-ui/client";
import { watchScan } from "../lib/scan-ui/polling";
import { SUPPORTED_COUNTRIES } from "../lib/scan-ui/countries";
import type { TargetMarketSelection } from "../lib/scan-ui/countries";
import {
  isTerminalScan,
  OUTCOME_LABELS,
  SCAN_PHASE_LABELS,
  SCAN_STATUS_LABELS,
  summarizeScanResource,
} from "../lib/scan-ui/summary";
import type { ScanSummaryView } from "../lib/scan-ui/summary";

type Flow =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "watching"; resource: ScanResourceV1 | null }
  | { kind: "done"; resource: ScanResourceV1; summary: ScanSummaryView | null }
  | { kind: "message"; level: "info" | "error"; text: string; scanId?: string };

/** Scan lifecycle progression, shared by the status area. */
const PHASE_ORDER = [
  "waiting",
  "validating_target",
  "collecting_evidence",
  "evaluating",
  "finalizing",
] as const;

function phaseIndexOf(phase: string): number {
  const index = PHASE_ORDER.indexOf(phase as (typeof PHASE_ORDER)[number]);
  return index === -1 ? 0 : index;
}

function statusBadgeVariant(status: string) {
  if (status === "completed") return "ok" as const;
  if (status === "partial") return "warn" as const;
  if (status === "failed") return "danger" as const;
  if (status === "running") return "brand" as const;
  return "info" as const;
}

/** Minimal local brand mark: a document page under a scan line, sober and technical. */
function BrandMark() {
  return (
    <svg viewBox="0 0 24 24" className="h-8 w-8 text-brand" aria-hidden="true" focusable="false">
      <rect
        x="3"
        y="4"
        width="18"
        height="16"
        rx="3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <path d="M7 12h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle
        cx="14"
        cy="12"
        r="2.2"
        fill="var(--color-brand-subtle)"
        stroke="currentColor"
        strokeWidth="1.4"
      />
    </svg>
  );
}

const HOW_IT_WORKS = [
  {
    title: "Indirizzo del sito",
    text: "L'URL HTTPS di un sito pubblicamente accessibile da verificare.",
  },
  {
    title: "Sede e mercati",
    text: "Il paese della sede legale e i mercati di destinazione, incluso l'ambito worldwide.",
  },
  {
    title: "Scansione e report",
    text: "La verifica tecnica procede con lo stato visibile in questa pagina: osservazioni, regole applicate, limiti e aspetti che richiedono una verifica umana.",
  },
] as const;

const WHAT_WE_CHECK = [
  {
    title: "HTTPS e destinazione",
    text: "Validazione dell'indirizzo, connessione sicura e redirezioni verso la stessa origine.",
  },
  {
    title: "Informativa privacy",
    text: "Presenza e reperibilità delle informative privacy e delle pagine dedicate.",
  },
  {
    title: "Cookie e consenso",
    text: "Indizi statici su banner, preferenze e controlli: mai una prova di consenso valido.",
  },
  {
    title: "Dati aziendali",
    text: "Osservazioni di presenza su ragione sociale, contatti e riferimenti identificativi.",
  },
  {
    title: "Moduli di contatto",
    text: "Classificazione statica dei moduli e dei riferimenti privacy adiacenti.",
  },
] as const;

export default function HomePage() {
  const [url, setUrl] = useState("");
  const [operatorCountry, setOperatorCountry] = useState("IT");
  const [marketCodes, setMarketCodes] = useState<string[]>([]);
  const [worldwide, setWorldwide] = useState(false);
  const [flow, setFlow] = useState<Flow>({ kind: "idle" });
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const busy = flow.kind === "submitting" || flow.kind === "watching";
  const canSubmit =
    url.trim() !== "" && operatorCountry !== "" && (worldwide || marketCodes.length > 0) && !busy;

  const selection: TargetMarketSelection = worldwide
    ? { kind: "worldwide" }
    : { kind: "countries", codes: marketCodes };

  async function startWatching(scanId: string) {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setFlow({ kind: "watching", resource: null });
    const outcome = await watchScan((signal) => readScan(scanId, { signal }), isTerminalScan, {
      signal: controller.signal,
      onUpdate: (resource) => setFlow({ kind: "watching", resource }),
    });
    if (controller.signal.aborted) return;
    switch (outcome.kind) {
      case "terminal":
        setFlow({
          kind: "done",
          resource: outcome.resource,
          summary: summarizeScanResource(outcome.resource),
        });
        break;
      case "not_found":
        setFlow({
          kind: "message",
          level: "error",
          text: "La scansione richiesta non è più disponibile.",
        });
        break;
      case "timeout":
        // Never resubmits: the stored scanId lets the user refresh the same job.
        setFlow({
          kind: "message",
          level: "info",
          text: "La verifica richiede più tempo del previsto ed è stata interrotta qui. Lo stato della scansione non è andato perso.",
          scanId,
        });
        break;
      case "cancelled":
        break;
      case "error":
        setFlow({
          kind: "message",
          level: "error",
          text: "Servizio temporaneamente non disponibile. Riprova più tardi.",
          scanId,
        });
        break;
    }
  }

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
        await startWatching(result.scanId);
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
    <main className="mx-auto max-w-3xl px-4 pb-16 sm:px-6">
      <header className="flex items-center gap-3 border-b border-border py-5">
        <BrandMark />
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-faint">
            Base di sviluppo · applicazione attiva
          </p>
          <p className="font-semibold text-ink">{PRODUCT_NAME}</p>
        </div>
      </header>

      <section className="py-10 sm:py-12">
        <h1 className="max-w-xl break-words text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          {PRODUCT_NAME}
        </h1>
        <p className="mt-4 max-w-2xl leading-relaxed text-muted">
          Audit tecnico di siti web pubblicamente accessibili: fatti osservati, prove, regole
          applicate e possibili rischi di non conformità, con indicazione degli elementi che
          richiedono una verifica umana.
        </p>
      </section>

      <Card className="p-5 sm:p-6">
        <form onSubmit={onSubmit} className="space-y-5" aria-describedby="scan-status">
          <Field id="website-url" label="URL del sito">
            <TextInput
              id="website-url"
              name="url"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://example.com"
              autoComplete="url"
            />
          </Field>
          <Field id="legal-country" label="Paese della sede legale">
            <Select
              id="legal-country"
              value={operatorCountry}
              onChange={(event) => setOperatorCountry(event.target.value)}
            >
              {SUPPORTED_COUNTRIES.map((country) => (
                <option key={country.code} value={country.code}>
                  {country.name} ({country.code})
                </option>
              ))}
            </Select>
          </Field>
          <fieldset className="space-y-3">
            <legend className="block text-sm font-medium text-ink">
              Paesi o mercati di destinazione
            </legend>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-border bg-background px-3 py-2.5 transition-colors duration-150 has-checked:border-brand has-checked:bg-brand-subtle">
              <input
                type="checkbox"
                checked={worldwide}
                onChange={(event) => {
                  setWorldwide(event.target.checked);
                  if (event.target.checked) setMarketCodes([]);
                }}
                className="mt-0.5 h-5 w-5 accent-brand"
              />
              <span className="text-sm text-ink">
                Mercato mondiale (worldwide)
                <span className="block text-xs leading-relaxed text-muted">
                  Ambito esteso soggetto a revisione: non significa copertura mondiale.
                </span>
              </span>
            </label>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
              {SUPPORTED_COUNTRIES.map((country) => (
                <label
                  key={country.code}
                  className="flex min-h-11 cursor-pointer items-center gap-2 rounded px-1 text-sm text-ink"
                >
                  <input
                    type="checkbox"
                    disabled={worldwide}
                    checked={marketCodes.includes(country.code)}
                    onChange={(event) =>
                      setMarketCodes((codes) =>
                        event.target.checked
                          ? [...codes, country.code]
                          : codes.filter((code) => code !== country.code),
                      )
                    }
                    className="h-5 w-5 shrink-0 accent-brand"
                  />
                  <span className="truncate">
                    {country.name} ({country.code})
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-3">
            <Button
              type="submit"
              disabled={!canSubmit}
              loading={busy}
              size="lg"
              className="w-full sm:w-auto"
            >
              {busy ? "Scansione in corso…" : "Avvia scansione"}
            </Button>
            <div id="scan-status" aria-live="polite" className="text-sm text-muted">
              {flow.kind === "submitting" && <p role="status">Invio della richiesta…</p>}
              {flow.kind === "watching" && (
                <div className="space-y-4">
                  {flow.resource && (
                    <Steps
                      steps={PHASE_ORDER.map((phase) => ({
                        id: phase,
                        label: SCAN_PHASE_LABELS[phase] ?? phase,
                      }))}
                      current={phaseIndexOf(flow.resource.phase)}
                    />
                  )}
                  <p role="status">
                    {flow.resource
                      ? `Stato: ${SCAN_STATUS_LABELS[flow.resource.status] ?? flow.resource.status} — ${
                          SCAN_PHASE_LABELS[flow.resource.phase] ?? flow.resource.phase
                        }`
                      : "Richiesta accettata, in attesa dello stato…"}
                  </p>
                </div>
              )}
              {flow.kind === "message" && (
                <Alert
                  variant={flow.level === "error" ? "danger" : "info"}
                  role={flow.level === "error" ? "alert" : "status"}
                  className="mt-1"
                >
                  <p>{flow.text}</p>
                  {flow.scanId && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void startWatching(flow.scanId ?? "")}
                      className="mt-3"
                    >
                      Aggiorna stato
                    </Button>
                  )}
                </Alert>
              )}
            </div>
          </div>
        </form>
      </Card>

      {flow.kind === "done" && (
        <Card
          aria-labelledby="result-title"
          aria-live="polite"
          className="mt-6 space-y-5 p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center gap-3">
            <h2 id="result-title" className="text-lg font-semibold text-ink">
              Risultato: {SCAN_STATUS_LABELS[flow.resource.status] ?? flow.resource.status}
            </h2>
            <Badge variant={statusBadgeVariant(flow.resource.status)}>
              {SCAN_STATUS_LABELS[flow.resource.status] ?? flow.resource.status}
            </Badge>
          </div>
          {flow.summary ? (
            <ResultView summary={flow.summary} />
          ) : (
            <p className="text-sm leading-relaxed text-muted">
              {flow.resource.status === "failed" && flow.resource.error
                ? flow.resource.error.message
                : "La scansione non ha prodotto un report consultabile."}
            </p>
          )}
        </Card>
      )}

      <Section
        title="Come funziona"
        className="mt-12"
        lede="Tre passaggi, nessuna configurazione: la scansione si occupa da sola della raccolta tecnica."
      >
        <ol className="grid gap-4 sm:grid-cols-3">
          {HOW_IT_WORKS.map((step, index) => (
            <li key={step.title}>
              <Card className="h-full p-4">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-subtle text-sm font-semibold text-brand">
                  {index + 1}
                </span>
                <h3 className="mt-3 text-sm font-semibold text-ink">{step.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{step.text}</p>
              </Card>
            </li>
          ))}
        </ol>
      </Section>

      <Section
        title="Cosa controlliamo"
        className="mt-12"
        lede="Osservazioni statiche e tecniche raccolte dalle pagine pubbliche del sito: nessun verdetto legale, solo indicatori e limiti documentati."
      >
        <ul className="grid gap-3 sm:grid-cols-2">
          {WHAT_WE_CHECK.map((item) => (
            <li key={item.title}>
              <Card className="h-full p-4">
                <h3 className="text-sm font-semibold text-ink">{item.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{item.text}</p>
              </Card>
            </li>
          ))}
        </ul>
      </Section>

      <Alert variant="warn" title="Analisi tecnica, non consulenza legale" className="mt-12">
        <p>{AUDIT_DISCLAIMER}</p>
      </Alert>

      <footer className="mt-12 border-t border-border pt-6 text-sm text-muted">
        <p className="font-medium text-ink">{PRODUCT_NAME}</p>
        <p className="mt-1">Base di sviluppo · applicazione attiva</p>
      </footer>
    </main>
  );
}

function ResultView({ summary }: { summary: ScanSummaryView }) {
  return (
    <div className="space-y-5 text-sm leading-relaxed">
      <p className="text-muted">
        {summary.maxRisk
          ? `Rischio tecnico più alto osservato: ${summary.maxRisk}.`
          : "Nessun rischio tecnico osservato."}
        {summary.requiresHumanReview && " Alcuni aspetti richiedono una verifica umana."}
      </p>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Object.entries(OUTCOME_LABELS).map(([outcome, label]) => (
          <li key={outcome} className="rounded-md border border-border bg-background px-3 py-2">
            <span className="block text-xs text-muted">{label}</span>
            <span className="block text-lg font-semibold text-ink">
              {summary.counts[outcome] ?? 0}
            </span>
          </li>
        ))}
      </ul>
      {summary.rules.length > 0 && (
        <div>
          <h3 className="font-semibold text-ink">Controlli</h3>
          <ul className="mt-2 space-y-3">
            {summary.rules.map((row) => (
              <li key={row.title} className="rounded-md border border-border p-3">
                <p className="font-medium text-ink">
                  {row.title}
                  <span className="block text-xs font-normal text-muted">{row.jurisdiction}</span>
                </p>
                <p className="text-muted">
                  Esito: {row.outcome}
                  {row.risk && ` · ${row.risk}`} · Confidenza: {row.confidence}
                  {row.requiresHumanReview && (
                    <span className="ml-1 font-medium text-ink">· Richiede verifica umana</span>
                  )}
                </p>
                {row.suggestions.length > 0 && (
                  <ul className="mt-1 list-disc pl-5 text-muted">
                    {row.suggestions.map((suggestion) => (
                      <li key={suggestion}>{suggestion}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {summary.findings.length > 0 && (
        <div>
          <h3 className="font-semibold text-ink">Osservazioni</h3>
          <ul className="mt-2 space-y-2">
            {summary.findings.map((finding) => (
              <li key={finding.title} className="rounded-md border border-border p-3">
                <p className="font-medium text-ink">{finding.title}</p>
                <p className="text-muted">{finding.interpretation}</p>
                {finding.suggestions.length > 0 && (
                  <ul className="mt-1 list-disc pl-5 text-muted">
                    {finding.suggestions.map((suggestion) => (
                      <li key={suggestion}>{suggestion}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {summary.limitations.length > 0 && (
        <div>
          <h3 className="font-semibold text-ink">Limiti della raccolta</h3>
          <ul className="mt-1 list-disc pl-5 text-muted">
            {summary.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
