import { Resolver } from "node:dns/promises";
import * as http from "node:http";
import * as https from "node:https";
import { createConnection, isIP } from "node:net";
import type { Socket } from "node:net";
import { connect as connectTls, checkServerIdentity } from "node:tls";
import type { TLSSocket } from "node:tls";
import { isPublicIp, parsePublicHttpUrl } from "@site-compliance/shared";
import { SecureTransportError } from "./contracts.js";
import type { TlsMetadata } from "./contracts.js";
import { assertRemoteAddress, checkAborted } from "./control.js";
import type { NetworkIo, PinnedConnection, WireResponse } from "./ports.js";

async function noDataAsEmpty(query: Promise<string[]>): Promise<string[]> {
  try {
    return await query;
  } catch (error) {
    // ENODATA means that this family has no records. NXDOMAIN and all other failures abort.
    if (error instanceof Error && "code" in error && error.code === "ENODATA") return [];
    throw error;
  }
}

async function resolve(hostname: string, signal: AbortSignal): Promise<readonly string[]> {
  checkAborted(signal);
  const resolver = new Resolver();
  const cancel = () => resolver.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const [ipv4, ipv6] = await Promise.all([
      noDataAsEmpty(resolver.resolve4(hostname)),
      noDataAsEmpty(resolver.resolve6(hostname)),
    ]);
    checkAborted(signal);
    return [...ipv4, ...ipv6];
  } finally {
    resolver.cancel();
    signal.removeEventListener("abort", cancel);
  }
}

function waitConnected(
  socket: Socket,
  event: "connect" | "secureConnect",
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      socket.removeListener(event, ready);
      socket.removeListener("error", fail);
      socket.removeListener("close", closed);
      signal.removeEventListener("abort", abort);
    };
    const ready = () => {
      cleanup();
      resolve();
    };
    const fail = (error: Error) => {
      cleanup();
      reject(error);
    };
    const closed = () => fail(new SecureTransportError("network_error"));
    const abort = () => {
      socket.destroy();
      fail(new SecureTransportError("cancelled"));
    };
    socket.once(event, ready);
    socket.once("error", fail);
    socket.once("close", closed);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}

function tlsMetadata(socket: TLSSocket): TlsMetadata {
  const certificate = socket.getPeerCertificate();
  const from = Date.parse(certificate.valid_from);
  const to = Date.parse(certificate.valid_to);
  const protocol = socket.getProtocol();
  return {
    protocol: protocol === "TLSv1.2" || protocol === "TLSv1.3" ? protocol : null,
    certificateValidFrom: Number.isFinite(from) ? new Date(from).toISOString() : null,
    certificateValidTo: Number.isFinite(to) ? new Date(to).toISOString() : null,
    certificateValidAtObservation:
      Number.isFinite(from) && Number.isFinite(to) ? from <= Date.now() && Date.now() <= to : null,
  };
}

async function connect(
  url: URL,
  selectedAddress: string,
  signal: AbortSignal,
  headers?: Readonly<Record<string, string>>,
): Promise<PinnedConnection> {
  checkAborted(signal);
  parsePublicHttpUrl(url.href);
  if (!isIP(selectedAddress) || !isPublicIp(selectedAddress))
    throw new SecureTransportError("unsafe_dns");
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  // Literal validated IP: net cannot perform a second DNS lookup or use environment proxies.
  const tcp = createConnection({
    host: selectedAddress,
    port: Number(url.port || (url.protocol === "https:" ? 443 : 80)),
    family: isIP(selectedAddress),
    autoSelectFamily: false,
  });
  let socket: Socket = tcp;
  let agent: http.Agent | undefined;
  let request: http.ClientRequest | undefined;
  let response: http.IncomingMessage | undefined;
  let sent = false;
  // Avoid uncaught socket errors between connect and handing the socket to the HTTP parser.
  const absorbError = () => {};
  tcp.on("error", absorbError);
  const close = () => {
    signal.removeEventListener("abort", close);
    response?.destroy();
    request?.destroy();
    agent?.destroy();
    socket.destroy();
    tcp.destroy();
  };
  signal.addEventListener("abort", close, { once: true });
  try {
    await waitConnected(tcp, "connect", signal);
    checkAborted(signal);
    assertRemoteAddress(selectedAddress, tcp.remoteAddress);
    let tls: TlsMetadata | null = null;
    if (url.protocol === "https:") {
      try {
        const secure = connectTls({
          socket: tcp,
          ...(isIP(hostname) ? {} : { servername: hostname }),
          rejectUnauthorized: true,
          minVersion: "TLSv1.2",
          ALPNProtocols: ["http/1.1"],
          // Explicit original hostname/IP, never the pinned DNS address.
          checkServerIdentity: (_name, certificate) => checkServerIdentity(hostname, certificate),
        });
        socket = secure;
        secure.on("error", absorbError);
        await waitConnected(secure, "secureConnect", signal);
        checkAborted(signal);
        if (!secure.authorized) throw new SecureTransportError("tls_error");
        assertRemoteAddress(selectedAddress, secure.remoteAddress);
        // Explicit check also covers IP-literal targets with no SNI.
        if (checkServerIdentity(hostname, secure.getPeerCertificate()))
          throw new SecureTransportError("tls_error");
        tls = tlsMetadata(secure);
      } catch (error) {
        checkAborted(signal);
        if (error instanceof SecureTransportError && error.code === "unexpected_remote_address")
          throw error;
        throw new SecureTransportError("tls_error");
      }
    }
    checkAborted(signal);
    const client = url.protocol === "https:" ? https : http;
    agent = new client.Agent({ keepAlive: false, maxSockets: 1, maxFreeSockets: 0 });
    // This fresh agent owns exactly one already connected, verified socket.
    // Neither http.request nor https.request can resolve or choose another destination.
    agent.createConnection = () => socket;
    return {
      remoteAddress: socket.remoteAddress,
      tls,
      close,
      send(method): Promise<WireResponse> {
        if (sent) return Promise.reject(new SecureTransportError("network_error"));
        sent = true;
        checkAborted(signal);
        assertRemoteAddress(selectedAddress, socket.remoteAddress);
        return new Promise((resolve, reject) => {
          request = client.request(
            {
              protocol: url.protocol,
              hostname,
              port: url.port || undefined,
              path: url.pathname + url.search,
              method,
              agent,
              maxHeaderSize: 16 * 1024,
              insecureHTTPParser: false,
              headers: {
                Host: url.host,
                "Accept-Encoding": "identity",
                Connection: "close",
                // Identifiable application token; the engine supplies the validated value.
                ...(headers ?? {}),
              },
            },
            (incoming) => {
              response = incoming;
              const body: AsyncIterable<Uint8Array> = {
                async *[Symbol.asyncIterator]() {
                  for await (const chunk of incoming) {
                    if (!(chunk instanceof Uint8Array))
                      throw new SecureTransportError("network_error");
                    yield chunk;
                  }
                  if (!incoming.complete) throw new SecureTransportError("network_error");
                },
              };
              resolve({ statusCode: incoming.statusCode ?? 0, headers: incoming.headers, body });
            },
          );
          request.once("error", reject);
          request.once("close", () => {
            if (!response) reject(new SecureTransportError("network_error"));
          });
          request.once("upgrade", (_incoming, upgraded) => {
            upgraded.destroy();
            reject(new SecureTransportError("network_error"));
          });
          request.end();
        });
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}

export const nativeIo: NetworkIo = { resolve, connect };
