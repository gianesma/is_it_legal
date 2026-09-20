import { createHash } from "node:crypto";
import { createStaticHtmlCollector } from "@site-compliance/scanner-core/html";
import { evaluateConsentScanEvidence } from "@site-compliance/scanner-core/consent";
import { redactTransportUrl, SecureTransportError } from "@site-compliance/scanner-core/transport";
import type { SecureHttpTransport } from "@site-compliance/scanner-core/transport";
import type { ScanJob } from "@site-compliance/shared";

/** Fixed local transport fixture, never a network client or a CLI-supplied scan. */
export async function collectLocalHtmlFixture(
  job?: ScanJob,
  clock: () => string = () => "2026-09-20T09:00:00Z",
) {
  const timestamp = clock();
  const pages = new Map([
    [
      "https://example.com/",
      '<!doctype html><html lang="it"><head><title>Fixture locale</title></head><body><a href="/privacy">Informativa privacy</a><form action="/process" method="post"><label>Email<input name="email" type="email"></label><label>Messaggio<textarea name="message"></textarea></label><label><input name="consent" type="checkbox">Consenso dimostrativo</label></form><script src="https://cdn.example/static.js"></script></body></html>',
    ],
    [
      "https://example.com/privacy",
      '<!doctype html><html lang="it"><head><title>Documento candidato sintetico</title></head><body><p>Nessuna valutazione normativa.</p><a href="/">Home</a></body></html>',
    ],
  ]);
  const transport: SecureHttpTransport = {
    async request(request) {
      const source = pages.get(request.url.href);
      if (source === undefined || request.method !== "GET" || request.signal?.aborted)
        throw new SecureTransportError("network_error");
      const bytes = Buffer.from(source);
      try {
        request.consumeDocument?.({
          finalUrl: request.url,
          statusCode: 200,
          contentType: "text/html",
          charset: "utf-8",
          bytesRead: bytes.length,
          bodySha256: createHash("sha256").update(bytes).digest("hex"),
          body: bytes,
        });
        const url = redactTransportUrl(request.url.href);
        return {
          requestedUrl: url,
          finalUrl: url,
          startedAt: timestamp,
          finishedAt: timestamp,
          bytesRead: bytes.length,
          hops: [
            {
              url,
              protocol: "https:",
              hostname: "example.com",
              remoteAddress: "8.8.8.8",
              statusCode: 200,
              headers: { hstsPresent: false, contentLength: bytes.length },
              tls: null,
              observedAt: timestamp,
              bytesRead: bytes.length,
              complete: true,
            },
          ],
        };
      } finally {
        bytes.fill(0);
      }
    },
  };
  return createStaticHtmlCollector({ clock, transport }).collect(
    job ?? {
      id: "local-html-fixture",
      status: "queued",
      createdAt: timestamp,
      request: {
        url: "https://example.com/",
        operatorCountry: "IT",
        targetMarkets: [{ kind: "country", countryCode: "IT" }],
      },
    },
    new AbortController().signal,
  );
}

/** Evaluates the same local HTML evidence through the catalog 1.2.0 orchestration. */
export async function evaluateLocalHtmlFixture() {
  const collected = await collectLocalHtmlFixture();
  const timestamp = "2026-09-20T09:00:00Z";
  return evaluateConsentScanEvidence({
    job: {
      id: "local-html-fixture",
      status: "partial",
      createdAt: timestamp,
      startedAt: timestamp,
      finishedAt: timestamp,
      request: {
        url: "https://example.com/",
        operatorCountry: "IT",
        targetMarkets: [{ kind: "country", countryCode: "GB" }],
      },
    },
    evidence: collected.evidence,
    evaluatedAt: timestamp,
    limitations: collected.limitations,
  });
}
