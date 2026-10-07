import { NO_CHECKOUT_CAPABILITY, isCheckoutAvailable } from "@site-compliance/shared";
import type { CheckoutCapability } from "@site-compliance/shared";

/**
 * The unlock funnel, as one explicit machine.
 *
 * The page has five things to keep true at once — which step of the funnel is on screen, what the
 * server said about the session, which sub-step of the dialog is open, whether a request is in
 * flight, and what the last notice was — and every one of them used to be its own `useState`. A
 * bundle of independent booleans like that produces states nobody designed: a dialog open on an
 * authenticated session, a claim running twice, a form shown to someone who is already signed in.
 * Here the reachable states are enumerated, the events are the only way in, and a repeated event
 * is a no-op rather than a second request. Nothing in this module performs I/O: it is a pure
 * function, so every transition below is asserted directly in `funnel.test.ts`.
 *
 * It carries no report content and no personal data. The only personal value the flow handles —
 * the address and the one-time code — never enters this state: it lives in the uncontrolled form
 * fields of the dialog for as long as the request is in flight and is never stored anywhere.
 */

/** Which step of the funnel the page is rendering. */
export type FunnelStep =
  /** The free projection is on screen and no unlock attempt is running. */
  | "preview"
  /** The sign-in dialog is open: the address step or the code step. */
  | "auth"
  /** A verified session is being linked to this scan. */
  | "claim"
  /** The caller owns the scan and holds no active entitlement: the pre-checkout screen. */
  | "checkout"
  /** The caller owns the scan and the complete report is loaded. */
  | "unlocked";

/**
 * What the server said about this browser's session. `disabled` and `unavailable` are distinct on
 * purpose: one means this deployment does not offer authentication at all, the other means it does
 * and could not answer right now, and only the second is worth retrying.
 */
export type SessionState =
  | { readonly kind: "unknown" }
  | { readonly kind: "anonymous" }
  | { readonly kind: "authenticated" }
  | { readonly kind: "disabled" }
  | { readonly kind: "unavailable" };

/** The dialog, split by step. `closed` is a step, not a flag on either of the others. */
export type AuthDialogState =
  | { readonly kind: "closed" }
  | {
      readonly kind: "email";
      readonly status: "idle" | "sending";
      readonly error: FunnelNotice | null;
    }
  | {
      readonly kind: "code";
      readonly status: "idle" | "verifying" | "resending";
      readonly error: FunnelNotice | null;
      /** Seconds before another code may be requested; the server's cooldown, never invented. */
      readonly resendSeconds: number;
    };

/**
 * The closed set of messages a visitor can be shown. Each one is written in Italian, says what the
 * person can do next, and carries nothing about the infrastructure: no provider, no host, no port,
 * no database, no stack, no code from a response. The key is the whole contract — a caller never
 * passes a string, so an untrusted response cannot reach the screen through this path.
 */
export const FUNNEL_NOTICES = Object.freeze({
  auth_unavailable:
    "L'accesso non è disponibile in questo momento. Riprova più tardi: la scansione resta al suo posto.",
  email_unavailable: "Non è stato possibile inviare il codice. Riprova fra qualche minuto.",
  /** Format refusal only: it is the same for every address, so it says nothing about an account. */
  invalid_email: "Controlla l'indirizzo email e riprova.",
  too_many_attempts: "Troppi tentativi. Attendi qualche minuto prima di riprovare.",
  session_expired: "La sessione è scaduta. Richiedi un nuovo codice per continuare.",
  claim_not_allowed:
    "Non è stato possibile collegare questa scansione all'account. Riprova più tardi.",
  scan_not_found: "La scansione richiesta non è più disponibile.",
  report_not_ready: "Il report completo non è ancora disponibile per questa scansione.",
  checkout_unavailable:
    "Il servizio di pagamento non è disponibile in questo momento. Riprova più tardi.",
  /**
   * The attempt that already exists is still being prepared. It is deliberately not a failure and
   * deliberately not a retry: pressing again while the first request is in flight is what produces
   * this answer, and the safest thing to do with it is wait rather than start a second one.
   */
  checkout_pending:
    "Un pagamento per questa scansione è già in preparazione. Attendi qualche istante e riprova.",
  /** A payment that did not go through. Nothing was unlocked, and the report stays where it is. */
  checkout_failed: "Il pagamento non è stato completato. Puoi riprovare quando vuoi.",
  temporary_error: "Si è verificato un errore temporaneo. Riprova fra qualche minuto.",
  invalid_code: "Il codice non è valido o è scaduto. Controlla le cifre e riprova.",
} as const);

