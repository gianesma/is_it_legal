"use client";

import { useMemo, useState } from "react";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import {
  AuditDisclosure,
  Button,
  ExpandableDetail,
  FilterPills,
  KpiBlock,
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
          <h3>Suggerimenti</h3>
          <ol className="nb-suggestions">
            {card.suggestions.map((suggestion) => (
              <li key={suggestion}>{suggestion}</li>
            ))}
          </ol>
        </>
      )}
      {card.sources.length > 0 && (
        <>
          <h3>Fonti</h3>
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

function SectionHeading({ id, title }: { id: string; title: string }) {
  return (
    <h3 id={id} className="nb-eyebrow">
      {title}
    </h3>
  );
}

export interface ReportViewProps {
  resource: ScanResourceV1;
  onReset: () => void;
}

/**
 * Terminal report presentation, Neo-Brutalist direction: the hostname and the three actions
 * stay reachable at the top, the partial-collection notice prevails over every positive
 * reading below, one authoritative KPI panel carries the exclusive counts, and the audit
 * rows open progressively. Every number comes from the same exclusive derivation.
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
      {/* Toolbar: hostname and the three actions, always reachable and never printed. */}
      <section className="nb-yellow nb-section">
        <div className="nb-wrap">
          <div className="nb-report-top">
            <div>
              <span className="nb-eyebrow">REPORT TECNICO</span>
              <h1>{model.hostname ?? "Destinazione non disponibile"}</h1>
              <p>
                {formatDate(model.finishedAt)} · {SCAN_STATUS_LABELS[model.status] ?? model.status}{" "}
                ·{" "}
                {model.catalogVersion
                  ? `catalogo ${model.catalogVersion}`
                  : "catalogo non indicato"}{" "}
                · {OVERALL_LEVEL_LABELS[model.overall.level]}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Partial collection prevails over every positive reading below. */}
      {model.coverage.partialEvidence && (
        <section className="nb-wrap nb-section">
          <aside className="nb-card nb-coverage">
            <span className="nb-badge">! RACCOLTA PARZIALE</span>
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
          </aside>
        </section>
      )}

      {/* Authoritative KPI panel: one dominant summary, never a verdict. */}
      <section aria-labelledby="report-title" className="nb-dark nb-section">
        <div className="nb-wrap">
          <span className="nb-eyebrow">IL QUADRO OSSERVATO</span>
          <h2 id="report-title">Sintesi prudente</h2>
          <p className="nb-lead">{model.overall.message}</p>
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
        </div>
      </section>

      <section
        className="nb-wrap nb-section nb-report-highlights"
        aria-label="Sintesi dei controlli"
      >
        {[
          {
            id: "attention-title",
            title: "Aspetti che richiedono attenzione",
            cards: model.attention,
            empty: "Nessun controllo richiede attenzione nella raccolta effettuata.",
          },
          {
            id: "positive-title",
            title: "Aspetti tecnici positivi osservati",
            cards: filterCards(model.orderedCards, "no_concern_observed"),
            empty: "Nessun esito tecnico positivo osservato nella raccolta effettuata.",
          },
        ].map((section) => (
          <section key={section.id} aria-labelledby={section.id}>
            <SectionHeading id={section.id} title={section.title} />
            {section.cards.length ? (
              <ul className="nb-audit-list">
                {section.cards.slice(0, 1).map((card) => (
                  <li key={card.evaluationId}>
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
                ))}
              </ul>
            ) : (
              <p>{section.empty}</p>
            )}
            {section.cards.length > 1 && (
              <details className="nb-more-aspects">
                <summary>Altri {section.cards.length - 1} aspetti in questa categoria</summary>
                <ul className="nb-audit-list">
                  {section.cards.slice(1).map((card) => (
                    <li key={card.evaluationId}>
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
                  ))}
                </ul>
              </details>
            )}
          </section>
        ))}
      </section>

      <section className="nb-dark nb-section" aria-label="Conteggi del report">
        <div className="nb-wrap">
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
          <p>{model.orderedCards.length} controlli · ogni esito compare in una sola categoria.</p>
          <div className="nb-button-row">
            <span className="nb-badge">
              ! Rischio tecnico massimo: {model.maxRisk ?? "Non determinato"}
            </span>
            <span className="nb-badge">
              ↗ Verifica umana:{" "}
              {model.requiresHumanReview ? "necessaria" : "non richiesta dai controlli"}
            </span>
          </div>
        </div>
      </section>
      <section className="nb-wrap nb-section" aria-label="Esporta il report">
        <div className="nb-button-row">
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
        <p role="status" aria-live="polite">
          {downloadState}
        </p>
      </section>

      <section className="nb-wrap nb-section">
        <h2>Report completo</h2>
        <div>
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
                <SectionHeading id={`theme-${theme.key}`} title={theme.label} />
                <ul className="nb-audit-list">
                  {themeCards.map((card) => (
                    <li key={card.evaluationId}>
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

      <section className="nb-sage nb-section">
        <div className="nb-wrap nb-two">
          <div>
            <span className="nb-eyebrow">PASSI SUCCESSIVI</span>
            <h2 id="suggestions-title">Una traccia per approfondire.</h2>
            {model.suggestions.length > 0 ? (
              <ol className="nb-suggestions" aria-labelledby="suggestions-title">
                {model.suggestions.map((suggestion) => (
                  <li key={suggestion}>{suggestion}</li>
                ))}
              </ol>
            ) : (
              <p>Nessun suggerimento aggiuntivo per la raccolta effettuata.</p>
            )}
          </div>
          <div className="nb-card">
            <span className="nb-badge" id="limitations-title">
              ! LIMITAZIONI
            </span>
            <h2>Il perimetro conta.</h2>
            {model.limitations.length > 0 ? (
              <>
                {model.limitations.map((limitation) => (
                  <ExpandableDetail
                    key={limitation.key}
                    summary={<span>{limitation.text.split(":")[0]}:</span>}
                  >
                    <p>{limitation.text}</p>
                  </ExpandableDetail>
                ))}
              </>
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
          </div>
        </div>
      </section>

      <section className="nb-wrap nb-section">
        <ExpandableDetail summary={<span>Dettagli tecnici e provenienza</span>}>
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
        <p className="nb-fine">{model.disclaimer}</p>
      </section>
      <CorrectionPrompt resource={resource} />
    </div>
  );
}
