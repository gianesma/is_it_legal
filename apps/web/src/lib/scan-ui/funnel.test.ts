import { describe, expect, it } from "vitest";
import { NO_CHECKOUT_CAPABILITY, resolveCheckoutCapability } from "@site-compliance/shared";
import {
  FUNNEL_NOTICES,
  RESEND_COOLDOWN_FALLBACK_SECONDS,
  checkoutEnabled,
  funnelReducer,
  initialFunnelState,
  resendSecondsRemaining,
  unlockAction,
} from "./funnel";
import type { FunnelEvent, FunnelState } from "./funnel";

/** Apply a sequence of events to the initial state, so each test reads as the flow it describes. */
function run(...events: readonly FunnelEvent[]): FunnelState {
  return events.reduce(funnelReducer, initialFunnelState());
}

const anonymous: FunnelEvent = { type: "session", session: { kind: "anonymous" } };

describe("the unlock funnel is one explicit machine", () => {
  it("starts on the free preview, knowing nothing about the session", () => {
    const state = initialFunnelState();
    expect(state).toEqual({
      step: "preview",
      session: { kind: "unknown" },
      dialog: { kind: "closed" },
      notice: null,
      checkout: NO_CHECKOUT_CAPABILITY,
      // The payment starts where everything else does: nothing asked for, nothing created.
      payment: { kind: "pre_checkout" },
    });
  });

  it("asks for an address only when nobody is signed in", () => {
    const opened = run(anonymous, { type: "open" });
    expect(opened.step).toBe("auth");
    expect(opened.dialog).toEqual({ kind: "email", status: "idle", error: null });
    // A session that already exists is never asked for an address again: the flow goes straight
    // to linking the scan to the account it belongs to.
    const signedIn = run(
      { type: "session", session: { kind: "authenticated" } },
      { type: "close" },
      { type: "open" },
    );
    expect(signedIn.step).toBe("claim");
    expect(signedIn.dialog).toEqual({ kind: "closed" });
  });

  it("claims by itself the moment the session read says the visitor is signed in", () => {
    expect(run({ type: "session", session: { kind: "authenticated" } }).step).toBe("claim");
  });

  it("never opens a dialog on a deployment without authentication", () => {
    const state = run({ type: "session", session: { kind: "disabled" } }, { type: "open" });
    expect(state.step).toBe("preview");
    expect(state.dialog).toEqual({ kind: "closed" });
    expect(state.notice).toBe("auth_unavailable");
    expect(unlockAction(state)).toEqual({ kind: "blocked", notice: "auth_unavailable" });
  });

  it("offers a retry only when the service could not answer, and asks once per press", () => {
    const failed = run({ type: "session", session: { kind: "unavailable" } });
    expect(unlockAction(failed)).toEqual({ kind: "retry", notice: "auth_unavailable" });
    const retried = funnelReducer(failed, { type: "retry_session" });
    expect(retried.session).toEqual({ kind: "unknown" });
    // A second press before the answer arrives is a no-op: the state is no longer "unavailable".
    expect(funnelReducer(retried, { type: "retry_session" })).toBe(retried);
    // A deployment without authentication is not a failed read and is not retried.
    const disabled = run({ type: "session", session: { kind: "disabled" } });
    expect(funnelReducer(disabled, { type: "retry_session" })).toBe(disabled);
  });

  it("sends one request per press, whatever a stuck control does", () => {
    const sending = run(anonymous, { type: "open" }, { type: "submit_email" });
    expect(sending.dialog).toEqual({ kind: "email", status: "sending", error: null });
    expect(funnelReducer(sending, { type: "submit_email" })).toBe(sending);
    const verifying = run(
      anonymous,
      { type: "open" },
      { type: "email_sent", resendSeconds: 60 },
      { type: "submit_code" },
    );
    expect(verifying.dialog).toMatchObject({ kind: "code", status: "verifying" });
    expect(funnelReducer(verifying, { type: "submit_code" })).toBe(verifying);
  });

  it("holds the resend control for the cooldown the server stated, second by second", () => {
    const sent = run(anonymous, { type: "open" }, { type: "email_sent", resendSeconds: 3 });
    expect(resendSecondsRemaining(sent)).toBe(3);
    const early = funnelReducer(sent, { type: "resend" });
    expect(early).toBe(sent);
    let ticking = sent;
    for (let second = 0; second < 3; second += 1)
      ticking = funnelReducer(ticking, { type: "tick" });
    expect(resendSecondsRemaining(ticking)).toBe(0);
    const late = funnelReducer(ticking, { type: "resend" });
    expect(late.dialog).toMatchObject({ kind: "code", status: "resending" });
    // Ticking past zero changes nothing and never runs backwards.
    expect(funnelReducer(ticking, { type: "tick" })).toBe(ticking);
    // A resend whose request fails comes back to the code step with the cooldown it had.
    const failed = funnelReducer(late, { type: "email_failed", notice: "email_unavailable" });
    expect(failed.dialog).toEqual({
      kind: "code",
      status: "idle",
      error: "email_unavailable",
      resendSeconds: 0,
    });
    expect(failed.step).toBe("auth");
  });

  it("keeps the cooldown across a refused code and returns to the address step on request", () => {
    const refused = run(
      anonymous,
      { type: "open" },
      { type: "email_sent", resendSeconds: 45 },
      { type: "submit_code" },
      { type: "code_failed", notice: "invalid_code" },
    );
    expect(refused.dialog).toEqual({
      kind: "code",
      status: "idle",
      error: "invalid_code",
      resendSeconds: 45,
    });
    // One message for a wrong, an expired and an already used code: the contract answers those
    // three with a single value, so the interface must not invent a distinction the server
    // deliberately refuses to make. There is exactly one code-refusal notice, and its wording
    // names the possibilities without choosing one.
    expect(Object.keys(FUNNEL_NOTICES).filter((key) => key.includes("code"))).toEqual([
      "invalid_code",
    ]);
    expect(FUNNEL_NOTICES.invalid_code).toMatch(/non è valido o è scaduto/i);
    const corrected = funnelReducer(refused, { type: "edit_email" });
    expect(corrected.dialog).toEqual({ kind: "email", status: "idle", error: null });
  });

  it("returns to the address step when the session is gone, keeping the scan", () => {
    const expired = run(
      { type: "session", session: { kind: "authenticated" } },
      { type: "session_expired" },
    );
    expect(expired.step).toBe("auth");
    expect(expired.session).toEqual({ kind: "anonymous" });
    expect(expired.dialog).toEqual({
      kind: "email",
      status: "idle",
      error: "session_expired",
    });
    // Nothing here touched the scan, its identifier or its ownership: only the verification.
    expect(expired.notice).toBeNull();
  });

  it("settles a claim on the pre-checkout or on the complete report, and never on both", () => {
    const owned = run(
      { type: "session", session: { kind: "authenticated" } },
      { type: "claim_settled", access: "checkout" },
    );
    expect(owned.step).toBe("checkout");
    expect(owned.dialog).toEqual({ kind: "closed" });
    expect(checkoutEnabled(owned)).toBe(false);
    expect(
      checkoutEnabled({
        ...owned,
        checkout: resolveCheckoutCapability("none", { server: true, browser: true }),
      }),
    ).toBe(false);

    const unlocked = funnelReducer(owned, { type: "claim_settled", access: "unlocked" });
    expect(unlocked.step).toBe("unlocked");
    expect(checkoutEnabled(unlocked)).toBe(false);
    // Once unlocked, a late refusal or a repeated open cannot walk the state back: the report is
    // already in hand, and no answer that arrives afterwards removes it.
    expect(funnelReducer(unlocked, { type: "open" })).toBe(unlocked);
    expect(funnelReducer(unlocked, { type: "claim_failed", notice: "temporary_error" })).toBe(
      unlocked,
    );
  });

  it("falls back to the free preview, with a generic notice, when the claim is refused", () => {
    const refused = run(
      { type: "session", session: { kind: "authenticated" } },
      { type: "claim_failed", notice: "scan_not_found" },
    );
    expect(refused.step).toBe("preview");
    expect(refused.dialog).toEqual({ kind: "closed" });
    expect(refused.notice).toBe("scan_not_found");
    // The scan is still on screen and the visitor can try again, or close and keep reading.
    expect(funnelReducer(refused, { type: "dismiss_notice" }).notice).toBeNull();
  });

  it("closes back to the free preview from every step it can be closed from", () => {
    for (const events of [
      [anonymous, { type: "open" }],
      [anonymous, { type: "open" }, { type: "email_sent", resendSeconds: 30 }],
      [{ type: "session", session: { kind: "authenticated" } }],
      [
        { type: "session", session: { kind: "authenticated" } },
        { type: "claim_settled", access: "checkout" },
      ],
    ] satisfies readonly (readonly FunnelEvent[])[]) {
      const closed = funnelReducer(run(...events), { type: "close" });
      expect(closed.dialog).toEqual({ kind: "closed" });
      expect(closed.notice).toBeNull();
      expect(["preview", "checkout"]).toContain(closed.step);
    }
  });

  it("reopens on a clean address step instead of a half-finished attempt", () => {
    const reopened = run(
      anonymous,
      { type: "open" },
      { type: "email_sent", resendSeconds: 42 },
      { type: "close" },
      { type: "open" },
    );
    expect(reopened.step).toBe("auth");
    // Closing abandons the attempt rather than leaving a code step waiting for an address this
    // machine no longer holds; the dialog's own field is the only place an address ever exists.
    expect(reopened.dialog).toEqual({ kind: "email", status: "idle", error: null });
  });

  it("derives the control's behaviour from the state instead of from the component", () => {
    expect(unlockAction(initialFunnelState())).toEqual({ kind: "open" });
    expect(unlockAction(run(anonymous, { type: "open" }))).toEqual({ kind: "open" });
    expect(unlockAction(run({ type: "session", session: { kind: "authenticated" } }))).toEqual({
      kind: "busy",
    });
    expect(
      unlockAction(
        run(
          { type: "session", session: { kind: "authenticated" } },
          { type: "claim_settled", access: "checkout" },
        ),
      ),
    ).toEqual({ kind: "open" });
  });

  it("carries the server's capability untouched and never decides it", () => {
    const available = initialFunnelState({
      schemaVersion: "1.0.0",
      provider: "none",
      status: "available",
    });
    expect(
      checkoutEnabled(funnelReducer(available, { type: "claim_settled", access: "checkout" })),
    ).toBe(true);
    // The same state with the shipped capability: the control stays inert.
    expect(
      checkoutEnabled(
        funnelReducer(initialFunnelState(), { type: "claim_settled", access: "checkout" }),
      ),
    ).toBe(false);
  });

  it("shows a notice without touching the step it was dispatched from", () => {
    const state = run(
      { type: "session", session: { kind: "authenticated" } },
      { type: "claim_settled", access: "checkout" },
      { type: "notice", notice: "checkout_unavailable" },
    );
    expect(state.step).toBe("checkout");
    expect(state.notice).toBe("checkout_unavailable");
  });

  it("states every message in Italian, with no infrastructure detail in any of them", () => {
    for (const message of Object.values(FUNNEL_NOTICES)) {
      expect(message.length).toBeGreaterThan(10);
      expect(message).not.toMatch(
        /paddle|stripe|postgres|sql|http|localhost|127\.0\.0\.1|stack|env|provider|token|cookie|api/i,
      );
    }
  });

  it("keeps the fallback cooldown aligned with the shipped server default", () => {
    expect(RESEND_COOLDOWN_FALLBACK_SECONDS).toBe(60);
  });
});
