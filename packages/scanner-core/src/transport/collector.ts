import { randomUUID } from "node:crypto";
import { observedEvidenceSchema, scanJobSchema } from "@site-compliance/shared";
import type { EvidenceCollector } from "../index.js";
import { createTransport } from "./engine.js";
import { nativeIo } from "./native.js";
import { SecureHttpUrl, SecureTransportError } from "./contracts.js";
import type { SecureHttpProgress, SecureHttpResponse, SecureHttpTransport } from "./contracts.js";

const limitations = [
  "Raccolta limitata al trasporto di un singolo URL e ai suoi redirect; nessuna analisi HTML o di sottorisorse.",
  "HTTPS, HSTS e certificato sono osservazioni tecniche, non una valutazione di conformità.",
  "URL ridotti all'origine; corpo e valori integrali degli header non conservati.",
];

export function evidenceData(
  progress: SecureHttpProgress,
  response?: SecureHttpResponse,
  error?: SecureTransportError,
) {
  const last = progress.hops.at(-1);
  const data: Record<string, string | number | boolean | null> = {
    requestedUrl: progress.requestedUrl,
    finalUrl: response?.finalUrl ?? null,
    lastObservedUrl: last?.url ?? null,
    statusCode: last?.statusCode ?? null,
    hstsPresent: last?.headers.hstsPresent ?? null,
    tlsProtocol: last?.tls?.protocol ?? null,
    certificateValidFrom: last?.tls?.certificateValidFrom ?? null,
    certificateValidTo: last?.tls?.certificateValidTo ?? null,
    certificateValidAtObservation: last?.tls?.certificateValidAtObservation ?? null,
    bytesRead: progress.bytesRead,
    redirectCount: Math.max(0, progress.hops.length - 1),
    httpToHttpsObserved: progress.hops.some(
      (hop, i) => i > 0 && progress.hops[i - 1]?.protocol === "http:" && hop.protocol === "https:",
    ),
    partial: !response,
    errorCode: error?.code ?? null,
  };
  // Scalars preserve the existing evidence schema; bounded hop count, no raw Location values.
  progress.hops.forEach((hop, index) => {
    data[`hop.${index}.url`] = hop.url;
    data[`hop.${index}.statusCode`] = hop.statusCode;
    data[`hop.${index}.bytesRead`] = hop.bytesRead;
    data[`hop.${index}.complete`] = hop.complete;
    data[`hop.${index}.redirectTo`] = hop.redirectTo ?? null;
  });
  return data;
}

/** Internal dependency seam for tests; public collector always creates a native session per job. */
export function collectorWithTransport(
  makeTransport: () => SecureHttpTransport,
): EvidenceCollector {
  return {
    async collect(input, signal) {
      // Existing public job/evidence contracts are unchanged.
      let job;
      try {
        job = scanJobSchema.parse(input);
      } catch {
        throw new SecureTransportError("unsafe_url");
      }
      const transport = makeTransport();
      let response: SecureHttpResponse | undefined;
      let failure: SecureTransportError | undefined;
      try {
        response = await transport.request({
          url: SecureHttpUrl.parse(job.request.url),
          method: "GET",
          signal,
        });
      } catch (error) {
        failure =
          error instanceof SecureTransportError ? error : new SecureTransportError("network_error");
      }
      const progress = response ?? failure?.progress;
      if (!progress)
        return {
          evidence: [],
          coverage: "partial",
          limitations: [
            ...limitations,
            `Raccolta interrotta: ${failure?.code ?? "network_error"}.`,
          ],
        };
      const evidence = observedEvidenceSchema.parse({
        id: randomUUID(),
        scanJobId: job.id,
        kind: "transport",
        sourceUrl: progress.requestedUrl,
        observedAt: new Date().toISOString(),
        observation: response
          ? "Metadati della richiesta HTTP e dei redirect osservati."
          : "Raccolta di trasporto interrotta; metadati limitati alle operazioni osservate.",
        data: evidenceData(progress, response, failure),
        collectionMethod: "automatic",
        collector: { id: "http-transport", version: "1.0.0" },
      });
      return {
        evidence: [evidence],
        coverage: "partial",
        limitations: failure
          ? [...limitations, `Raccolta interrotta: ${failure.code}.`]
          : [...limitations],
      };
    },
  };
}

export function createTransportEvidenceCollector(): EvidenceCollector {
  return collectorWithTransport(() => createTransport(nativeIo));
}
