"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { notFound, useRouter } from "next/navigation";
import Link from "next/link";
import { PRODUCT_NAME } from "@site-compliance/shared";
import type { CheckoutCapability } from "@site-compliance/shared";
import type { ScanResourceV1, ScanStatusV1 } from "@site-compliance/shared/scan-api-v1";
import { Alert, BrandGlyph, Button, PillHeader, StatusPill } from "@site-compliance/ui";
import { readReport, readScanStatus } from "./client";
import type { ReadReportResult } from "./client";
import { claimScan, readAuthSession, requestAuthCode, verifyAuthCode } from "./auth-client";
import type { ClaimScanResult, RequestCodeResult, VerifyCodeResult } from "./auth-client";
import { watchScan } from "./polling";
import { isTerminalScan, SCAN_PHASE_LABELS, SCAN_STATUS_LABELS } from "./summary";
import { targetHostname } from "./report-view";
import { ReportView } from "./report-presenter";
import { ScanPreview } from "./scan-preview";
import { UnlockPanel } from "./unlock-panel";
import { AuthDialog } from "./auth-dialog";
import { PreCheckout } from "./pre-checkout";
import { checkoutEnabled, funnelReducer, initialFunnelState, unlockAction } from "./funnel";
import type { FunnelNotice, SessionState } from "./funnel";

/**
 * The scan page: one page for the whole funnel, from the anonymous job to the complete report.
 *
 * Polling, its abort, its retry and the identifier of the job it follows are untouched — no
 * request here creates a scan, and refreshing or reopening the page simply reads the same job
 * again. What this file adds is the flow around the terminal projection: one read of the session,
 * one automatic claim of the anonymous scan, one read of the complete report, and the pre-checkout
 * screen. Each of those runs at most once per step, because the step is the state machine's, not a
 * bundle of flags: `step === "claim"` is the only thing that starts a claim, so a re-render, a
 * double click or a return to the page cannot produce a second one, and the claim is idempotent
 * server-side anyway.
 *
 * No report content ever travels on a route the caller is not entitled to: while the projection is
 * locked, the complete resource is simply not fetched. And the commercial capability is a prop,
 * resolved on the server: nothing here can turn a payment on.
 */

const PHASES = [
  "waiting",
  "validating_target",
  "collecting_evidence",
  "evaluating",
  "finalizing",
] as const;
const EXPLANATIONS: Record<string, string> = {
  waiting: "La richiesta è in coda. Il worker la acquisirà quando sarà disponibile.",
  validating_target: "Verifichiamo la destinazione e i vincoli di sicurezza prima della raccolta.",
  collecting_evidence:
    "Raccogliamo osservazioni tecniche e contenuto statico entro i limiti previsti.",
  evaluating: "Valutiamo le osservazioni con i controlli deterministici del catalogo.",
  finalizing: "Prepariamo e salviamo il report. Sarà consultabile al termine di questo passaggio.",
};

/* ------------------------------------------------------------- Answer mapping */

/** One Italian sentence per refusal; the key is the whole contract, so no response text is shown. */
function requestCodeNotice(result: Exclude<RequestCodeResult, { kind: "accepted" }>): FunnelNotice {
  switch (result.kind) {
    case "rate_limited":
      return "too_many_attempts";
    case "invalid_email":
      return "invalid_email";
    case "disabled":
      return "auth_unavailable";
    case "problem":
    case "unavailable":
      return "email_unavailable";
  }
}

function verifyCodeNotice(
  result: Exclude<VerifyCodeResult, { kind: "authenticated" }>,
): FunnelNotice {
  switch (result.kind) {
    case "invalid_code":
      return "invalid_code";
    case "rate_limited":
      return "too_many_attempts";
    case "disabled":
      return "auth_unavailable";
    case "problem":
    case "unavailable":
      return "temporary_error";
  }
}

/**
 * `unauthenticated` is not here on purpose: a claim refused for a missing session is not a notice
 * next to the call to action, it is the session itself being gone, and the page answers it with
 * the machine's own `session_expired` event.
 */
