import { isIP } from "node:net";
import { isPublicIp, parsePublicHttpUrl } from "@site-compliance/shared";
import { DEFAULT_SCAN_LIMITS as limits } from "../security.js";
import { SecureHttpUrl, SecureTransportError, redactTransportUrl } from "./contracts.js";
import type {
  ConnectionMetadata,
  SecureHttpProgress,
  SecureHttpRequest,
  SecureHttpResponse,
  SecureHttpTransport,
} from "./contracts.js";
import { assertRemoteAddress, checkAborted, withDeadline } from "./control.js";
import type { NetworkIo } from "./ports.js";

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

function singleHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const value = headers[name];
  if (Array.isArray(value)) throw new SecureTransportError("network_error");
  return value;
}

/** Internal composition only; the public factory always uses nativeIo. */
export function createTransport(io: NetworkIo): SecureHttpTransport {
  let deadline: number | undefined;
  let active = 0;
  let pages = 0;
  let requests = 0;
  let totalBytes = 0;
  return {
    async request(input: SecureHttpRequest): Promise<SecureHttpResponse> {
      const { url: initialUrl, method, signal: callerSignal } = input;
      if (!(initialUrl instanceof SecureHttpUrl)) throw new SecureTransportError("unsafe_url");
      if (method !== "GET" && method !== "HEAD")
        throw new SecureTransportError("method_not_allowed");
      if (callerSignal?.aborted) throw new SecureTransportError("cancelled");
      if (active >= limits.maxConcurrentRequestsPerScan)
        throw new SecureTransportError("concurrency_limit");
      deadline ??= Date.now() + limits.scanTimeoutMs;
      if (Date.now() >= deadline) throw new SecureTransportError("timeout");
      if (
        pages >= limits.maxPages ||
        totalBytes >= limits.maxTotalResponseBytes ||
        requests >= limits.maxRequests
      )
        throw new SecureTransportError("scan_limit_exceeded");
      pages++;
      active++;
      const progress: SecureHttpProgress = {
        requestedUrl: redactTransportUrl(initialUrl.href),
        startedAt: new Date().toISOString(),
        hops: [],
        bytesRead: 0,
      };
      const seen = new Set<string>();
      let current = initialUrl.href;
      try {
        for (;;) {
          if (Date.now() >= deadline) throw new SecureTransportError("timeout");
          const hopIndex = progress.hops.length;
          if (hopIndex > limits.maxRedirects || seen.has(current))
            throw new SecureTransportError("redirect_limit");
          if (requests >= limits.maxRequests) throw new SecureTransportError("scan_limit_exceeded");
          seen.add(current);
          requests++;
          const next = await withDeadline(
            callerSignal,
            Math.min(limits.requestTimeoutMs, deadline - Date.now()),
            async (signal) => {
              let url: URL;
              try {
                url = new URL(parsePublicHttpUrl(current));
              } catch {
                throw new SecureTransportError(hopIndex ? "unsafe_redirect" : "unsafe_url");
              }
              const hostname = url.hostname.replace(/^\[|\]$/g, "");
              let addresses: readonly string[];
              try {
                addresses = isIP(hostname) ? [hostname] : await io.resolve(hostname, signal);
              } catch {
                checkAborted(signal);
                throw new SecureTransportError("dns_failed");
              }
              checkAborted(signal);
              if (
                !addresses.length ||
                addresses.some((address) => !isIP(address) || !isPublicIp(address))
              )
                throw new SecureTransportError(hopIndex ? "unsafe_redirect" : "unsafe_dns");
              const selected = addresses[0];
              if (!selected) throw new SecureTransportError("unsafe_dns");
              const connection = await io.connect(url, selected, signal);
              const abortConnection = () => connection.close();
              signal.addEventListener("abort", abortConnection, { once: true });
              try {
                checkAborted(signal);
                assertRemoteAddress(selected, connection.remoteAddress);
                const response = await connection.send(method);
                checkAborted(signal);
                if (
                  !Number.isInteger(response.statusCode) ||
                  response.statusCode < 200 ||
                  response.statusCode > 599
                )
                  throw new SecureTransportError("network_error");
                const lengthHeader = singleHeader(response.headers, "content-length");
                if (lengthHeader !== undefined && !/^\d+$/.test(lengthHeader))
                  throw new SecureTransportError("network_error");
                const length = lengthHeader === undefined ? null : Number(lengthHeader);
                const hop: ConnectionMetadata = {
                  url: redactTransportUrl(url.href),
                  protocol: url.protocol === "https:" ? "https:" : "http:",
                  hostname,
                  remoteAddress: connection.remoteAddress ?? selected,
                  statusCode: response.statusCode,
                  headers: {
                    hstsPresent: response.headers["strict-transport-security"] !== undefined,
                    contentLength: length,
                  },
                  tls: connection.tls,
                  observedAt: new Date().toISOString(),
                  bytesRead: 0,
                  complete: false,
                };
                progress.hops.push(hop);
                if (
                  length !== null &&
                  (!Number.isSafeInteger(length) ||
                    length > limits.maxResponseBytes ||
                    totalBytes + length > limits.maxTotalResponseBytes)
                )
                  throw new SecureTransportError("response_too_large");
                const encoding = singleHeader(response.headers, "content-encoding");
                if (encoding !== undefined && encoding.trim().toLowerCase() !== "identity")
                  throw new SecureTransportError("unsupported_content_encoding");
                // No body buffer is retained or returned. Overflow destroys the connection in finally.
                for await (const chunk of response.body) {
                  checkAborted(signal);
                  hop.bytesRead += chunk.byteLength;
                  progress.bytesRead += chunk.byteLength;
                  totalBytes += chunk.byteLength;
                  if (
                    hop.bytesRead > limits.maxResponseBytes ||
                    totalBytes > limits.maxTotalResponseBytes
                  )
                    throw new SecureTransportError("response_too_large");
                }
                checkAborted(signal);
                hop.complete = true;
                if (!redirectStatuses.has(response.statusCode)) return undefined;
                const location = singleHeader(response.headers, "location");
                if (
                  !location ||
                  location.length > 2048 ||
                  /[\s\\\u0000-\u001f\u007f]/u.test(location)
                )
                  throw new SecureTransportError("unsafe_redirect");
                if (hopIndex >= limits.maxRedirects)
                  throw new SecureTransportError("redirect_limit");
                let target: string;
                try {
                  target = parsePublicHttpUrl(new URL(location, url).href);
                } catch {
                  throw new SecureTransportError("unsafe_redirect");
                }
                hop.redirectTo = redactTransportUrl(target);
                return target;
              } finally {
                signal.removeEventListener("abort", abortConnection);
                connection.close();
              }
            },
          );
          if (next === undefined)
            return {
              ...progress,
              finalUrl: redactTransportUrl(current),
              finishedAt: new Date().toISOString(),
            };
          current = next;
        }
      } catch (error) {
        throw new SecureTransportError(
          error instanceof SecureTransportError ? error.code : "network_error",
          progress,
        );
      } finally {
        active--;
      }
    },
  };
}
