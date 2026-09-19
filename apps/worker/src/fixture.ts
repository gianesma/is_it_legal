import type { ObservedEvidence, ScanJob } from "@site-compliance/shared";
import { evaluateScanEvidence } from "@site-compliance/scanner-core";

/** Explicitly synthetic, local input. Never passed to a network collector. */
export function evaluateLocalFixture() {
  const job: ScanJob = {
    id: "local-fixture",
    request: {
      url: "https://example.com/",
      operatorCountry: "IT",
      targetMarkets: [{ kind: "country", countryCode: "FR" }],
    },
    status: "partial",
    createdAt: "2026-09-18T09:00:00Z",
    startedAt: "2026-09-18T09:00:00Z",
    finishedAt: "2026-09-18T09:01:00Z",
  };
  const evidence: ObservedEvidence = {
    id: "fixture-transport",
    scanJobId: job.id,
    kind: "transport",
    sourceUrl: "https://example.com/",
    observedAt: "2026-09-18T09:00:30Z",
    observation: "Synthetic local fixture; no request was made.",
    collectionMethod: "automatic",
    collector: { id: "http-transport", version: "1.0.0" },
    data: {
      requestedUrl: "https://example.com/",
      finalUrl: "https://example.com/",
      lastObservedUrl: "https://example.com/",
      statusCode: 200,
      hstsPresent: true,
      tlsProtocol: "TLSv1.3",
      certificateValidFrom: "2026-01-01T00:00:00Z",
      certificateValidTo: "2027-01-01T00:00:00Z",
      certificateValidAtObservation: true,
      bytesRead: 42,
      redirectCount: 0,
      httpToHttpsObserved: false,
      partial: false,
      errorCode: null,
      "hop.0.url": "https://example.com/",
      "hop.0.statusCode": 200,
      "hop.0.bytesRead": 42,
      "hop.0.complete": true,
      "hop.0.redirectTo": null,
    },
  };
  return evaluateScanEvidence({
    catalogVersion: "1.0.0",
    job,
    evidence: [evidence],
    evaluatedAt: "2026-09-18T09:02:00Z",
    limitations: ["Synthetic fixture only; not an audit of example.com."],
  });
}