function claimNotice(
  result: Exclude<ClaimScanResult, { kind: "claimed" | "unauthenticated" }>,
): FunnelNotice {
  switch (result.kind) {
    case "not_found":
      // A scan of another account, a scan that does not exist and a missing proof are one answer
      // by contract, and they are one sentence here: the caller learns nothing about someone else.
      return "scan_not_found";
    case "rate_limited":
      return "too_many_attempts";
    case "problem":
      return "claim_not_allowed";
    case "unavailable":
      return "temporary_error";
  }
}

/** What a read of the complete report settles: the report, the paywall, or one sentence. */
type ReportOutcome =
  | { readonly kind: "unlocked"; readonly resource: ScanResourceV1 }
  | { readonly kind: "checkout" }
  | { readonly kind: "refused"; readonly notice: FunnelNotice }
  | { readonly kind: "expired" };

/**
 * The complete report, once the caller owns the scan. 200 is the report, 402 is the pre-checkout,
 * 401 is a session that no longer exists, 404 is ownership that never matched — and none of them
 * says whether an entitlement is absent, expired or revoked: the route answers one locked state
 * for all three, and this page has no way to see a difference.
 */
function reportOutcome(outcome: ReadReportResult): ReportOutcome {
  switch (outcome.kind) {
    case "unlocked":
      return { kind: "unlocked", resource: outcome.resource };
    case "locked":
      return { kind: "checkout" };
    case "authentication_required":
      return { kind: "expired" };
    case "not_found":
      return { kind: "refused", notice: "scan_not_found" };
    case "unavailable":
      return {
        kind: "refused",
        notice: outcome.status === 409 ? "report_not_ready" : "temporary_error",
      };
  }
}

