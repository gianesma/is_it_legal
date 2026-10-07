"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Field, TextInput } from "@site-compliance/ui";
import { FUNNEL_NOTICES } from "./funnel";
import type { AuthDialogState } from "./funnel";

/**
 * The sign-in dialog, opened inside the scan page and never as a separate page.
 *
 * Two steps, one control each: an address and a single six-digit field. The address and the code
 * live in the form fields and in this component's own state — they are never written to
 * `localStorage`, to `sessionStorage`, to the URL, to a log or to the funnel state, and they are
 * dropped with the document. The dialog is a real modal: `aria-modal`, a labelled heading, Escape to close, a focus
 * trap that cycles inside the panel, and the focus returned to the call to action by the page when
 * it closes.
 *
 * Every refusal shown here is one of the closed set of Italian messages: a wrong, an expired and
 * an already used code produce the same sentence, exactly as the server produces the same answer,
 * so the form can never be used to learn whether an address is known or a code existed. The step
 * is never guessed either — it is the state the reducer is in.
 */

export interface AuthDialogProps {
  /** `closed` renders nothing: the dialog is a step of the flow, not a flag on top of it. */
  dialog: AuthDialogState;
  onClose(): void;
  onRequestCode(email: string): void;
  onVerifyCode(email: string, code: string): void;
  onResend(email: string): void;
  onEditEmail(): void;
  /** One second of the resend cooldown elapsed. */
  onTick(): void;
}

const FOCUSABLE = "button:not([disabled]), input:not([disabled]), a[href]";

export function AuthDialog({
  dialog,
  onClose,
  onRequestCode,
  onVerifyCode,
  onResend,
  onEditEmail,
  onTick,
}: AuthDialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  /**
   * The address the code was requested for. It exists only for as long as this dialog is mounted,
   * and only so the code step can name it, submit it again and offer to correct it. It is render
   * state, never a ref read during render — and no storage is involved.
   */
  const [address, setAddress] = useState("");
  const busy = dialog.kind !== "closed" && dialog.status !== "idle";
  const remaining = dialog.kind === "code" ? dialog.resendSeconds : 0;

  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setTimeout(onTick, 1000);
    return () => clearTimeout(timer);
  }, [remaining, onTick]);

  useEffect(() => {
    if (dialog.kind === "closed") return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || panelRef.current === null) return;
      const panel = panelRef.current;
      const focusable = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = focusable[0];
      const last = focusable.at(-1);
      if (first === undefined || last === undefined) return;
      const active = document.activeElement;
      // A trap, not a wall: the cycle closes on itself in both directions, and a focus that
      // escaped the panel is brought back to its first control.
      if (event.shiftKey && (active === first || !panel.contains(active))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [dialog.kind, onClose]);

  if (dialog.kind === "closed") return null;
  const error = dialog.error;
  return (
    <div className="nb-dialog-backdrop">
      <div
        className="nb-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nb-auth-title"
        ref={panelRef}
      >
        <Button
          variant="quiet"
          className="nb-dialog-close"
          onClick={onClose}
          aria-label="Chiudi la finestra di accesso"
        >
          ✕
        </Button>

        {dialog.kind === "email" ? (
          <>
            <h2 id="nb-auth-title">Accedi per sbloccare il report</h2>
            <p>
              Inserisci il tuo indirizzo email: ti invieremo un codice monouso. Non serve una
              password e non devi creare nulla.
            </p>
            {/* Keyed, so the address step's field is a different element from the code step's: an
                uncontrolled input that React merely patched would keep the address typed in it and
                hand it to the code step as if it were a code. */}
            <form
              key="email"
              onSubmit={(event) => {
                event.preventDefault();
                if (busy) return;
                const data = new FormData(event.currentTarget);
                const email = String(data.get("email") ?? "").trim();
                setAddress(email);
                onRequestCode(email);
              }}
            >
              <Field
                id="nb-auth-email"
                label="Indirizzo email"
                hint="Usiamo l'indirizzo solo per inviarti il codice di accesso e per collegare questa scansione al tuo account. Non lo usiamo per altro."
              >
                <TextInput
                  id="nb-auth-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  aria-describedby="nb-auth-email-hint"
                  defaultValue={address}
                  disabled={busy}
                  required
                  autoFocus
                />
              </Field>
              {error !== null && (
                <Alert variant="danger">
                  <p>{FUNNEL_NOTICES[error]}</p>
                </Alert>
              )}
              <div className="nb-dialog-actions">
                <Button type="submit" size="lg" loading={dialog.status === "sending"}>
                  Invia codice
                </Button>
                <Button variant="quiet" onClick={onClose}>
                  Annulla
                </Button>
              </div>
            </form>
          </>
        ) : (
          <>
            <h2 id="nb-auth-title">Inserisci il codice</h2>
            <p>
              Abbiamo inviato un codice monouso a <strong>{address}</strong>. Il codice scade dopo
              pochi minuti e può essere usato una sola volta.
            </p>
            <form
              key="code"
              onSubmit={(event) => {
                event.preventDefault();
                if (busy) return;
                const data = new FormData(event.currentTarget);
                onVerifyCode(address, String(data.get("code") ?? "").trim());
              }}
            >
              <Field
                id="nb-auth-code"
                label="Codice a 6 cifre"
                hint="Trovi il codice nel messaggio che ti abbiamo inviato. Le cifre sono sei."
              >
                <TextInput
                  id="nb-auth-code"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  aria-describedby="nb-auth-code-hint"
                  disabled={busy}
                  required
                  autoFocus
                />
              </Field>
              {error !== null && (
                <Alert variant="danger">
                  <p>{FUNNEL_NOTICES[error]}</p>
                </Alert>
              )}
              <div className="nb-dialog-actions">
                <Button type="submit" size="lg" loading={dialog.status === "verifying"}>
                  Verifica codice
                </Button>
                <Button
                  variant="quiet"
                  disabled={remaining > 0 || busy}
                  loading={dialog.status === "resending"}
                  onClick={() => onResend(address)}
                >
                  {remaining > 0 ? `Nuovo codice fra ${remaining}s` : "Invia un nuovo codice"}
                </Button>
                <Button variant="quiet" onClick={onEditEmail}>
                  Correggi l&apos;indirizzo
                </Button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
