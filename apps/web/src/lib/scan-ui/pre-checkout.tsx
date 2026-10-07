"use client";

import { useEffect, useRef } from "react";
import { FULL_REPORT_PRODUCT, REPORT_UNLOCKED_AVAILABILITY_DAYS } from "@site-compliance/shared";
import { Alert, Button, KpiBlock } from "@site-compliance/ui";
import { FUNNEL_NOTICES } from "./funnel";
import type { CheckoutPhase } from "./funnel";

/**
 * The screen a caller reaches once the scan is linked to their account and no entitlement is
 * active: the last stop before a payment.
 *
 * Everything on it comes from the shared commercial contract — the amount, the currency, the
 * one-time nature, the single-report scope, the absence of a subscription and the availability
 * window — so the sentence a visitor reads and the record a future webhook would write cannot
 * disagree. Nothing here creates an entitlement, starts a payment, opens an external page or
 * simulates a success: the component has no network of its own, and the only thing it can do is
 * report what the machine above it already did.
 *
 * The wording never promises conformity, a certification or a legal outcome, and it never names
 * the missing provider: the visitor is told that the payment is not available yet, which is the
 * only thing that is actionable.
 *
 * The control is one button, and it stays one button. Its text is derived from two facts the page
 * owns — whether this deployment can take a payment at all, and whether a payment is already
 * running — so a press never moves the target it was aimed at: while the transaction is being
 * created and while the protected window is loading, the label is the one that was pressed and the
 * spinner is what says the work is in progress. It is disabled in exactly those moments, which is
 * what makes a double click harmless. Once the provider has reported a completed payment there is
 * no control left to press and nothing to buy: the screen states that the unlock is under way, and
 * offers to ask the server again only when the wait has gone on too long.
 */

/** What the complete report contains, ordered as the unlock panel presents it. */
const UNLOCKED_CONTENTS = Object.freeze([
  "Dettagli di ogni controllo, con motivazione e osservazioni raccolte",
  "Suggerimenti operativi ordinati per priorità",
  "Fonti consultate per ciascun controllo",
  "Limitazioni della raccolta e ambito osservato",
  "Dettagli tecnici e provenienza della scansione",
  "Report in PDF e dati in JSON",
  "Prompt correttivo deterministico",
]);

/**
 * What the payment is doing, in one sentence — and nothing at all when it is not doing anything.
 *
 * These are the only strings this screen can show about a payment in flight, they are constants of
 * this build, and none of them is read from a provider's answer: an event, a message and a code
 * from outside the application are never rendered. The two sentences of the wait are the ones the
 * flow documents, because they are the only honest reading of the state: the provider said the
 * payment went through, and until the server has its own verified proof, the report stays locked.
 */
function statusMessage(phase: CheckoutPhase): string {
  switch (phase.kind) {
    case "creating_transaction":
    case "loading_checkout":
      return "Prepariamo il pagamento: la finestra protetta si apre tra un istante.";
    case "checkout_open":
      return "Completa il pagamento nella finestra protetta. Puoi anche chiuderla senza completare: non viene addebitato nulla.";
    case "waiting_for_entitlement":
      return "Pagamento ricevuto, stiamo sbloccando il report.";
    case "unlock_delayed":
      return "Il pagamento è stato ricevuto, ma lo sblocco richiede più tempo del previsto. Aggiorna lo stato tra qualche istante.";
    case "pre_checkout":
    case "checkout_error":
    case "unlocked":
      return "";
  }
}

export interface PreCheckoutProps {
  /** The server-resolved capability: this component never decides whether a payment is possible. */
  enabled: boolean;
  /** Where the payment stands. A screen that is not told is at the beginning, and says so. */
  phase?: CheckoutPhase;
  /** Wired only when a provider exists; until then there is nothing to press. */
  onContinue?: (() => void) | undefined;
  /** The delayed wait's own control: one more read of the server, never a second payment. */
  onRefresh?: (() => void) | undefined;
}

