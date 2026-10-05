"use client";

import { useMemo, useState } from "react";
import { Button } from "@site-compliance/ui";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { buildCorrectionPrompt } from "./report-export";

/**
 * Correction prompt, kept collapsed so it never becomes a wall of text between the full report
 * and the limitations. The content is the same deterministic text as before (built from the
 * public report document, escaping the JSON delimiters); only the presentation changed: one
 * primary "Copia prompt" action, a secondary toggle for the readable monospace panel, and the
 * outcome announced politely. Nothing is ever sent to an AI service from here.
 */
export function CorrectionPrompt({ resource }: { resource: ScanResourceV1 }) {
  const prompt = useMemo(() => buildCorrectionPrompt(resource), [resource]);
  const [feedback, setFeedback] = useState("");
  const [open, setOpen] = useState(false);
  if (!prompt) return null;
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setFeedback("Prompt copiato.");
    } catch {
      // The fallback is a manual selection, so the panel must be visible when it happens.
      setOpen(true);
      setFeedback("Copia non disponibile. Seleziona e copia il testo del prompt qui sotto.");
    }
  }
  return (
    <section id="prompt" className="nb-report-prompt" aria-labelledby="prompt-title">
      <h2 id="prompt-title">Prompt per correggere i problemi</h2>
      <p>
        Un testo pronto da incollare in un assistente AI, costruito dalle osservazioni di questo
        report. Resta un’ipotesi di lavoro: le correzioni vanno verificate da una persona.
      </p>
      <p className="nb-report-prompt-warning">
        <strong>Non incollare credenziali, codice riservato o dati personali.</strong> Controlla il
        contenuto prima di condividerlo con un servizio esterno.
      </p>
      <div className="nb-button-row">
        <Button type="button" onClick={() => void copy()}>
          Copia prompt
        </Button>
        <Button
          type="button"
          variant="secondary"
          aria-expanded={open}
          aria-controls="correction-prompt"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Nascondi prompt" : "Mostra prompt"}
        </Button>
      </div>
      <p className="nb-report-prompt-feedback" role="status" aria-live="polite">
        {feedback}
      </p>
      <p className="nb-fine">
        Nessun dato viene inviato automaticamente a servizi AI: la copia resta un’azione manuale.
      </p>
      {open && (
        <pre
          id="correction-prompt"
          className="nb-prompt"
          role="group"
          aria-label="Testo del prompt"
          tabIndex={0}
        >
          {prompt}
        </pre>
      )}
    </section>
  );
}
