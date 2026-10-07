"use client";

import { FULL_REPORT_PRODUCT, REPORT_UNLOCKED_AVAILABILITY_DAYS } from "@site-compliance/shared";
import { Button, KpiBlock } from "@site-compliance/ui";

/**
 * The screen a caller reaches once the scan is linked to their account and no entitlement is
 * active: the last stop before a payment.
 *
 * Everything on it comes from the shared commercial contract — the amount, the currency, the
 * one-time nature, the single-report scope, the absence of a subscription and the availability
 * window — so the sentence a visitor reads and the record a future webhook would write cannot
 * disagree. Nothing here creates an entitlement, starts a payment, opens an external page or
 * simulates a success: with no provider wired, the control is disabled and says so.
 *
 * The wording never promises conformity, a certification or a legal outcome, and it never names
 * the missing provider: the visitor is told that the payment is not available yet, which is the
 * only thing that is actionable.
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

export function PreCheckout({
  enabled,
  onContinue,
}: {
  /** The server-resolved capability: this component never decides whether a payment is possible. */
  enabled: boolean;
  /** Wired only when a provider exists; until then there is nothing to press. */
  onContinue?: (() => void) | undefined;
}) {
  const payable = enabled && onContinue !== undefined;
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

      <Button
        size="lg"
        disabled={!payable}
        aria-describedby="checkout-unavailable"
        onClick={payable ? onContinue : undefined}
      >
        {payable ? "Continua al pagamento" : "Pagamento non ancora disponibile"}
      </Button>
      <p id="checkout-unavailable" className="nb-fine">
        {payable
          ? "Il pagamento si completa su una pagina esterna protetta; il report resta qui."
          : "Il pagamento non è ancora attivabile da questa pagina. Non è stato addebitato nulla e puoi continuare a consultare la proiezione gratuita."}
      </p>
    </section>
  );
}
