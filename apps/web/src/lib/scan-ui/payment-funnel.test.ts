import { describe, expect, it } from "vitest";
import { resolveCheckoutCapability } from "@site-compliance/shared";
import {
  checkoutAvailable,
  checkoutEnabled,
  checkoutPhase,
  funnelReducer,
  initialFunnelState,
} from "./funnel";
import type { FunnelEvent, FunnelState } from "./funnel";

/**
 * The payment, as the machine that decides it.
 *
 * The rules proved here are the ones a browser cannot be trusted with: an event only moves the
 * machine from the one phase it is accepted in, a repeated or out-of-order event is a no-op rather
 * than a second request, and the transition to the unlocked step happens for exactly one reason —
 * the server's own answer — never for a payment event.
 */

const AVAILABLE = resolveCheckoutCapability("paddle", { server: true, browser: true });
const SERVER_ONLY = resolveCheckoutCapability("paddle", { server: true, browser: false });

/** The state a visitor with no entitlement and no started payment is in. */
function atCheckout(capability = AVAILABLE): FunnelState {
  return [
    { type: "session", session: { kind: "authenticated" } } as const,
    { type: "claim_settled", access: "checkout" } as const,
  ].reduce(funnelReducer, initialFunnelState(capability));
}

function run(state: FunnelState, ...events: readonly FunnelEvent[]): FunnelState {
  return events.reduce(funnelReducer, state);
}

/** The machine walked to the phase a test needs, one legal event at a time. */
const creating = () => run(atCheckout(), { type: "checkout_started" });
const loading = () => run(creating(), { type: "transaction_ready" });
const open = () => run(loading(), { type: "checkout_opened" });
const waiting = () => run(open(), { type: "payment_received" });
const delayed = () => run(waiting(), { type: "entitlement_pending" });

