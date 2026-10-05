"use client";

import { useMemo, useState } from "react";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import {
  Button,
  ExpandableDetail,
  FilterPills,
  KpiBlock,
  AuditDisclosure,
} from "@site-compliance/ui";
import type { AuditEdge } from "@site-compliance/ui";
import {
  buildReportViewModel,
  cardMeta,
  filterCards,
  FILTER_LABELS,
  OUTCOME_PRIORITY,
  OVERALL_LEVEL_LABELS,
  reportDownloadFilename,
  serializeReportPayload,
} from "./report-view";
import type { PresentationOutcome, ReportFilter, RuleCardVM } from "./report-view";
import { CorrectionPrompt } from "./correction-prompt";
import { SCAN_STATUS_LABELS } from "./summary";

/** How many rows of a highlight column are shown before the rest moves behind the disclosure. */
const HIGHLIGHT_PREVIEW = 2;

const outcomeEdge: Record<PresentationOutcome, AuditEdge> = {
  potential_concern: "danger",
  technical_error: "danger",
  manual_review_required: "warn",
  inconclusive: "info",
  not_observed_static: "neutral",
  no_concern_observed: "ok",
  not_applicable: "neutral",
};

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
}

function AuditDetail({ card }: { card: RuleCardVM }) {
  return (
    <>
      {card.explanation && <p className="nb-audit-explanation">{card.explanation}</p>}
      <p>{card.rationale}</p>
      {card.originalOutcomeLabel && (
        <p className="nb-fine">esito tecnico originale del catalogo: {card.originalOutcomeLabel}</p>
      )}
      {card.applicability && (
        <p className="nb-fine">
          applicabilità: {card.applicability.status} · {card.applicability.reason}
        </p>
      )}
      {card.note && <p className="nb-fine">{card.note}</p>}
      {card.suggestions.length > 0 && (
        <>
          <h4>Suggerimenti</h4>
          <ol className="nb-suggestions">
            {card.suggestions.map((suggestion) => (
              <li key={suggestion}>{suggestion}</li>
            ))}
          </ol>
        </>
      )}
      {card.sources.length > 0 && (
        <>
          <h4>Fonti</h4>
          <ul>
            {card.sources.map((source) => (
              <li key={source.url}>
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  {source.label} ↗
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

function AuditRow({ card }: { card: RuleCardVM }) {
  return (
    <li>
      <AuditDisclosure
        edge={outcomeEdge[card.presentationOutcome]}
        title={card.title}
        meta={cardMeta(card)}
        outcome={card.outcomeLabel}
        outcomeKey={card.presentationOutcome}
      >
        <AuditDetail card={card} />
      </AuditDisclosure>
    </li>
  );
}

/**
 * One highlight column: a short preview of the leading rows, then the rest behind a native
 * disclosure. The whole column stays one labelled section, so the preview and the expansion are
 * the same list at two levels of detail — never a second, divergent tally.
 */
function HighlightColumn({
  id,
  title,
  cards,
  empty,
}: {
  id: string;
  title: string;
  cards: readonly RuleCardVM[];
  empty: string;
}) {
  const preview = cards.slice(0, HIGHLIGHT_PREVIEW);
  const rest = cards.slice(HIGHLIGHT_PREVIEW);
  return (
    <section aria-labelledby={id} className="nb-report-column">
      <h3 id={id} className="nb-report-column-title">
        {title}
        <span className="nb-count">({cards.length})</span>
      </h3>
      {cards.length > 0 ? (
        <ul className="nb-audit-list">
          {preview.map((card) => (
            <AuditRow key={card.evaluationId} card={card} />
          ))}
        </ul>
      ) : (
        <p>{empty}</p>
      )}
      {rest.length > 0 && (
        <details className="nb-more-aspects">
          <summary>Mostra gli altri {rest.length} aspetti in questa categoria</summary>
          <ul className="nb-audit-list">
            {rest.map((card) => (
              <AuditRow key={card.evaluationId} card={card} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export interface ReportViewProps {
  resource: ScanResourceV1;
  onReset: () => void;
}

/**
 * Terminal report presentation, Neo-Brutalist direction, professional composition: one light
 * centred container with a single vertical rhythm. The compact header keeps the hostname and the
 * three actions reachable without a full-width banner, the partial-collection notice prevails over
 * every positive reading below, the executive summary carries the prudent message with the few
 * priority figures, the two highlight columns preview the leading rows, one compact band carries
 * the complete exclusive counts, and the full report is followed immediately by the correction
 * prompt. Every number comes from the same exclusive derivation as the rows and the filters.
 */
export function ReportView({ resource, onReset }: ReportViewProps) {
  const [downloadState, setDownloadState] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [filter, setFilter] = useState<ReportFilter>("all");
  const model = useMemo(() => buildReportViewModel(resource), [resource]);
  if (!model) return null;
  const visible = filterCards(model.orderedCards, filter);
  // Every segment reads the same exclusive presentation counts as the KPI grid and the rows,
  // so "all" is exactly the sum of the categories (never a second, divergent tally).
  const segments = (["all", ...OUTCOME_PRIORITY] as ReportFilter[]).map((key) => ({
    key,
    label: FILTER_LABELS[key],
    count: key === "all" ? model.orderedCards.length : model.presentationCounts[key],
  }));
  const positiveCards = filterCards(model.orderedCards, "no_concern_observed");

  function download() {
    const blob = new Blob([serializeReportPayload(resource)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = reportDownloadFilename(resource.id);
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function downloadPdf() {
    if (downloading) return;
    setDownloading(true);
    setDownloadState("Preparazione del PDF…");
    try {
      const response = await fetch(`/api/v1/scans/${encodeURIComponent(resource.id)}/report.pdf`, {
        credentials: "same-origin",
        cache: "no-store",
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok || response.headers.get("content-type") !== "application/pdf") {
        setDownloadState(
          response.status === 404 ? "Report non disponibile." : "Download non riuscito. Riprova.",
        );
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = reportDownloadFilename(resource.id).replace(/\.json$/, ".pdf");
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setDownloadState("Download del PDF avviato.");
    } catch {
      setDownloadState("Download non riuscito. Riprova.");
    } finally {
      setDownloading(false);
    }
  }

  return (
    <div className="nb-report">
      <div className="nb-report-shell">
        {/* Compact header: identity, state and the three actions on one light surface. */}
        <header className="nb-report-head">
          <div className="nb-report-head-main">
            <span className="nb-eyebrow">REPORT TECNICO</span>
            <h1 id="report-title">{model.hostname ?? "Destinazione non disponibile"}</h1>
            <p className="nb-report-meta">
              <span>{formatDate(model.finishedAt)}</span>
              <span>{SCAN_STATUS_LABELS[model.status] ?? model.status}</span>
              <span>
                {model.catalogVersion
                  ? `catalogo ${model.catalogVersion}`
                  : "catalogo non indicato"}
              </span>
              <span>{OVERALL_LEVEL_LABELS[model.overall.level]}</span>
            </p>
          </div>
          <div className="nb-report-actions">
            <Button
              type="button"
              variant="dark"
              disabled={downloading}
              onClick={() => void downloadPdf()}
            >
              Scarica report (PDF)
            </Button>
            <Button type="button" variant="secondary" onClick={download}>
              Scarica dati (JSON)
            </Button>
            <Button type="button" variant="dark" onClick={onReset}>
              Nuova scansione
            </Button>
          </div>
          <p className="nb-report-action-status" role="status" aria-live="polite">
            {downloadState}
          </p>
        </header>

        {/* Partial collection prevails over every positive reading below. */}
        {model.coverage.partialEvidence && (
          <aside className="nb-report-coverage" aria-labelledby="coverage-title">
            <span className="nb-badge">! RACCOLTA PARZIALE</span>
            <div>
              <h2 id="coverage-title">Il quadro è limitato all’ambito osservato.</h2>
              <p>
                La raccolta delle osservazioni non è completa. I risultati si limitano all’ambito
                osservato.
              </p>
              {model.coverage.warnings.length > 0 && (
                <ul>
                  {model.coverage.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        )}

        {/* Executive summary on a light surface: the prudent reading first, few priority figures. */}
        <section className="nb-report-summary" aria-labelledby="summary-title">
          <h2 id="summary-title">Sintesi esecutiva</h2>
          <p className="nb-lead">{model.overall.message}</p>
          <ul className="nb-report-facts">
            <li>
              <span>Rischio tecnico massimo</span>
              <strong>{model.maxRisk ?? "Non determinato"}</strong>
            </li>
            <li>
              <span>Verifica umana</span>
              <strong>
                {model.requiresHumanReview ? "Necessaria" : "Non richiesta dai controlli"}
              </strong>
            </li>
            <li>
              <span>Copertura della raccolta</span>
              <strong>
                {model.coverage.partialEvidence ? "Parziale" : "Nell’ambito osservato"}
              </strong>
            </li>
          </ul>
          <nav className="nb-summary-links" aria-label="Vai agli aspetti osservati">
            <a href="#attention-title">
              Aspetti che richiedono attenzione: {model.attention.length}
            </a>
            <a href="#positive-title">
              Aspetti tecnici positivi osservati: {model.presentationCounts.no_concern_observed}
            </a>
          </nav>
          <p className="nb-fine">
            {model.orderedCards.length} controlli totali. Assenze statiche e non applicabili restano
            categorie separate.
          </p>
        </section>

        <div className="nb-report-highlights" aria-label="Sintesi dei controlli">
          <HighlightColumn
            id="attention-title"
            title="Aspetti che richiedono attenzione"
            cards={model.attention}
            empty="Nessun controllo richiede attenzione nella raccolta effettuata."
          />
          <HighlightColumn
            id="positive-title"
            title="Aspetti tecnici positivi osservati"
            cards={positiveCards}
            empty="Nessun esito tecnico positivo osservato nella raccolta effettuata."
          />
        </div>

        {/* Complete exclusive metrics in one compact band, never a wall of dark blocks. */}
        <section className="nb-report-metrics" aria-label="Conteggi del report">
          <div className="nb-kpis">
            {OUTCOME_PRIORITY.map((key) => (
              <KpiBlock
                key={key}
                className="nb-kpi"
                label={FILTER_LABELS[key]}
                value={String(model.presentationCounts[key])}
              />
            ))}
          </div>
          <p className="nb-fine">
            {model.orderedCards.length} controlli · ogni esito compare in una sola categoria.
          </p>
        </section>

        <section className="nb-report-full" aria-labelledby="full-title">
          <h2 id="full-title">Report completo</h2>
          <div className="nb-report-filters">
            <FilterPills
              label="Filtra i controlli"
              options={segments}
              selected={filter}
              onSelect={(key) => setFilter(key as ReportFilter)}
            />
          </div>
          <p aria-live="polite">{visible.length} controlli visualizzati</p>

          {visible.length > 0 ? (
            model.themes.map((theme) => {
              const themeCards = filterCards(theme.cards, filter);
              if (themeCards.length === 0) return null;
              return (
                <section key={theme.key} aria-labelledby={`theme-${theme.key}`}>
                  <h3 id={`theme-${theme.key}`} className="nb-report-column-title">
                    {theme.label}
                  </h3>
                  <ul className="nb-audit-list">
                    {themeCards.map((card) => (
                      <AuditRow key={card.evaluationId} card={card} />
                    ))}
                  </ul>
                </section>
              );
            })
          ) : (
            <p>
              Nessun controllo in questa categoria.
              {filter === "all" ? "" : ` Filtro attivo: ${FILTER_LABELS[filter]}.`}
            </p>
          )}
        </section>

        {/* Immediately after the full report: the correction prompt for the reported observations. */}
        <CorrectionPrompt resource={resource} />

        <section className="nb-report-limitations" aria-labelledby="limitations-title">
          <h2 id="limitations-title">Limitazioni della raccolta</h2>
          <p>Il perimetro conta: questi limiti restano validi per ogni lettura del report.</p>
          {model.limitations.length > 0 ? (
            <div className="nb-report-limitation-list">
              {model.limitations.map((limitation) => (
                <ExpandableDetail
                  key={limitation.key}
                  summary={<span>{limitation.text.split(":")[0]}:</span>}
                >
                  <p>{limitation.text}</p>
                </ExpandableDetail>
              ))}
            </div>
          ) : (
            <p>Nessuna limitazione registrata per questa raccolta.</p>
          )}
          {model.unknownLimitations.length > 0 && (
            <ExpandableDetail
              summary={<span>limitazioni tecniche non riconosciute (testo originale)</span>}
            >
              <ul>
                {model.unknownLimitations.map((limitation) => (
                  <li key={limitation}>{limitation}</li>
                ))}
              </ul>
            </ExpandableDetail>
          )}
        </section>

        <section className="nb-report-details" aria-labelledby="technical-title">
          <h2 id="technical-title">Dettagli tecnici e provenienza</h2>
          <ExpandableDetail summary={<span>Metadati della valutazione</span>}>
            <dl>
              {[
                ["Motore", model.technical.engineVersion],
                ["Registro giurisdizioni", model.technical.jurisdictionRegistryVersion],
                ["Valutazione", model.technical.evaluatedAt],
                ["Osservazioni raccolte", String(model.technical.evidenceCount)],
                ["Regole considerate", String(model.technical.consideredRules)],
                ["Regole applicate", String(model.technical.appliedRules)],
                ["Regole non applicabili", String(model.technical.notApplicableRules)],
                ["Regole indeterminate", String(model.technical.undeterminedRules)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </ExpandableDetail>
          <p className="nb-fine">
            Le fonti normative di ogni controllo sono elencate, con il collegamento HTTPS, nei
            dettagli della rispettiva osservazione nel report completo.
          </p>
          <p className="nb-fine">{model.disclaimer}</p>
        </section>
      </div>
    </div>
  );
}