export function ScanPageClient({
  scanId,
  checkout,
}: {
  scanId: string;
  /** Resolved on the server; this component only carries it. */
  checkout: CheckoutCapability;
}) {
  const router = useRouter();
  const [resource, setResource] = useState<ScanStatusV1 | null>(null);
  const [report, setReport] = useState<ScanResourceV1 | null>(null);
  const [state, setState] = useState<"watching" | "terminal" | "not_found" | "timeout" | "error">(
    "watching",
  );
  const [attempt, setAttempt] = useState(0);
  const [funnel, dispatch] = useReducer(funnelReducer, checkout, initialFunnelState);
  const ctaRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    void watchScan<ScanStatusV1>((signal) => readScanStatus(scanId, { signal }), isTerminalScan, {
      signal: controller.signal,
      onUpdate: setResource,
    }).then((outcome) => {
      if (!controller.signal.aborted && outcome.kind !== "cancelled") setState(outcome.kind);
    });
    return () => controller.abort();
  }, [scanId, attempt]);

  const terminal =
    resource !== null && (resource.status === "completed" || resource.status === "partial")
      ? resource
      : null;
  // The projection is the only thing that tells this page whether the caller already holds the
  // complete report, and it is read from the live terminal resource — never from a fixture.
  const declaredUnlocked = terminal !== null && terminal.preview.commercial === "unlocked";
  const locked = terminal !== null && terminal.preview.commercial === "locked";

  // The complete report is a second, independent call, and it is made only when the free
  // projection already declared this caller unlocked. Until it arrives — and forever, when it is
  // refused — the page shows the projection: no report content is ever fetched speculatively.
  useEffect(() => {
    if (!declaredUnlocked || report !== null) return;
    const controller = new AbortController();
    void readReport(scanId, { signal: controller.signal })
      .then((outcome) => {
        if (controller.signal.aborted) return;
        if (outcome.kind === "unlocked") {
          setReport(outcome.resource);
          dispatch({ type: "claim_settled", access: "unlocked" });
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [scanId, declaredUnlocked, report]);

  // Exactly one session read, only once the scan is terminal and still locked. The answer decides
  // everything after it: an authenticated answer starts the claim by itself, a disabled deployment
  // explains itself on the call to action, and a failed read offers a retry.
  useEffect(() => {
    if (!locked || funnel.session.kind !== "unknown") return;
    const controller = new AbortController();
    void readAuthSession({ signal: controller.signal }).then((session) => {
      if (controller.signal.aborted) return;
      const answer: SessionState = { kind: session.kind };
      dispatch({ type: "session", session: answer });
    });
    return () => controller.abort();
  }, [locked, funnel.session.kind]);

  // The claim. It runs while — and only while — the machine is on the claim step, so a repeated
  // render, a double click or a return to the page cannot start a second one; and the route
  // answers the same way to a replay, so even a genuine repetition is not an error.
  useEffect(() => {
    if (funnel.step !== "claim") return;
    const controller = new AbortController();
    void (async () => {
      const claimed = await claimScan(scanId, { signal: controller.signal });
      if (controller.signal.aborted) return;
      // The session disappeared between the verification and the claim. The scan is untouched, and
      // the visitor is put back on the address step — the alternative is a control that would
      // retry the same refused claim for as long as the page is open.
      if (claimed.kind === "unauthenticated") {
        dispatch({ type: "session_expired" });
        return;
      }
      if (claimed.kind !== "claimed") {
        dispatch({ type: "claim_failed", notice: claimNotice(claimed) });
        return;
      }
      // Both reads are made together: the projection, whose commercial flag was computed for the
      // previous principal, and the complete report, which is the only thing that decides between
      // the pre-checkout and the report itself.
      const [complete, refreshed] = await Promise.all([
        readReport(scanId, { signal: controller.signal }).catch(() => null),
        readScanStatus(scanId, { signal: controller.signal }).catch(() => null),
      ]);
      if (controller.signal.aborted) return;
      if (refreshed !== null) setResource(refreshed);
      if (complete === null) {
        dispatch({ type: "claim_failed", notice: "temporary_error" });
        return;
      }
      const outcome = reportOutcome(complete);
      switch (outcome.kind) {
        case "unlocked":
          setReport(outcome.resource);
          dispatch({ type: "claim_settled", access: "unlocked" });
          break;
        case "checkout":
          dispatch({ type: "claim_settled", access: "checkout" });
          break;
        case "expired":
          dispatch({ type: "session_expired" });
          break;
        case "refused":
          dispatch({ type: "claim_failed", notice: outcome.notice });
          break;
      }
    })();
    return () => controller.abort();
  }, [scanId, funnel.step]);

  // Focus returns to the control that opened the dialog, and only after it has been open: a modal
  // that closes without giving the focus back leaves a keyboard user at the top of the document.
  const dialogOpen = funnel.dialog.kind !== "closed";
  useEffect(() => {
    if (dialogOpen) {
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    ctaRef.current?.focus();
  }, [dialogOpen]);

  const action = unlockAction(funnel);
  const onUnlock = useCallback(() => {
    if (action.kind === "retry") dispatch({ type: "retry_session" });
    else dispatch({ type: "open" });
  }, [action.kind]);
  const onClose = useCallback(() => dispatch({ type: "close" }), []);
  const onTick = useCallback(() => dispatch({ type: "tick" }), []);
  const onEditEmail = useCallback(() => dispatch({ type: "edit_email" }), []);
  const onDismissNotice = useCallback(() => dispatch({ type: "dismiss_notice" }), []);
  const onResend = useCallback(async (email: string) => {
    dispatch({ type: "resend" });
    const result = await requestAuthCode(email);
    if (result.kind === "accepted")
      dispatch({ type: "email_sent", resendSeconds: result.resendSeconds });
    else dispatch({ type: "email_failed", notice: requestCodeNotice(result) });
  }, []);
  const onRequestCode = useCallback(async (email: string) => {
    dispatch({ type: "submit_email" });
    const result = await requestAuthCode(email);
    if (result.kind === "accepted")
      dispatch({ type: "email_sent", resendSeconds: result.resendSeconds });
    else dispatch({ type: "email_failed", notice: requestCodeNotice(result) });
  }, []);
  const onVerifyCode = useCallback(async (email: string, code: string) => {
    dispatch({ type: "submit_code" });
    const result = await verifyAuthCode(email, code);
    if (result.kind === "authenticated") {
      // The session is read again from the server rather than assumed: the machine only moves to
      // the claim when the answer says so.
      dispatch({ type: "session", session: { kind: "authenticated" } });
      return;
    }
    dispatch({ type: "code_failed", notice: verifyCodeNotice(result) });
  }, []);

  if (state === "not_found") notFound();
  const phaseIndex = PHASES.findIndex((phase) => phase === resource?.phase);
  return (
    <div className="nb-root nb-offset nb-scan-page">
      <a className="nb-skip" href="#scan-content">
        Salta al contenuto
      </a>
      <PillHeader
        brand={
          <>
            <BrandGlyph />
            <span>{PRODUCT_NAME}</span>
          </>
        }
        action={
          <Link className="nb-button nb-button-black" href="/">
            Nuova scansione
          </Link>
        }
      />
      <main id="scan-content">
        <p className="sr-only" role="status" aria-live="polite">
          {terminal ? "Report disponibile. La scansione è terminata." : ""}
        </p>
        {terminal && report ? (
          <ReportView
            resource={report}
            onReset={() => {
              router.push("/");
            }}
          />
        ) : terminal && funnel.step === "checkout" ? (
          <PreCheckout enabled={checkoutEnabled(funnel)} />
        ) : terminal ? (
          <>
            <ScanPreview
              preview={terminal.preview}
              unlock={
                locked ? (
                  <UnlockPanel
                    state={funnel}
                    action={action}
                    onUnlock={onUnlock}
                    onDismissNotice={onDismissNotice}
                    ctaRef={ctaRef}
                  />
                ) : undefined
              }
            />
            <AuthDialog
              dialog={funnel.dialog}
              onClose={onClose}
              onRequestCode={onRequestCode}
              onVerifyCode={onVerifyCode}
              onResend={onResend}
              onEditEmail={onEditEmail}
              onTick={onTick}
            />
          </>
        ) : (
          <section className="nb-wrap nb-section">
            <span className="nb-eyebrow">LA TUA SCANSIONE</span>
            <h1>
              {resource
                ? (targetHostname(resource.url) ?? "Destinazione non disponibile")
                : "Recupero della scansione…"}
            </h1>
            <div role="status" aria-live="polite" aria-atomic="true">
              <StatusPill
                state={resource?.status === "failed" ? "error" : "running"}
                label={
                  resource
                    ? (SCAN_STATUS_LABELS[resource.status] ?? resource.status)
                    : "Caricamento"
                }
              />
              <h2>
                {resource
                  ? (SCAN_PHASE_LABELS[resource.phase] ?? resource.phase)
                  : "Richiesta dello stato al servizio"}
              </h2>
              <p>
                {resource?.status === "failed"
                  ? resource.error.message
                  : (EXPLANATIONS[resource?.phase ?? ""] ??
                    "Recuperiamo lo stesso job tramite la tua sessione anonima.")}
              </p>
            </div>
            {resource && resource.status !== "failed" && (
              <ol className="nb-scan-phases" aria-label="Passaggi della scansione">
                {PHASES.map((phase, index) => (
                  <li key={phase} aria-current={index === phaseIndex ? "step" : undefined}>
                    <strong>{SCAN_PHASE_LABELS[phase] ?? phase}</strong>
                    <span>
                      {index < phaseIndex
                        ? "Completato"
                        : index === phaseIndex
                          ? "Passaggio corrente"
                          : "In attesa"}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            {resource?.status !== "failed" && (
              <p>Il report comparirà qui al termine. Non sono disponibili risultati provvisori.</p>
            )}
            {(state === "timeout" || state === "error") && (
              <Alert variant={state === "error" ? "danger" : "info"}>
                <p>
                  {state === "timeout"
                    ? "La verifica richiede più tempo del previsto ed è stata interrotta qui. Lo stato della scansione non è andato perso."
                    : "Servizio temporaneamente non disponibile. Riprova più tardi."}
                </p>
                <Button
                  onClick={() => {
                    setState("watching");
                    setAttempt((value) => value + 1);
                  }}
                >
                  Aggiorna stato
                </Button>
              </Alert>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