export function PreCheckout({
  enabled,
  phase = { kind: "pre_checkout" },
  onContinue,
  onRefresh,
}: PreCheckoutProps) {
  const payable = enabled && onContinue !== undefined;
  const running =
    phase.kind === "creating_transaction" ||
    phase.kind === "loading_checkout" ||
    phase.kind === "checkout_open";
  // The two phases in which nothing may be bought any more, and the one in which the report is
  // already readable: no payment control is rendered in any of them, so there is nothing to press
  // a second time and nothing that could look like an invitation to pay again.
  const settled =
    phase.kind === "waiting_for_entitlement" ||
    phase.kind === "unlock_delayed" ||
    phase.kind === "unlocked";
  const live = payable && !running && !settled;
  const status = statusMessage(phase);

  const controlRef = useRef<HTMLButtonElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const coveredRef = useRef(false);

  /**
   * The provider's window is a frame this page cannot see into, so it cannot take the focus back
   * when it goes: a browser moves the focus to the document the moment the element that held it is
   * removed, which leaves a keyboard user at the top of the page. So the screen waits — the focus
   * comes back here, to the control the window covered, or to the sentence that replaced it when
   * there is no control left to press.
   */
  useEffect(() => {
    if (phase.kind === "checkout_open") {
      coveredRef.current = true;
      return;
    }
    if (!coveredRef.current) return;
    coveredRef.current = false;
    if (phase.kind === "waiting_for_entitlement" || phase.kind === "unlock_delayed")
      statusRef.current?.focus();
    else controlRef.current?.focus();
  }, [phase.kind]);

  return (
    <section className="nb-wrap nb-section nb-checkout" aria-labelledby="checkout-title">
      <span className="nb-eyebrow">ULTIMO PASSAGGIO</span>
      <h2 id="checkout-title">Report completo</h2>
      <p>
        La scansione è collegata al tuo account. Manca solo lo sblocco del report completo: resta un
        pagamento unico per questa scansione, che non si rinnova e non attiva alcun abbonamento.
      </p>
      <div className="nb-kpis">
        <KpiBlock label="Importo" value={FULL_REPORT_PRODUCT.priceDisplay} />
        <KpiBlock label="Tipo di pagamento" value="Una tantum" />
        <KpiBlock label="Report inclusi" value="1" />
        <KpiBlock
          label="Disponibilità del report sbloccato"
          value={`${REPORT_UNLOCKED_AVAILABILITY_DAYS} giorni`}
        />
      </div>
      <p className="nb-fine">
        {FULL_REPORT_PRODUCT.priceIncludesTax ? "IVA inclusa dove applicabile. " : ""}
        Un solo report, quello di questa scansione: nessun abbonamento, nessun rinnovo automatico,
        nessun credito residuo.
      </p>

      <h3>Cosa contiene</h3>
      <ul>
        {UNLOCKED_CONTENTS.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>

      {/* A refusal is an alert: it is announced when it appears, and it never replaces the control,
          which stays pressable so the visitor can try again straight away. */}
      {phase.kind === "checkout_error" && (
        <Alert variant="danger">
          <p>{FUNNEL_NOTICES[phase.notice]}</p>
        </Alert>
      )}

      {/* The whole block is one polite live region, and it exists in every phase — including the
          empty one — because a region that is added to the document at the same time as its text is
          a region screen readers very often do not announce. */}
      <div ref={statusRef} tabIndex={-1} role="status" aria-live="polite" aria-atomic="true">
        {status !== "" && <p className="nb-fine">{status}</p>}
        {phase.kind === "unlock_delayed" && onRefresh !== undefined && (
          <Button onClick={onRefresh}>Aggiorna stato</Button>
        )}
      </div>

      {!settled && (
        <>
          <Button
            ref={controlRef}
            size="lg"
            // The spinner is the only thing that changes while the request is in flight, and the
            // button carries `disabled` with it: the label under the pointer is the one that was
            // pressed, and a second click cannot reach the server.
            loading={running}
            disabled={!live}
            aria-describedby={payable ? "checkout-support" : "checkout-unavailable"}
            onClick={live ? onContinue : undefined}
          >
            {payable ? "Continua al pagamento" : "Pagamento non ancora disponibile"}
          </Button>
          <p id={payable ? "checkout-support" : "checkout-unavailable"} className="nb-fine">
            {payable
              ? "Il pagamento si completa su una pagina esterna protetta; il report resta qui."
              : "Il pagamento non è ancora attivabile da questa pagina. Non è stato addebitato nulla e puoi continuare a consultare la proiezione gratuita."}
          </p>
        </>
      )}
    </section>
  );
}
