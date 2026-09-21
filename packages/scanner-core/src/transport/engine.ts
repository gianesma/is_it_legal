import { isIP } from "node:net";
import { createHash } from "node:crypto";
import { DEFAULT_SCAN_USER_AGENT, isPublicIp, parsePublicHttpUrl } from "@site-compliance/shared";
import { DEFAULT_SCAN_LIMITS } from "../security.js";
import type { ScanLimits } from "../security.js";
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
import { documentType } from "./document.js";

const redirectStatuses = new Set([301, 302, 303, 307, 308]);

function singleHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string | undefined {
  const value = headers[name];
  if (Array.isArray(value)) throw new SecureTransportError("network_error");
  return value;
}

export interface TransportOptions {
  /** Identifiable application User-Agent on every request; defaults to the shared product
   * token that never impersonates a browser. The value is validated by the environment. */
  userAgent?: string;
}

/** Internal composition only; the public factory always uses nativeIo. Limits can only be
 * narrowed (see narrowScanLimits): without an explicit value the published defaults apply. */
export function createTransport(
  io: NetworkIo,
  limits: ScanLimits = DEFAULT_SCAN_LIMITS,
  options: TransportOptions = {},
): SecureHttpTransport {
  const userAgent = options.userAgent ?? DEFAULT_SCAN_USER_AGENT;
  let deadline: number | undefined;
  let active = 0;
  let pages = 0;
  let requests = 0;
  let totalBytes = 0;
  return {
    async request(input: SecureHttpRequest): Promise<SecureHttpResponse> {
      const {
        url: initialUrl,
        method,
        signal: callerSignal,
        allowRedirect,
        consumeDocument,
      } = input;
      // Additive per-request byte cap (e.g. the 500 KiB robots.txt limit), narrowing only:
      // an absent or invalid value never relaxes the published session budget.
      const capped = (input as SecureHttpRequest & { maxResponseBytes?: number }).maxResponseBytes;
      const responseLimit =
        capped !== undefined &&
        Number.isInteger(capped) &&
        capped > 0 &&
        capped <= limits.maxResponseBytes
          ? capped
          : limits.maxResponseBytes;
      // Additive per-chunk stream hook (robots.txt incremental parsing): when present the
      // body is not buffered and consumeDocument receives body: null. Purely additive —
      // absent from the published contract and ignored by every other caller.
      const streamChunk = (input as SecureHttpRequest & { onChunk?: (chunk: Uint8Array) => void })
        .onChunk;
      if (streamChunk !== undefined && typeof streamChunk !== "function")
        throw new SecureTransportError("network_error");
      const streamRequest = typeof streamChunk === "function" && method === "GET";
      if (
        (allowRedirect !== undefined && typeof allowRedirect !== "function") ||
        (consumeDocument !== undefined && typeof consumeDocument !== "function")
      )
        throw new SecureTransportError("network_error");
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
          const hopDeadline = Math.min(deadline, Date.now() + limits.requestTimeoutMs);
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
              const connection = await io.connect(url, selected, signal, {
                "user-agent": userAgent,
              });
              let bodyBuffer: Buffer | undefined;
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
                    length > responseLimit ||
                    totalBytes + length > limits.maxTotalResponseBytes)
                )
                  throw new SecureTransportError("response_too_large");
                const encoding = singleHeader(response.headers, "content-encoding");
                if (encoding !== undefined && encoding.trim().toLowerCase() !== "identity")
                  throw new SecureTransportError("unsupported_content_encoding");
                const final = !redirectStatuses.has(response.statusCode);
                const media =
                  consumeDocument && final
                    ? documentType(singleHeader(response.headers, "content-type"))
                    : undefined;
                const hash = consumeDocument && final ? createHash("sha256") : undefined;
                if (
                  !streamRequest &&
                  (media?.contentType === "text/html" || media?.contentType === "text/plain") &&
                  method === "GET"
                )
                  bodyBuffer = Buffer.alloc(responseLimit);
                // Optional bounded buffer only for a trusted HTML consumer. Check before copying each chunk.
                for await (const chunk of response.body) {
                  checkAborted(signal);
                  hop.bytesRead += chunk.byteLength;
                  progress.bytesRead += chunk.byteLength;
                  totalBytes += chunk.byteLength;
                  if (hop.bytesRead > responseLimit || totalBytes > limits.maxTotalResponseBytes)
                    throw new SecureTransportError("response_too_large");
                  hash?.update(chunk);
                  bodyBuffer?.set(chunk, hop.bytesRead - chunk.byteLength);
                  if (streamRequest && media?.contentType === "text/plain") streamChunk(chunk);
                }
                checkAborted(signal);
                hop.complete = true;
                if (final) {
                  if (consumeDocument && media && hash) {
                    if (
                      consumeDocument({
                        finalUrl: SecureHttpUrl.parse(url.href),
                        statusCode: response.statusCode,
                        ...media,
                        bytesRead: hop.bytesRead,
                        bodySha256: hash.digest("hex"),
                        body: bodyBuffer?.subarray(0, hop.bytesRead) ?? null,
                      }) !== undefined
                    )
                      throw new SecureTransportError("network_error");
                    checkAborted(signal);
                    if (Date.now() >= hopDeadline) throw new SecureTransportError("timeout");
                  }
                  return undefined;
                }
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
                if (allowRedirect && allowRedirect(SecureHttpUrl.parse(target)) !== true)
                  throw new SecureTransportError("redirect_policy_blocked");
                return target;
              } finally {
                bodyBuffer?.fill(0);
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
