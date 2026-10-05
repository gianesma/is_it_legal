"use client";

import { useMemo, useState } from "react";
import { Button } from "@site-compliance/ui";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { buildCorrectionPrompt } from "./report-export";

export function CorrectionPrompt({ resource }: { resource: ScanResourceV1 }) {
  const prompt = useMemo(() => buildCorrectionPrompt(resource), [resource]);
  const [feedback, setFeedback] = useState("");
  if (!prompt) return null;
  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setFeedback("Prompt copiato.");
    } catch {
      setFeedback("Copia non disponibile. Seleziona e copia il testo nell’area del prompt.");
    }
  }
  return (
    <section className="nb-wrap nb-section" aria-labelledby="prompt-title">
      <div className="nb-card nb-sage">
        <h2 id="prompt-title">Prompt per correggere i problemi</h2>
        <p>
          Puoi copiare questo prompt in qualsiasi assistente AI. Nessun dato viene inviato
          automaticamente a servizi AI.
        </p>
        <p>
          <strong>Non incollare credenziali, codice riservato o dati personali.</strong> Controlla
          il contenuto prima di condividerlo.
        </p>
        <label htmlFor="correction-prompt">Prompt completo</label>
        <textarea id="correction-prompt" className="nb-prompt" readOnly value={prompt} rows={14} />
        <Button type="button" onClick={() => void copy()}>
          Copia prompt
        </Button>
        <p role="status" aria-live="polite">
          {feedback}
        </p>
      </div>
    </section>
  );
}
