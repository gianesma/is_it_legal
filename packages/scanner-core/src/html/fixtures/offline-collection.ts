import { createHash } from "node:crypto";
import type { ScanJob } from "@site-compliance/shared";
import { SecureTransportError, redactTransportUrl } from "../../transport/index.js";
import type { SecureHttpTransport } from "../../transport/index.js";
import { createStaticHtmlCollector } from "../collector.js";

/** Test-only in-memory adapter: unknown URLs fail closed; no network fallback. */
export async function collectOfflinePages(
  job: ScanJob,
  pages: Readonly<Record<string, string>>,
  time: string,
  failure?: "tls_error" | "response_too_large",
) {
  const sources = new Map(Object.entries(pages));
  const visited: string[] = [];
  const transport: SecureHttpTransport = {
    async request(input) {
      visited.push(input.url.href);
      if (failure) throw new SecureTransportError(failure);
      const source = sources.get(input.url.href);
      if (!source || input.method !== "GET") throw new SecureTransportError("network_error");
      const body = Buffer.from(source);
      try {
        input.consumeDocument?.({
          finalUrl: input.url,
          statusCode: 200,
          contentType: "text/html",
          charset: "utf-8",
          bytesRead: body.length,
          bodySha256: createHash("sha256").update(body).digest("hex"),
          body,
        });
        const url = redactTransportUrl(input.url.href);
        return {
          requestedUrl: url,
          finalUrl: url,
          startedAt: time,
          finishedAt: time,
          bytesRead: body.length,
          hops: [
            {
              url,
              protocol: "https:",
              hostname: new URL(input.url.href).hostname,
              remoteAddress: "8.8.8.8",
              statusCode: 200,
              headers: { hstsPresent: true, contentLength: body.length },
              tls: null,
              observedAt: time,
              bytesRead: body.length,
              complete: true,
            },
          ],
        };
      } finally {
        body.fill(0);
      }
    },
  };
  const result = await createStaticHtmlCollector({ clock: () => time, transport }).collect(
    job,
    new AbortController().signal,
  );
  return { ...result, visited };
}