export type FunnelNotice = keyof typeof FUNNEL_NOTICES;

/**
 * The payment, as one explicit machine of its own, nested in the funnel's `checkout` step.
 *
 * It exists for the same reason the funnel does. A purchase that goes through the browser has
 * seven things to keep apart — a request that has not been sent, one that is in flight, a script
 * that is being loaded, an overlay that is open, an entitlement that is being awaited, a wait that
 * has gone on too long, and a refusal — and every pair of them used to be a pair of booleans that
 * could disagree. Here they are one closed union: the interface branches on the phase, and a
 * repeated or out-of-order event is a no-op rather than a second request.
 *
 * `unlocked` is the eighth state and it is not stored here: it is the funnel's own terminal step,
 * because the complete report is one fact and holding it twice would let the two copies disagree.
 * `checkoutPhase` below is the whole set, in one value, for a component that wants to branch on it.
 */
export type PaymentPhase =
  /** Nothing has been asked for: the control is ready, or disabled by the deployment's capability. */
  | { readonly kind: "pre_checkout" }
  /** The request that creates (or reuses) the transaction is in flight. */
  | { readonly kind: "creating_transaction" }
  /** The transaction exists and the checkout library is being loaded to open it. */
  | { readonly kind: "loading_checkout" }
  /** The provider's overlay is on screen and the buyer is paying in it. */
  | { readonly kind: "checkout_open" }
  /** The provider reported a completed payment: the server has been asked, and is being asked. */
  | { readonly kind: "waiting_for_entitlement" }
  /** The wait above ended without an entitlement: the visitor may ask again, and is told so. */
  | { readonly kind: "unlock_delayed" }
  /** A load, a payment or an answer that failed, with the sentence that goes with it. */
  | { readonly kind: "checkout_error"; readonly notice: FunnelNotice };

/** Every state the payment can be observed in, including the one the funnel's step owns. */
export type CheckoutPhase = PaymentPhase | { readonly kind: "unlocked" };

export interface FunnelState {
  readonly step: FunnelStep;
  readonly session: SessionState;
  readonly dialog: AuthDialogState;
  /** The last refusal worth showing next to the call to action, cleared on the next attempt. */
  readonly notice: FunnelNotice | null;
  /** Resolved by the server and passed in; this module never decides whether a payment is possible. */
  readonly checkout: CheckoutCapability;
  /** Where the payment stands. Meaningful on the `checkout` step, and only there. */
  readonly payment: PaymentPhase;
}

