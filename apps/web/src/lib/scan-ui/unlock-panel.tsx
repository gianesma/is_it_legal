"use client";

import type { RefObject } from "react";
import { FULL_REPORT_PRODUCT, REPORT_UNLOCKED_AVAILABILITY_DAYS } from "@site-compliance/shared";
import { Alert, Button } from "@site-compliance/ui";
import { FUNNEL_NOTICES } from "./funnel";
import type { FunnelState, UnlockAction } from "./funnel";

/**
 * The locked area and the call to action of an unentitled caller.
 *
 * Two rules govern everything below.
 *
 * The first is that the blurred part carries no real data. Nothing here is a hidden or styled-over
 * copy of the report: the sections are the same generic names the unlocked report uses, the rows
 * are decorative bars with percentage widths and no text, and the panel is marked `aria-hidden`
 * so a screen reader never announces them as content. The complete report was never sent to this
 * browser — no rule title, no identifier, no evidence, no suggestion, no source, no technical
 * detail, no prompt — so there is nothing here to blur away. The paragraph in `sr-only` states
 * that plainly instead of leaving a screen-reader user with nine silent boxes.
 *
 * The second is that the price, the durations and the promise are not written here: they are the
 * shared commercial contract, so the sentence on screen is the same one the policy enforces.
 *
 * The call to action states what the visitor gets for one payment and nothing more: it never
 * promises conformity, a certification, a legal outcome or an automatic correction. The control is
 * disabled only when the flow cannot proceed — the deployment offers no authentication, or a claim
 * is already running — and never to simulate a payment state.
 */

/**
 * The sections of the complete report, in the order the unlocked report presents them: product
 * vocabulary that is already public, never a title, an identifier or a finding of this scan.
 */
const LOCKED_SECTIONS = Object.freeze([
  {
    key: "attention",
    title: "Controlli che richiedono attenzione",
    description: "Cosa è stato osservato controllo per controllo, con la motivazione e le prove.",
  },
  {
    key: "positives",
    title: "Aspetti tecnici positivi",
    description:
      "I controlli che non hanno prodotto segnali, con la stessa struttura di dettaglio.",
  },
  {
    key: "suggestions",
    title: "Suggerimenti prioritari",
    description: "Le indicazioni operative ordinate per priorità.",
  },
  {
    key: "sources",
    title: "Fonti",
    description: "Le fonti consultate per ciascun controllo.",
  },
  {
    key: "limitations",
    title: "Limitazioni",
    description: "I limiti della raccolta e dell'ambito osservato.",
  },
  {
    key: "technical",
    title: "Dettagli tecnici",
    description: "Provenienza, versioni e parametri della scansione.",
  },
  {
    key: "pdf",
    title: "Report in PDF",
    description: "Il documento completo, pronto da archiviare o condividere.",
  },
  {
    key: "json",
    title: "Dati JSON",
    description: "Lo stesso report in formato strutturato, per altri strumenti.",
  },
  {
    key: "prompt",
    title: "Prompt correttivo",
    description: "Il prompt deterministico che descrive i problemi osservati.",
  },
] as const);

/**
 * How many sections carry a decorative placeholder before the fade. Four rows in total: enough for
 * the composition to read as existing content that continues below, never enough to look like a
 * table of real findings.
 */
const PLACEHOLDER_SECTIONS = 4;

export const UNLOCK_CTA_LABEL = `Sblocca il report completo — ${FULL_REPORT_PRODUCT.priceDisplay}`;

export const UNLOCK_CTA_SUPPORT = `Pagamento una tantum. Include dettagli dei controlli, suggerimenti, fonti, PDF, dati JSON e prompt correttivo. Il report sbloccato resta disponibile per ${REPORT_UNLOCKED_AVAILABILITY_DAYS} giorni.`;

export function UnlockPanel({
  state,
  action,
  onUnlock,
  onDismissNotice,
  ctaRef,
}: {
  state: FunnelState;
  action: UnlockAction;
  onUnlock: () => void;
  onDismissNotice: () => void;
  /** The control focus returns to when the dialog closes. */
  ctaRef: RefObject<HTMLButtonElement | null>;
}) {
  // A refusal the visitor caused is theirs to dismiss; a state of the deployment — no
  // authentication, or a session read that failed — belongs to the control and stays until the
  // control can do something else.
  const dismissible = state.notice !== null;
  const notice =
    state.notice ?? (action.kind === "blocked" || action.kind === "retry" ? action.notice : null);
  return (
    <>
      <section className="nb-locked" aria-labelledby="locked-title">
        <h2 id="locked-title">Report completo</h2>
        <p>
          Il report completo raccoglie tutto ciò che questa scansione ha osservato, controllo per
          controllo. Le sezioni qui sotto sono bloccate: i loro contenuti non sono stati inviati a
          questo browser.
        </p>
        <ol className="nb-locked-index">
          {LOCKED_SECTIONS.map((section, index) => (
            <li key={section.key} className="nb-locked-item">
              <span className="nb-locked-number" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div>
                <h3>{section.title}</h3>
                <p>{section.description}</p>
                {index < PLACEHOLDER_SECTIONS && (
                  <span className="nb-locked-rows" aria-hidden="true">
                    <span className="nb-skeleton nb-skeleton-wide" />
                    <span className="nb-skeleton nb-skeleton-narrow" />
                  </span>
                )}
              </div>
            </li>
          ))}
        </ol>
        <p className="sr-only">
          Le nove sezioni elencate sono bloccate. I loro contenuti — titoli dei controlli,
          identificatori, motivazioni, osservazioni, suggerimenti, fonti, dettagli tecnici, PDF,
          dati JSON e prompt correttivo — non sono stati inviati a questo browser e non sono
          presenti in questa pagina: le barre che precedono il riquadro di acquisto sono una
          rappresentazione grafica generica, non testo nascosto. Per leggerli occorre sbloccare il
          report completo.
        </p>
        <div className="nb-locked-fade" aria-hidden="true" />
      </section>

      <aside className="nb-cta" aria-labelledby="unlock-cta-title">
        <h2 id="unlock-cta-title">Sblocca il report completo</h2>
        {notice !== null && (
          <Alert variant={action.kind === "blocked" ? "warn" : "danger"}>
            <p>{FUNNEL_NOTICES[notice]}</p>
            {dismissible && (
              <Button variant="quiet" onClick={onDismissNotice}>
                Chiudi avviso
              </Button>
            )}
          </Alert>
        )}
        <Button
          ref={ctaRef}
          size="lg"
          loading={action.kind === "busy"}
          disabled={action.kind === "busy" || action.kind === "blocked"}
          onClick={onUnlock}
        >
          {UNLOCK_CTA_LABEL}
        </Button>
        <p>{UNLOCK_CTA_SUPPORT}</p>
      </aside>
    </>
  );
}
