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
      {card.explanation && <p className="font-medium text-zinc-800">{card.explanation}</p>}
      <p>{card.rationale}</p>
      {card.originalOutcomeLabel && (
        <p className="text-xs text-zinc-500">
          esito tecnico originale del catalogo: {card.originalOutcomeLabel}
        </p>
      )}
      {card.applicability && (
        <p className="text-xs text-zinc-500">
          applicabilità: {card.applicability.status} · {card.applicability.reason}
        </p>
      )}
      {card.note && <p className="text-xs text-zinc-500">{card.note}</p>}
      {card.suggestions.length > 0 && (
        <ol className="list-decimal space-y-1 pl-5">
          {card.suggestions.map((suggestion) => (
            <li key={suggestion}>{suggestion}</li>
          ))}
        </ol>
      )}
      {card.sources.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 pt-2">
          {card.sources.map((source) => (
            <li key={source.url} className="text-xs">
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-indigo-600 underline decoration-indigo-600/40 underline-offset-2 hover:text-indigo-700"
              >
                {source.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function SectionHeading({ id, title }: { id: string; title: string }) {
  return (
    <h3 id={id} className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
      {title}
    </h3>
  );
}

export interface ReportViewProps {
  resource: ScanResourceV1;
  onReset: () => void;
}

/**
 * Terminal report presentation, Modern Product art direction: a compact sticky summary bar,
 * the partial-collection notice before every positive reading, one authoritative dark KPI
 * panel, pill filters and audit rows with progressive detail. No card-in-card stacking, no
 * badge grids, no terminal metaphor.
 */
export function ReportView({ resource, onReset }: ReportViewProps) {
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

  return (
    <div className="mt-10 space-y-6">
      {/* Sticky summary bar: hostname and the three actions, always reachable. */}
      <div className="no-print sticky top-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white/95 px-4 py-3 shadow-sm">
        <p className="min-w-0 break-all text-sm font-semibold">
          {model.hostname ?? "Destinazione non disponibile"}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => window.print()}>
            Stampa
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={download}>
            Scarica report (JSON)
          </Button>
          <Button type="button" variant="dark" size="sm" onClick={onReset}>
            Nuova scansione
          </Button>
        </div>
      </div>

      {/* Partial collection prevails over every positive reading below. */}
      {model.coverage.partialEvidence && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-sm font-semibold text-amber-800">Raccolta parziale</p>
          <p className="mt-0.5 text-sm leading-relaxed text-zinc-700">
            La raccolta delle osservazioni non è completa: gli esiti qui sotto non rappresentano una
            copertura totale del sito.
          </p>
          {model.coverage.warnings.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-sm leading-relaxed text-zinc-700">
              {model.coverage.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Authoritative KPI panel: one dominant summary, never a verdict. */}
      <section
        aria-labelledby="report-title"
        data-print-surface="summary"
        className="rounded-2xl bg-zinc-900 p-6 text-white sm:p-8"
      >
        <h2 id="report-title" className="break-all text-2xl font-bold tracking-tight sm:text-3xl">
          {model.hostname ?? "Destinazione non disponibile"}
        </h2>
        <p className="mt-2 text-xs font-medium uppercase tracking-wide text-zinc-400">
          {[
            formatDate(model.finishedAt),
            SCAN_STATUS_LABELS[model.status] ?? model.status,
            model.catalogVersion ? `catalogo ${model.catalogVersion}` : null,
            OVERALL_LEVEL_LABELS[model.overall.level],
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <p className="mt-3 max-w-2xl text-xl font-semibold leading-snug sm:text-2xl">
          {model.overall.message}
        </p>
        {(model.maxRisk || model.requiresHumanReview) && (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-zinc-400">
            {model.maxRisk && <p>rischio tecnico massimo osservato: {model.maxRisk}</p>}
            {model.requiresHumanReview && <p>verifica umana necessaria</p>}
          </div>
        )}
        <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {OUTCOME_PRIORITY.map((key) => (
            <KpiBlock
              key={key}
              label={FILTER_LABELS[key]}
              value={String(model.presentationCounts[key])}
            />
          ))}
        </dl>
      </section>

      <div className="no-print">
        <FilterPills
          label="Filtra i controlli"
          options={segments}
          selected={filter}
          onSelect={(key) => setFilter(key as ReportFilter)}
        />
      </div>

      <div className="min-w-0 space-y-10">
        <section aria-labelledby="attention-title">
          <SectionHeading id="attention-title" title="Cosa richiede attenzione" />
          {model.attention.length > 0 ? (
            <ul className="mt-3 space-y-2">
              {model.attention.map((card) => (
                <li key={card.evaluationId}>
                  <AuditDisclosure
                    edge={outcomeEdge[card.presentationOutcome]}
                    title={card.title}
                    meta={cardMeta(card)}
                    outcome={card.outcomeLabel}
                  >
                    <AuditDetail card={card} />
                  </AuditDisclosure>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-zinc-500">
              Nessun controllo richiede attenzione nella raccolta effettuata.
            </p>
          )}
        </section>

        {visible.length > 0 ? (
          model.themes.map((theme) => {
            const themeCards = filterCards(theme.cards, filter);
            if (themeCards.length === 0) return null;
            return (
              <section key={theme.key} aria-labelledby={`theme-${theme.key}`}>
                <SectionHeading id={`theme-${theme.key}`} title={theme.label} />
                <ul className="mt-3 space-y-2">
                  {themeCards.map((card) => (
                    <li key={card.evaluationId}>
                      <AuditDisclosure
                        edge={outcomeEdge[card.presentationOutcome]}
                        title={card.title}
                        meta={cardMeta(card)}
                        outcome={card.outcomeLabel}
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
          <p className="text-sm text-zinc-500">
            Nessun controllo in questa categoria.
            {filter === "all" ? "" : ` Filtro attivo: ${FILTER_LABELS[filter]}.`}
          </p>
        )}

        {model.suggestions.length > 0 && (
          <section aria-labelledby="suggestions-title">
            <SectionHeading id="suggestions-title" title="Suggerimenti" />
            <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-600">
              {model.suggestions.map((suggestion) => (
                <li key={suggestion}>{suggestion}</li>
              ))}
            </ol>
          </section>
        )}

        {model.limitations.length > 0 && (
          <section aria-labelledby="limitations-title">
            <SectionHeading id="limitations-title" title="Limitazioni della raccolta" />
            <div className="mt-3 space-y-1 border-t border-zinc-200">
              {model.limitations.map((limitation) => (
                <ExpandableDetail
                  key={limitation.key}
                  summary={<span className="text-sm">{limitation.text.split(":")[0]}:</span>}
                >
                  <p className="text-sm text-zinc-500">{limitation.text}</p>
                </ExpandableDetail>
              ))}
            </div>
          </section>
        )}

        {model.unknownLimitations.length > 0 && (
          <ExpandableDetail
            summary={
              <span className="text-xs">
                limitazioni tecniche non riconosciute (testo originale)
              </span>
            }
          >
            <ul className="list-disc space-y-1.5 text-sm text-zinc-500">
              {model.unknownLimitations.map((limitation) => (
                <li key={limitation}>{limitation}</li>
              ))}
            </ul>
          </ExpandableDetail>
        )}

        <ExpandableDetail summary={<span className="text-xs">dettagli tecnici</span>}>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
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
                <dt className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">{label}</dt>
                <dd className="text-zinc-600">{value}</dd>
              </div>
            ))}
          </dl>
        </ExpandableDetail>

        <p className="border-t border-zinc-200 pt-4 text-center text-xs leading-relaxed text-zinc-400">
          {model.disclaimer}
        </p>
      </div>
    </div>
  );
}