export type FunnelEvent =
  /** The session read finished. An authenticated answer starts the claim by itself. */
  | { readonly type: "session"; readonly session: SessionState }
  /** The visitor asked to unlock: opens the dialog, or goes straight to the claim when signed in. */
  | { readonly type: "open" }
  | { readonly type: "close" }
  /** The session read failed and the visitor asks for it again. */
  | { readonly type: "retry_session" }
  | { readonly type: "submit_email" }
  /** The code was accepted for delivery; `resendSeconds` is the server's own cooldown. */
  | { readonly type: "email_sent"; readonly resendSeconds: number }
  | { readonly type: "email_failed"; readonly notice: FunnelNotice }
  /** Back from the code step to the address step, to correct the address. */
  | { readonly type: "edit_email" }
  | { readonly type: "submit_code" }
  | { readonly type: "code_failed"; readonly notice: FunnelNotice }
  | { readonly type: "resend" }
  /** One second of the resend cooldown elapsed. */
  | { readonly type: "tick" }
  /** The claim finished: the caller owns the scan, with or without an entitlement. */
  | { readonly type: "claim_settled"; readonly access: "unlocked" | "checkout" }
  /** The session was gone before the scan could be linked; the scan itself is untouched. */
  | { readonly type: "session_expired" }
  /** The claim was refused for any other reason, or the request failed. */
  | { readonly type: "claim_failed"; readonly notice: FunnelNotice }
  | { readonly type: "notice"; readonly notice: FunnelNotice }
  | { readonly type: "dismiss_notice" }
  /** The visitor pressed the payment control: the one event that opens a purchase. */
  | { readonly type: "checkout_started" }
  /** The server answered with a transaction, or reused the one that already existed. */
  | { readonly type: "transaction_ready" }
  /** The checkout library was loaded and the overlay is on screen. */
  | { readonly type: "checkout_opened" }
  /** The server said this report is unlocked already: the answer is a read, not a wait. */
  | { readonly type: "checkout_already_unlocked" }
  /** The purchase could not be started or completed, with the sentence to show. */
  | { readonly type: "checkout_refused"; readonly notice: FunnelNotice }
  /** The buyer closed the provider's window without completing: back to the control, no error. */
  | { readonly type: "checkout_closed" }
  /** The provider reported a completed payment. A hint for the interface, never a grant. */
  | { readonly type: "payment_received" }
  /** The wait for the server's own grant ended without one: the delayed case, with its control. */
  | { readonly type: "entitlement_pending" }
  /** The report is unlocked for this account, as the server's own answer states. */
  | { readonly type: "entitlement_active" }
  /** The visitor asked the server again after a delayed unlock. */
  | { readonly type: "checkout_refresh" };

/**
 * Cooldown used only when the server does not state one. The shipped default of
 * `AUTH_CODE_RESEND_COOLDOWN_SECONDS` is 60, and an operator who changes it moves the header too:
 * the header is the value this interface actually obeys.
 */
export const RESEND_COOLDOWN_FALLBACK_SECONDS = 60;

/** The longest cooldown the interface will hold, whatever a response claims. */
const RESEND_COOLDOWN_CEILING_SECONDS = 3600;

export function initialFunnelState(
  checkout: CheckoutCapability = NO_CHECKOUT_CAPABILITY,
): FunnelState {
  return {
    step: "preview",
    session: { kind: "unknown" },
    dialog: { kind: "closed" },
    notice: null,
    checkout,
    payment: { kind: "pre_checkout" },
  };
}

/**
 * The payment phase as one value, including the state the funnel's own step owns. A component that
 * renders the pre-checkout branches on this and nothing else: there is no second flag to keep in
 * step with it, and `unlocked` cannot be true here while the report is still missing.
 */
export function checkoutPhase(state: FunnelState): CheckoutPhase {
  return state.step === "unlocked" ? { kind: "unlocked" } : state.payment;
}

/** Whether a payment is currently running, or has just run and is being waited on. */
function paymentInFlight(phase: PaymentPhase): boolean {
  return (
    phase.kind === "creating_transaction" ||
    phase.kind === "loading_checkout" ||
    phase.kind === "checkout_open" ||
    phase.kind === "waiting_for_entitlement" ||
    phase.kind === "unlock_delayed"
  );
}

function clampCooldown(seconds: number): number {
  if (!Number.isFinite(seconds)) return RESEND_COOLDOWN_FALLBACK_SECONDS;
  return Math.min(RESEND_COOLDOWN_CEILING_SECONDS, Math.max(0, Math.trunc(seconds)));
}

/** The address step, reused by every entry into it. */
function emailStep(error: FunnelNotice | null = null): AuthDialogState {
  return { kind: "email", status: "idle", error };
}

