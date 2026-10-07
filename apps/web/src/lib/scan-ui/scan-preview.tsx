"use client";

import type { ReactNode } from "react";
import { REPORT_FREE_PREVIEW_DAYS } from "@site-compliance/shared";
import type { ReportPreview } from "@site-compliance/shared";
import { Alert, KpiBlock, StatusPill } from "@site-compliance/ui";
import type { PillState } from "@site-compliance/ui";
import { OUTCOME_LABELS, RISK_LABELS, SCAN_STATUS_LABELS } from "./summary";

/**
 * The free projection of a terminal scan, rendered on its own. It receives exactly the closed
 * `reportPreviewSchema` object the server projected and has no access to the stored report: the
 * complete content is not fetched, not passed as a prop and not hidden here with style. What is
 * missing below is missing from the data, not from this markup.
 *
 * The order is the funnel's, and it is deliberate: compact header, partial-collection notice, the
 * free summary before any figure, the maximum technical risk, whether a human review is needed,
 * the exclusive counts, the disclaimer, the locked area with the call to action — injected as
 * `unlock`, because it belongs to the flow and not to the projection — and, last, how long this
 * projection lasts. A reader who stops after the summary has read the whole free answer; a reader
 * who scrolls reaches the paywall through the limitations, never before them.
 *
 * The retention note is composed from the same constant that defaults the retention variable, so
 * the sentence on screen and the sweep that enforces it cannot drift apart.
 */

/** Every category of the exclusive counts, most severe first; the labels are the shared ones. */
const OUTCOME_ORDER = [
  "potential_concern",
  "manual_review_required",
  "inconclusive",
  "technical_error",
  "no_concern_observed",
  "not_applicable",
] as const;

const COVERAGE_LABELS: Record<ReportPreview["coverage"], string> = {
  complete: "Copertura completa dei controlli applicati",
  partial: "Copertura parziale: la raccolta non è completa",
};

function formatDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("it-IT", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(parsed);
}

export function ScanPreview({
  preview,
  unlock,
}: {
  preview: ReportPreview;
  /** The locked area and the call to action, placed between the disclaimer and the retention note. */
  unlock?: ReactNode;
}) {
  const pillState: PillState = preview.status === "partial" ? "partial" : "done";
  return (
    <section className="nb-wrap nb-section">
      <header className="nb-preview-head">
        <span className="nb-eyebrow">PROIEZIONE GRATUITA DEL REPORT</span>
        <h1>{preview.destination ?? "Destinazione non disponibile"}</h1>
        <div className="nb-preview-meta">
          <StatusPill
            state={pillState}
            label={SCAN_STATUS_LABELS[preview.status] ?? preview.status}
          />
          <span>{COVERAGE_LABELS[preview.coverage]}</span>
          <span>Conclusa il {formatDate(preview.finishedAt)}</span>
          <span>Catalogo {preview.catalogVersion}</span>
        </div>
      </header>

      {/* A partial collection prevails over every positive reading that follows it. */}
      {preview.coverage === "partial" && (
        <Alert variant="warn" title="Raccolta parziale">
          <p>
            La raccolta delle osservazioni non è completa: i risultati si limitano all&apos;ambito
            osservato e questa condizione prevale su ogni lettura positiva.
          </p>
        </Alert>
      )}

      <div role="status" aria-live="polite" aria-atomic="true">
        <h2>Quadro generale della scansione</h2>
        <p>{preview.message}</p>
      </div>

      <div className="nb-kpis">
        <KpiBlock
          label="Rischio tecnico massimo osservato"
          value={
            preview.maxTechnicalRisk === null
              ? "Nessun rischio valutato"
              : (RISK_LABELS[preview.maxTechnicalRisk] ?? preview.maxTechnicalRisk)
          }
        />
        <KpiBlock
          label="Verifica umana"
          value={preview.requiresHumanReview ? "Richiesta" : "Non richiesta"}
        />
        <KpiBlock label="Controlli valutati" value={String(preview.totalChecks)} />
      </div>

      <h2>Controlli per categoria</h2>
      <p>
        Le categorie sono esclusive: ogni controllo valutato appartiene a una sola di esse e la
        somma è pari ai controlli valutati.
      </p>
      {/* The counts read as the report's own facts list: one exclusive category per row, with the
          number of controls beside it, and the total that the paragraph above promises. */}
      <dl>
        {OUTCOME_ORDER.map((outcome) => (
          <div key={outcome}>
            <dt>{OUTCOME_LABELS[outcome] ?? outcome}</dt>
            <dd>{preview.counts[outcome]}</dd>
          </div>
        ))}
        <div>
          <dt>Totale</dt>
          <dd>{preview.totalChecks}</dd>
        </div>
      </dl>

      <h2>Limiti di questa proiezione</h2>
      <ul>
        {preview.limitations.map((limitation) => (
          <li key={limitation}>{limitation}</li>
        ))}
      </ul>
      <p>{preview.disclaimer}</p>

      {unlock}

      {preview.commercial === "locked" && (
        <p className="nb-fine nb-preview-retention">
          La proiezione gratuita di questa scansione resta consultabile per{" "}
          {REPORT_FREE_PREVIEW_DAYS} giorni dalla conclusione. Il report completo non è compreso in
          questo periodo.
        </p>
      )}
    </section>
  );
}
