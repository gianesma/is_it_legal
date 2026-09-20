"use client";

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { AUDIT_DISCLAIMER, PRODUCT_NAME } from "@site-compliance/shared";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { Button, Field } from "@site-compliance/ui";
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

const inputClass = "w-full rounded border border-slate-300 bg-white px-3 py-2 text-base";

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
    <main className="mx-auto max-w-2xl px-6 py-16">
      <p className="mb-3 text-sm text-slate-600">Base di sviluppo · applicazione attiva</p>
      <h1 className="break-words text-3xl font-semibold">{PRODUCT_NAME}</h1>
      <p className="mt-4 leading-relaxed text-slate-700">
        Audit tecnico di siti web pubblicamente accessibili: fatti osservati, prove, regole
        applicate e possibili rischi di non conformità, con indicazione degli elementi che
        richiedono una verifica umana.
      </p>
      <form
        onSubmit={onSubmit}
        className="mt-8 space-y-5 rounded border border-slate-200 bg-white p-6"
        aria-describedby="scan-status"
      >
        <Field id="website-url" label="URL del sito">
          <input
            id="website-url"
            name="url"
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://example.com"
            autoComplete="url"
            className={inputClass}
          />
        </Field>
        <Field id="legal-country" label="Paese della sede legale">
          <select
            id="legal-country"
            className={inputClass}
            value={operatorCountry}
            onChange={(event) => setOperatorCountry(event.target.value)}
          >
            {SUPPORTED_COUNTRIES.map((country) => (
              <option key={country.code} value={country.code}>
                {country.name} ({country.code})
              </option>
            ))}
          </select>
        </Field>
        <fieldset className="space-y-3">
          <legend className="block text-sm font-medium">Paesi o mercati di destinazione</legend>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={worldwide}
              onChange={(event) => {
                setWorldwide(event.target.checked);
                if (event.target.checked) setMarketCodes([]);
              }}
              className="mt-0.5"
            />
            <span>
              Mercato mondiale (worldwide)
              <span className="block text-xs text-slate-500">
                Ambito esteso soggetto a revisione: non significa copertura mondiale.
              </span>
            </span>
          </label>
          <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
            {SUPPORTED_COUNTRIES.map((country) => (
              <label key={country.code} className="flex items-center gap-2 text-sm">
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
                  className="mt-0.5"
                />
                <span>
                  {country.name} ({country.code})
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="space-y-3">
          <Button type="submit" disabled={!canSubmit}>
            {busy ? "Scansione in corso…" : "Avvia scansione"}
          </Button>
          <div id="scan-status" aria-live="polite" className="text-sm text-slate-600">
            {flow.kind === "submitting" && <p role="status">Invio della richiesta…</p>}
            {flow.kind === "watching" && (
              <p role="status">
                {flow.resource
                  ? `Stato: ${SCAN_STATUS_LABELS[flow.resource.status] ?? flow.resource.status} — ${
                      SCAN_PHASE_LABELS[flow.resource.phase] ?? flow.resource.phase
                    }`
                  : "Richiesta accettata, in attesa dello stato…"}
              </p>
            )}
            {flow.kind === "message" && (
              <div
                role={flow.level === "error" ? "alert" : "status"}
                className={flow.level === "error" ? "font-medium" : undefined}
              >
                <p>{flow.text}</p>
                {flow.scanId && (
                  <Button
                    type="button"
                    onClick={() => void startWatching(flow.scanId ?? "")}
                    className="mt-2"
                  >
                    Aggiorna stato
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      </form>
      {flow.kind === "done" && (
        <section
          aria-labelledby="result-title"
          aria-live="polite"
          className="mt-8 space-y-5 rounded border border-slate-200 bg-white p-6"
        >
          <h2 id="result-title" className="text-lg font-medium">
            Risultato: {SCAN_STATUS_LABELS[flow.resource.status] ?? flow.resource.status}
          </h2>
          {flow.summary ? (
            <ResultView summary={flow.summary} />
          ) : (
            <p className="text-sm leading-relaxed text-slate-700">
              {flow.resource.status === "failed" && flow.resource.error
                ? flow.resource.error.message
                : "La scansione non ha prodotto un report consultabile."}
            </p>
          )}
        </section>
      )}
      <p className="mt-6 text-sm leading-relaxed text-slate-600">{AUDIT_DISCLAIMER}</p>
    </main>
  );
}

function ResultView({ summary }: { summary: ScanSummaryView }) {
  return (
    <div className="space-y-5 text-sm leading-relaxed">
      <p className="text-slate-700">
        {summary.maxRisk
          ? `Rischio tecnico più alto osservato: ${summary.maxRisk}.`
          : "Nessun rischio tecnico osservato."}
        {summary.requiresHumanReview && " Alcuni aspetti richiedono una verifica umana."}
      </p>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Object.entries(OUTCOME_LABELS).map(([outcome, label]) => (
          <li key={outcome} className="rounded border border-slate-200 px-3 py-2">
            <span className="block text-xs text-slate-500">{label}</span>
            <span className="block text-lg font-semibold">{summary.counts[outcome] ?? 0}</span>
          </li>
        ))}
      </ul>
      {summary.rules.length > 0 && (
        <div>
          <h3 className="font-medium">Controlli</h3>
          <ul className="mt-2 space-y-3">
            {summary.rules.map((row) => (
              <li key={row.title} className="rounded border border-slate-200 p-3">
                <p className="font-medium">
                  {row.title}
                  <span className="block text-xs font-normal text-slate-500">
                    {row.jurisdiction}
                  </span>
                </p>
                <p>
                  Esito: {row.outcome}
                  {row.risk && ` · ${row.risk}`} · Confidenza: {row.confidence}
                  {row.requiresHumanReview && (
                    <span className="ml-1 font-medium text-slate-700">
                      · Richiede verifica umana
                    </span>
                  )}
                </p>
                {row.suggestions.length > 0 && (
                  <ul className="mt-1 list-disc pl-5">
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
          <h3 className="font-medium">Osservazioni</h3>
          <ul className="mt-2 space-y-2">
            {summary.findings.map((finding) => (
              <li key={finding.title} className="rounded border border-slate-200 p-3">
                <p className="font-medium">{finding.title}</p>
                <p>{finding.interpretation}</p>
                {finding.suggestions.length > 0 && (
                  <ul className="mt-1 list-disc pl-5">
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
          <h3 className="font-medium">Limiti della raccolta</h3>
          <ul className="mt-1 list-disc pl-5">
            {summary.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