/** The code step. `resendSeconds` is the remaining part of the server's cooldown. */
function codeStep(
  options: {
    error?: FunnelNotice | null;
    resendSeconds?: number;
    status?: "idle" | "verifying";
  } = {},
): AuthDialogState {
  return {
    kind: "code",
    status: options.status ?? "idle",
    error: options.error ?? null,
    resendSeconds: clampCooldown(options.resendSeconds ?? 0),
  };
}

/**
 * The transitions. Every case is total, every guarded case is a no-op when it is repeated, and no
 * case can move the machine to a state this file does not name.
 */
export function funnelReducer(state: FunnelState, event: FunnelEvent): FunnelState {
  switch (event.type) {
    case "session": {
      if (state.session.kind === event.session.kind && event.session.kind !== "authenticated")
        return state;
      // An authenticated answer is the automatic claim: it is reached both by the read on load
      // and by the read that follows a verification, so the two paths cannot diverge.
      if (event.session.kind === "authenticated")
        return {
          ...state,
          session: event.session,
          step: state.step === "unlocked" || state.step === "checkout" ? state.step : "claim",
          dialog: state.step === "auth" ? { kind: "closed" } : state.dialog,
          notice: null,
        };
      // A later read that no longer finds a session is not allowed to lower an already claimed
      // step: the ownership is a server-side fact and this browser's cookie does not change it.
      return { ...state, session: event.session };
    }

    case "retry_session":
      // Only a service that could not answer is worth asking again: a deployment without
      // authentication stays without it, and an authenticated or anonymous answer is a fact.
      if (state.session.kind !== "unavailable") return state;
      return { ...state, session: { kind: "unknown" }, notice: null };

    case "open": {
      if (state.step === "claim" || state.step === "checkout" || state.step === "unlocked")
        return state;
      // Nothing to open when the deployment does not offer authentication at all.
      if (state.session.kind === "disabled") return { ...state, notice: "auth_unavailable" };
      if (state.session.kind === "authenticated")
        return { ...state, step: "claim", dialog: { kind: "closed" }, notice: null };
      // Always the address step. A dialog closed and reopened starts a new attempt; carrying the
      // half-finished one across the close would leave a state nobody designed — a code step
      // waiting for an address the interface no longer holds. The code that was sent stays valid
      // for its configured lifetime, but this machine does not pretend to still be holding it.
      return { ...state, step: "auth", dialog: emailStep(), notice: null };
    }

    case "close": {
      if (state.step === "unlocked") return { ...state, dialog: { kind: "closed" } };
      return { ...state, step: "preview", dialog: { kind: "closed" }, notice: null };
    }

    case "submit_email": {
      // A stuck second submission cannot start a second request: only the idle address step sends.
      if (state.dialog.kind !== "email" || state.dialog.status !== "idle") return state;
      return { ...state, dialog: { kind: "email", status: "sending", error: null } };
    }

    case "email_sent": {
      // Reached from the address step and from a resend alike: both end on the code step with a
      // fresh cooldown, so the two paths cannot leave the dialog in different states.
      if (state.dialog.kind === "closed") return state;
      return {
        ...state,
        dialog: codeStep({ resendSeconds: clampCooldown(event.resendSeconds) }),
        notice: null,
      };
    }

    case "email_failed": {
      if (state.dialog.kind === "closed") return state;
      if (state.dialog.kind === "code")
        return { ...state, dialog: { ...state.dialog, status: "idle", error: event.notice } };
      return { ...state, dialog: emailStep(event.notice) };
    }

    case "edit_email":
      if (state.dialog.kind !== "code") return state;
      return { ...state, dialog: emailStep() };

    case "submit_code": {
      if (state.dialog.kind !== "code" || state.dialog.status !== "idle") return state;
      return { ...state, dialog: { ...state.dialog, status: "verifying", error: null } };
    }

    case "code_failed": {
      if (state.dialog.kind !== "code") return state;
      // The cooldown keeps running: a refused code does not buy another send.
      return { ...state, dialog: { ...state.dialog, status: "idle", error: event.notice } };
    }

    case "resend": {
      // The cooldown is the server's, so a resend before it elapsed is refused here as well as
      // there; the status keeps a second press from starting a second request.
      if (state.dialog.kind !== "code" || state.dialog.status !== "idle") return state;
      if (state.dialog.resendSeconds > 0) return state;
      return { ...state, dialog: { ...state.dialog, status: "resending", error: null } };
    }

    case "tick": {
      if (state.dialog.kind !== "code" || state.dialog.resendSeconds === 0) return state;
      return {
        ...state,
        dialog: { ...state.dialog, resendSeconds: state.dialog.resendSeconds - 1 },
      };
    }

    case "claim_settled": {
      if (state.step === "unlocked") return state;
      return {
        ...state,
        step: event.access,
        session: { kind: "authenticated" },
        dialog: { kind: "closed" },
        // The claim settles the ownership, and with it the whole payment: whatever the checkout was
        // doing, the report is now either loaded or known to be locked, and no phase from before
        // the claim may be resumed on top of that answer.
        payment: { kind: "pre_checkout" },
        notice: null,
      };
    }

    case "session_expired":
      // The scan is not touched: only the verification is thrown away, and the visitor is put
      // back on the step that can restore it. The address step is the one step that is always
      // correct here — a code step needs an address, and this machine does not hold one (it never
      // sees the address at all); the dialog keeps whatever the visitor typed in its own field.
      return {
        ...state,
        step: "auth",
        session: { kind: "anonymous" },
        dialog: emailStep("session_expired"),
        notice: null,
      };

    case "claim_failed":
      // A refusal that arrives after the report is already loaded cannot put the paywall back in
      // front of it: the step was reached with content in hand, and a stale answer never removes it.
      if (state.step === "unlocked") return state;
      return {
        ...state,
        step: "preview",
        dialog: { kind: "closed" },
        notice: event.notice,
      };

    /* ------------------------------------------------------------------ The payment */

    case "checkout_started": {
      // The one entry into a purchase, and it is accepted from exactly two phases: the ready
      // control and the one an error left behind. Every later event of the flow is accepted from
      // exactly one phase as well, so a repeated press, a re-render or a stale callback cannot
      // start a second request — and the deployment's own capability is checked here too, because
      // nothing in this machine may create a transaction a page could not open.
      if (state.step !== "checkout") return state;
      if (state.payment.kind !== "pre_checkout" && state.payment.kind !== "checkout_error")
        return state;
      if (!isCheckoutAvailable(state.checkout)) return state;
      return { ...state, payment: { kind: "creating_transaction" }, notice: null };
    }

    case "transaction_ready":
      if (state.payment.kind !== "creating_transaction") return state;
      return { ...state, payment: { kind: "loading_checkout" } };

    case "checkout_opened":
      if (state.payment.kind !== "loading_checkout") return state;
      return { ...state, payment: { kind: "checkout_open" } };

    case "checkout_already_unlocked":
      // The server found an active entitlement that was granted between the page load and this
      // press — the late notification of an earlier payment, most likely. Nothing was created and
      // nothing is owed: the report is read again, which is what the wait below does on its first
      // attempt. The phase it enters is deliberately the same one, so there is one read path.
      if (state.payment.kind !== "creating_transaction") return state;
      return { ...state, payment: { kind: "waiting_for_entitlement" } };

    case "checkout_refused": {
      // A refusal can only land on a payment that is running. A late answer that arrives after the
      // entitlement did — a webhook that beat the provider's own callback to this page — must not
      // put an error in front of a report the visitor can already read.
      if (!paymentInFlight(state.payment)) return state;
      return { ...state, payment: { kind: "checkout_error", notice: event.notice } };
    }

    case "checkout_closed": {
      // Closing the window is not a failure and not a purchase: the control comes back, and the
      // attempt the server stored is reused when it is pressed again. A close that arrives while
      // the entitlement is being awaited is the provider's own closing after a completed payment,
      // and it must not walk the machine back to the paywall.
      if (state.payment.kind !== "checkout_open" && state.payment.kind !== "loading_checkout")
        return state;
      return { ...state, payment: { kind: "pre_checkout" }, notice: null };
    }

    case "payment_received":
      // A client event, and the only thing it is allowed to do here: start the wait. It grants
      // nothing, changes no report and writes nothing — the entitlement exists only after the
      // server has verified the signed notification, and this machine cannot see one.
      if (state.payment.kind !== "checkout_open") return state;
      return { ...state, payment: { kind: "waiting_for_entitlement" } };

    case "entitlement_pending":
      if (state.payment.kind !== "waiting_for_entitlement") return state;
      return { ...state, payment: { kind: "unlock_delayed" } };

    case "checkout_refresh":
      // The delayed state's own control, and the only event that leaves it: one more wait, never a
      // second payment.
      if (state.payment.kind !== "unlock_delayed") return state;
      return { ...state, payment: { kind: "waiting_for_entitlement" } };

    case "entitlement_active": {
      if (state.step === "unlocked") return state;
      if (
        state.payment.kind !== "waiting_for_entitlement" &&
        state.payment.kind !== "unlock_delayed"
      )
        return state;
      return {
        ...state,
        step: "unlocked",
        session: { kind: "authenticated" },
        dialog: { kind: "closed" },
        payment: { kind: "pre_checkout" },
        notice: null,
      };
    }

    case "notice":
      return { ...state, notice: event.notice };

    case "dismiss_notice":
      return state.notice === null ? state : { ...state, notice: null };
  }
}

