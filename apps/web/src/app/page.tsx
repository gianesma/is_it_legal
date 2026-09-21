"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { AUDIT_DISCLAIMER, PRODUCT_NAME } from "@site-compliance/shared";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import {
  Alert,
  BrandGlyph,
  Button,
  Field,
  PhaseChips,
  PillHeader,
  ProgressTrack,
  Select,
  StatusPill,
  TextInput,
} from "@site-compliance/ui";
import { readScan, submitScan } from "../lib/scan-ui/client";
import { watchScan } from "../lib/scan-ui/polling";
import { SUPPORTED_COUNTRIES } from "../lib/scan-ui/countries";
import type { TargetMarketSelection } from "../lib/scan-ui/countries";
import { MarketSelector } from "../lib/scan-ui/market-selector";
import { isTerminalScan, SCAN_PHASE_LABELS, SCAN_STATUS_LABELS } from "../lib/scan-ui/summary";
import { ReportView } from "../lib/scan-ui/report-presenter";

type Flow =
  | { kind: "idle" }
  | { kind: "submitting" }
  | { kind: "watching"; resource: ScanResourceV1 | null }
  | { kind: "done"; resource: ScanResourceV1 }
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

export default function HomePage() {
  const [url, setUrl] = useState("");
  const [operatorCountry, setOperatorCountry] = useState("IT");
  const [marketCodes, setMarketCodes] = useState<string[]>([]);
  const [worldwide, setWorldwide] = useState(false);
  const [flow, setFlow] = useState<Flow>({ kind: "idle" });
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  function startOver() {
    controllerRef.current?.abort();
    setFlow({ kind: "idle" });
  }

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
        setFlow({ kind: "done", resource: outcome.resource });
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
    <div className="min-h-screen bg-[#fdfdfc] text-zinc-900">
      <PillHeader
        brand={
          <>
            <BrandGlyph className="h-4 w-4 text-indigo-600" />
            <span className="text-sm font-semibold">{PRODUCT_NAME}</span>
          </>
        }
        nav={
          <>
            <a href="#scansione" className="hover:text-zinc-900">
              Verifica
            </a>
            <a href="#servizio" className="hover:text-zinc-900">
              Come funziona
            </a>
            <span className="text-zinc-400">analisi tecnica dei requisiti web</span>
          </>
        }
        action={
          <a
            href="#scansione"
            className="inline-flex min-h-11 items-center rounded-full bg-indigo-600 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-700"
          >
            Avvia verifica
          </a>
        }
      />

      <main className="mx-auto max-w-5xl px-4">
        <section className="no-print pb-28 pt-14 text-center sm:pt-16">
          <span className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            osservazioni tecniche · nessun verdetto legale
          </span>
          <h1 className="mx-auto mt-5 max-w-2xl break-words text-4xl font-bold leading-tight tracking-tight sm:text-5xl">
            Verifica il sito in pochi secondi, con prove e limiti dichiarati.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-zinc-500">
            Audit tecnico di siti web pubblicamente accessibili: fatti osservati, prove, regole
            applicate e possibili rischi di non conformità, con l&apos;indicazione degli elementi
            che richiedono una verifica umana.
          </p>
        </section>

        <section id="scansione" className="no-print -mt-20 pb-16">
          <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-xl shadow-zinc-900/5 sm:p-8">
            <form onSubmit={onSubmit} className="space-y-5" aria-describedby="scan-status">
              <div className="grid gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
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
                </div>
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
                <div>
                  <p className="mb-1.5 text-sm font-medium text-zinc-700">
                    Paesi o mercati di destinazione
                  </p>
                  <MarketSelector
                    worldwide={worldwide}
                    onWorldwideChange={(value) => {
                      setWorldwide(value);
                      if (value) setMarketCodes([]);
                    }}
                    markets={marketCodes}
                    onMarketsChange={setMarketCodes}
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={!canSubmit}
                loading={busy}
                size="lg"
                className="w-full"
              >
                {busy ? "Scansione in corso…" : "Avvia scansione"}
              </Button>
              <p className="text-center text-xs leading-relaxed text-zinc-400">
                {AUDIT_DISCLAIMER}
              </p>

              <div id="scan-status" aria-live="polite" className="text-sm text-zinc-600">
                {flow.kind === "submitting" && (
                  <div className="flex items-center justify-center gap-3 py-2">
                    <StatusPill state="running" label="Invio della richiesta…" />
                  </div>
                )}
                {flow.kind === "watching" && (
                  <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="font-semibold">
                        {flow.resource
                          ? `${SCAN_STATUS_LABELS[flow.resource.status] ?? flow.resource.status} — ${
                              SCAN_PHASE_LABELS[flow.resource.phase] ?? flow.resource.phase
                            }`
                          : "Richiesta accettata, in attesa dello stato…"}
                      </p>
                      <StatusPill
                        state={flow.resource?.status === "failed" ? "error" : "running"}
                        label={
                          flow.resource
                            ? (SCAN_PHASE_LABELS[flow.resource.phase] ?? flow.resource.phase)
                            : "in coda"
                        }
                      />
                    </div>
                    {flow.resource && (
                      <>
                        <ProgressTrack
                          ratio={(phaseIndexOf(flow.resource.phase) + 1) / PHASE_ORDER.length}
                          className="mt-4"
                        />
                        <PhaseChips
                          phases={PHASE_ORDER.map((phase) => ({
                            key: phase,
                            label: SCAN_PHASE_LABELS[phase] ?? phase,
                          }))}
                          current={phaseIndexOf(flow.resource.phase)}
                          className="mt-3"
                        />
                      </>
                    )}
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
                        variant="quiet"
                        size="sm"
                        onClick={() => void startWatching(flow.scanId ?? "")}
                        className="mt-2"
                      >
                        Aggiorna stato
                      </Button>
                    )}
                  </Alert>
                )}
              </div>
            </form>
          </div>
        </section>

        {flow.kind === "done" &&
          (flow.resource.status === "completed" || flow.resource.status === "partial" ? (
            <div aria-live="polite">
              <ReportView resource={flow.resource} onReset={startOver} />
            </div>
          ) : (
            <div aria-live="polite" className="no-print pb-12">
              <Alert
                variant="danger"
                title={`Risultato: ${SCAN_STATUS_LABELS[flow.resource.status] ?? flow.resource.status}`}
              >
                <p>
                  {flow.resource.status === "failed" && flow.resource.error
                    ? flow.resource.error.message
                    : "La scansione non ha prodotto un report consultabile."}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={startOver}
                  className="mt-3"
                >
                  Nuova scansione
                </Button>
              </Alert>
            </div>
          ))}

        <section id="servizio" className="no-print grid gap-4 pb-16 sm:grid-cols-3">
          {[
            ["Scansione passiva", "Nessuna interazione con il sito analizzato."],
            ["Dati minimizzati", "Solo osservazioni pubbliche e redatte."],
            ["Nessuna AI runtime", "Regole deterministiche e documentate."],
          ].map(([title, text]) => (
            <div key={title} className="rounded-xl border border-zinc-200 bg-white p-4">
              <p className="text-sm font-semibold">{title}</p>
              <p className="mt-1 text-sm leading-relaxed text-zinc-500">{text}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="no-print border-t border-zinc-200">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-zinc-500">
          <p className="font-semibold text-zinc-700">{PRODUCT_NAME}</p>
          <p>analisi tecnica dei requisiti web</p>
        </div>
      </footer>
    </div>
  );
}
