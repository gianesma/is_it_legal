"use client";

import { useEffect, useState } from "react";
import { notFound, useRouter } from "next/navigation";
import Link from "next/link";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { PRODUCT_NAME } from "@site-compliance/shared";
import { Alert, BrandGlyph, Button, PillHeader, StatusPill } from "@site-compliance/ui";
import { readScan } from "./client";
import { watchScan } from "./polling";
import { isTerminalScan, SCAN_PHASE_LABELS, SCAN_STATUS_LABELS } from "./summary";
import { targetHostname } from "./report-view";
import { ReportView } from "./report-presenter";

const PHASES = [
  "waiting",
  "validating_target",
  "collecting_evidence",
  "evaluating",
  "finalizing",
] as const;
const EXPLANATIONS: Record<string, string> = {
  waiting: "La richiesta è in coda. Il worker la acquisirà quando sarà disponibile.",
  validating_target: "Verifichiamo la destinazione e i vincoli di sicurezza prima della raccolta.",
  collecting_evidence:
    "Raccogliamo osservazioni tecniche e contenuto statico entro i limiti previsti.",
  evaluating: "Valutiamo le osservazioni con i controlli deterministici del catalogo.",
  finalizing: "Prepariamo e salviamo il report. Sarà consultabile al termine di questo passaggio.",
};

export function ScanPageClient({ scanId }: { scanId: string }) {
  const router = useRouter();
  const [resource, setResource] = useState<ScanResourceV1 | null>(null);
  const [state, setState] = useState<"watching" | "terminal" | "not_found" | "timeout" | "error">(
    "watching",
  );
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void watchScan((signal) => readScan(scanId, { signal }), isTerminalScan, {
      signal: controller.signal,
      onUpdate: setResource,
    }).then((outcome) => {
      if (!controller.signal.aborted && outcome.kind !== "cancelled") setState(outcome.kind);
    });
    return () => controller.abort();
  }, [scanId, attempt]);

  if (state === "not_found") notFound();
  const phaseIndex = PHASES.findIndex((phase) => phase === resource?.phase);
  return (
    <div className="nb-root nb-offset nb-scan-page">
      <a className="nb-skip" href="#scan-content">
        Salta al contenuto
      </a>
      <PillHeader
        brand={
          <>
            <BrandGlyph />
            <span>{PRODUCT_NAME}</span>
          </>
        }
        action={
          <Link className="nb-button nb-button-black" href="/">
            Nuova scansione
          </Link>
        }
      />
      <main id="scan-content">
        <p className="sr-only" role="status" aria-live="polite">
          {resource && (resource.status === "completed" || resource.status === "partial")
            ? "Report disponibile. La scansione è terminata."
            : ""}
        </p>
        {resource && (resource.status === "completed" || resource.status === "partial") ? (
          <ReportView
            resource={resource}
            onReset={() => {
              router.push("/");
            }}
          />
        ) : (
          <section className="nb-wrap nb-section">
            <span className="nb-eyebrow">LA TUA SCANSIONE</span>
            <h1>
              {resource
                ? (targetHostname(resource.url) ?? "Destinazione non disponibile")
                : "Recupero della scansione…"}
            </h1>
            <div role="status" aria-live="polite" aria-atomic="true">
              <StatusPill
                state={resource?.status === "failed" ? "error" : "running"}
                label={
                  resource
                    ? (SCAN_STATUS_LABELS[resource.status] ?? resource.status)
                    : "Caricamento"
                }
              />
              <h2>
                {resource
                  ? (SCAN_PHASE_LABELS[resource.phase] ?? resource.phase)
                  : "Richiesta dello stato al servizio"}
              </h2>
              <p>
                {resource?.status === "failed"
                  ? resource.error.message
                  : (EXPLANATIONS[resource?.phase ?? ""] ??
                    "Recuperiamo lo stesso job tramite la tua sessione anonima.")}
              </p>
            </div>
            {resource && resource.status !== "failed" && (
              <ol className="nb-scan-phases" aria-label="Passaggi della scansione">
                {PHASES.map((phase, index) => (
                  <li key={phase} aria-current={index === phaseIndex ? "step" : undefined}>
                    <strong>{SCAN_PHASE_LABELS[phase] ?? phase}</strong>
                    <span>
                      {index < phaseIndex
                        ? "Completato"
                        : index === phaseIndex
                          ? "Passaggio corrente"
                          : "In attesa"}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {resource?.status !== "failed" && (
              <p>Il report comparirà qui al termine. Non sono disponibili risultati provvisori.</p>
            )}
            {(state === "timeout" || state === "error") && (
              <Alert variant={state === "error" ? "danger" : "info"}>
                <p>
                  {state === "timeout"
                    ? "La verifica richiede più tempo del previsto ed è stata interrotta qui. Lo stato della scansione non è andato perso."
                    : "Servizio temporaneamente non disponibile. Riprova più tardi."}
                </p>
                <Button
                  onClick={() => {
                    setState("watching");
                    setAttempt((value) => value + 1);
                  }}
                >
                  Aggiorna stato
                </Button>
              </Alert>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