/* --------------------------------------------------------------------- Views */

/** How the unlock call to action behaves, derived once so the component cannot decide it twice. */
export type UnlockAction =
  /** Open the dialog (or go straight to the claim when a session already exists). */
  | { readonly kind: "open" }
  /** The deployment offers no authentication: the control is inert and explains why. */
  | { readonly kind: "blocked"; readonly notice: FunnelNotice }
  /** The session could not be read: the control asks the server again. */
  | { readonly kind: "retry"; readonly notice: FunnelNotice }
  /** A claim or a report load is already running: the control waits. */
  | { readonly kind: "busy" };

export function unlockAction(state: FunnelState): UnlockAction {
  if (state.step === "claim") return { kind: "busy" };
  if (state.session.kind === "disabled") return { kind: "blocked", notice: "auth_unavailable" };
  if (state.session.kind === "unavailable") return { kind: "retry", notice: "auth_unavailable" };
  return { kind: "open" };
}

/**
 * Whether this deployment can take a payment at all. It is the capability and nothing else — the
 * screen uses it for the wording of the control ("continue" versus "not available yet"), which must
 * not flicker while a payment is running — and the phase decides separately whether the control is
 * live. Keeping the two apart is what lets the label stay the one that was pressed.
 */
export function checkoutAvailable(state: FunnelState): boolean {
  return isCheckoutAvailable(state.checkout);
}

/**
 * Whether the payment control may be pressed at all. Two conditions, and neither is a component's
 * to invent: the server said this deployment can take a payment (`available`, both halves), and the
 * machine is in one of the two phases in which pressing means something — ready, or last refused.
 * While a payment is running the control is inert by phase, so a double click cannot reach the
 * server twice; after a refusal it is live again, because retrying is the visitor's decision.
 */
export function checkoutEnabled(state: FunnelState): boolean {
  return (
    state.step === "checkout" &&
    isCheckoutAvailable(state.checkout) &&
    (state.payment.kind === "pre_checkout" || state.payment.kind === "checkout_error")
  );
}

/** The remaining seconds of the resend cooldown, or zero when the code step is not open. */
export function resendSecondsRemaining(state: FunnelState): number {
  return state.dialog.kind === "code" ? state.dialog.resendSeconds : 0;
}
