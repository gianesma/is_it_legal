import { NO_CHECKOUT_CAPABILITY } from "@site-compliance/shared";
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
  temporary_error: "Si è verificato un errore temporaneo. Riprova fra qualche minuto.",
  invalid_code: "Il codice non è valido o è scaduto. Controlla le cifre e riprova.",
} as const);

export type FunnelNotice = keyof typeof FUNNEL_NOTICES;

export interface FunnelState {
  readonly step: FunnelStep;
  readonly session: SessionState;
  readonly dialog: AuthDialogState;
  /** The last refusal worth showing next to the call to action, cleared on the next attempt. */
  readonly notice: FunnelNotice | null;
  /** Resolved by the server and passed in; this module never decides whether a payment is possible. */
  readonly checkout: CheckoutCapability;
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
  | { readonly type: "dismiss_notice" };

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
  };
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

/** Whether the payment control may be pressed at all, and this is the server's answer alone. */
export function checkoutEnabled(state: FunnelState): boolean {
  return state.step === "checkout" && state.checkout.status === "available";
}

/** The remaining seconds of the resend cooldown, or zero when the code step is not open. */
export function resendSecondsRemaining(state: FunnelState): number {
  return state.dialog.kind === "code" ? state.dialog.resendSeconds : 0;
}