describe("the payment machine", () => {
  it("starts from the control, and only from a deployment that can take a payment", () => {
    expect(checkoutPhase(atCheckout()).kind).toBe("pre_checkout");
    expect(checkoutEnabled(atCheckout())).toBe(true);
    expect(checkoutAvailable(atCheckout())).toBe(true);

    // The capability is checked by the machine itself: a phase a component could reach by a bug
    // still cannot start a transaction this deployment could not open.
    const serverOnly = run(atCheckout(SERVER_ONLY), { type: "checkout_started" });
    expect(serverOnly.payment.kind).toBe("pre_checkout");
    expect(checkoutEnabled(serverOnly)).toBe(false);
    expect(checkoutAvailable(serverOnly)).toBe(false);
  });

  it("accepts a press once, and only in a phase where pressing means something", () => {
    const started = creating();
    expect(started.payment).toEqual({ kind: "creating_transaction" });
    // A second press — the double click, the repeated render, the stale handler — cannot start a
    // second transaction: the phase it is accepted from is gone.
    expect(run(started, { type: "checkout_started" }).payment).toEqual({
      kind: "creating_transaction",
    });
    // And it cannot be accepted once a payment is beyond that phase, or once the report is open.
    for (const state of [loading(), open(), waiting(), delayed()])
      expect(run(state, { type: "checkout_started" }).payment).toEqual(state.payment);

    // After a refusal the control is live again, because retrying is the visitor's decision.
    const refused = run(creating(), { type: "checkout_refused", notice: "checkout_unavailable" });
    expect(refused.payment).toEqual({ kind: "checkout_error", notice: "checkout_unavailable" });
    expect(checkoutEnabled(refused)).toBe(true);
    expect(run(refused, { type: "checkout_started" }).payment).toEqual({
      kind: "creating_transaction",
    });
  });

  it("walks one phase per event, and never skips one", () => {
    // Each event is accepted from exactly one phase, so an answer that arrives twice — or arrives
    // late, after the phase it belonged to has moved on — cannot move the machine a second time.
    expect(run(atCheckout(), { type: "transaction_ready" }).payment.kind).toBe("pre_checkout");
    expect(run(creating(), { type: "checkout_opened" }).payment.kind).toBe("creating_transaction");
    expect(run(loading(), { type: "transaction_ready" }).payment.kind).toBe("loading_checkout");
    expect(run(open(), { type: "checkout_opened" }).payment.kind).toBe("checkout_open");
    expect(run(open(), { type: "entitlement_pending" }).payment.kind).toBe("checkout_open");
    expect(run(waiting(), { type: "checkout_refresh" }).payment.kind).toBe(
      "waiting_for_entitlement",
    );
    expect(run(delayed(), { type: "entitlement_pending" }).payment.kind).toBe("unlock_delayed");
  });

  it("turns a completed payment into a wait, and never into access", () => {
    const afterPayment = waiting();
    expect(afterPayment.step).toBe("checkout");
    expect(afterPayment.payment).toEqual({ kind: "waiting_for_entitlement" });
    // The client event is a hint and nothing else: the step is still the pre-checkout, no session
    // was invented, no notice claims a success, and nothing about the report changed.
    expect(checkoutPhase(afterPayment)).toEqual({ kind: "waiting_for_entitlement" });
    expect(afterPayment.notice).toBeNull();
    // Repeating it changes nothing, and a close that arrives after it cannot walk the machine back
    // to a control that would offer to sell the report a second time.
    expect(run(afterPayment, { type: "payment_received" }).payment).toEqual(afterPayment.payment);
    expect(run(afterPayment, { type: "checkout_closed" }).payment).toEqual(afterPayment.payment);
  });

  it("closes the checkout back onto the control, with no error and nothing created", () => {
    for (const state of [loading(), open()]) {
      const closed = run(state, { type: "checkout_closed" });
      expect(closed.payment).toEqual({ kind: "pre_checkout" });
      expect(closed.notice).toBeNull();
      expect(closed.step).toBe("checkout");
    }
    // A close is refused in every other phase: it is a fact about a window, and there is no window
    // in the phases before it or after the payment it was closed on.
    for (const state of [atCheckout(), creating(), waiting(), delayed()])
      expect(run(state, { type: "checkout_closed" }).payment).toEqual(state.payment);
  });

  it("waits, then says the wait is long, then waits again — and never sells again", () => {
    const late = delayed();
    expect(checkoutPhase(late)).toEqual({ kind: "unlock_delayed" });
    // The control is inert in the delayed state: the only thing the visitor may do is ask the
    // server again, which is the same wait and not a second purchase.
    expect(checkoutEnabled(late)).toBe(false);
    expect(run(late, { type: "checkout_started" }).payment).toEqual({ kind: "unlock_delayed" });
    expect(run(late, { type: "checkout_refresh" }).payment).toEqual({
      kind: "waiting_for_entitlement",
    });
  });

  it("unlocks on the server's answer alone, from either waiting phase", () => {
    for (const state of [waiting(), delayed()]) {
      const unlocked = run(state, { type: "entitlement_active" });
      expect(unlocked.step).toBe("unlocked");
      expect(unlocked.session).toEqual({ kind: "authenticated" });
      expect(unlocked.dialog).toEqual({ kind: "closed" });
      // The payment is over: the phase is reset, so a later render cannot show a control from a
      // purchase that has already completed.
      expect(unlocked.payment).toEqual({ kind: "pre_checkout" });
      expect(checkoutPhase(unlocked)).toEqual({ kind: "unlocked" });
      expect(checkoutEnabled(unlocked)).toBe(false);
    }
    // An answer that arrives before the payment was even started — or after the report is already
    // open — changes nothing: there is one transition into the report, and this is not it.
    expect(run(atCheckout(), { type: "entitlement_active" }).step).toBe("checkout");
    const open_ = run(waiting(), { type: "entitlement_active" });
    expect(run(open_, { type: "entitlement_active" })).toBe(open_);
  });

  it("reads a reuse of an existing entitlement as a wait, not as a purchase", () => {
    // The server found an active entitlement between the page load and the press: nothing was
    // created, nothing is owed, and the phase it enters is the one whose first act is a read.
    const reused = run(creating(), { type: "checkout_already_unlocked" });
    expect(reused.payment).toEqual({ kind: "waiting_for_entitlement" });
    expect(run(atCheckout(), { type: "checkout_already_unlocked" }).payment.kind).toBe(
      "pre_checkout",
    );
  });

  it("refuses a late failure once the report is open, and never before it started", () => {
    // A webhook that beat the provider's own callback to this page: the answer arrives after the
    // entitlement did, and it must not put an error in front of a report the visitor can read.
    const unlocked = run(waiting(), { type: "entitlement_active" });
    expect(run(unlocked, { type: "checkout_refused", notice: "checkout_failed" })).toBe(unlocked);
    expect(
      run(atCheckout(), { type: "checkout_refused", notice: "checkout_failed" }).payment,
    ).toEqual({ kind: "pre_checkout" });
  });

  it("resets the payment whenever the claim settles, in either direction", () => {
    // The claim re-reads the report and the projection: whatever the payment was doing belongs to
    // the principal before that answer, and no phase from before it may be resumed on top of it.
    for (const state of [creating(), loading(), open(), waiting(), delayed()])
      expect(run(state, { type: "claim_settled", access: "checkout" }).payment).toEqual({
        kind: "pre_checkout",
      });
  });

  it("is one phase and not a bundle of flags", () => {
    // Every phase the component branches on is reachable, and each one is a single value: there is
    // no second boolean to fall out of step with it, which is what makes a double click, a
    // re-render and a refresh incapable of duplicating a request.
    const kinds = [atCheckout(), creating(), loading(), open(), waiting(), delayed()].map(
      (state) => checkoutPhase(state).kind,
    );
    expect(kinds).toEqual([
      "pre_checkout",
      "creating_transaction",
      "loading_checkout",
      "checkout_open",
      "waiting_for_entitlement",
      "unlock_delayed",
    ]);
    expect(
      checkoutPhase(run(creating(), { type: "checkout_refused", notice: "checkout_failed" })),
    ).toEqual({ kind: "checkout_error", notice: "checkout_failed" });
  });
});
