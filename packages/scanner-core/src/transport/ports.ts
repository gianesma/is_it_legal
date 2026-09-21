import type { TlsMetadata } from "./contracts.js";

/** Internal IO ports: not exported by the package. Replacements never disable policy checks. */
export interface WireResponse {
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  body: AsyncIterable<Uint8Array>;
}

export interface PinnedConnection {
  remoteAddress: string | undefined;
  tls: TlsMetadata | null;
  send(method: "GET" | "HEAD"): Promise<WireResponse>;
  close(): void;
}

export interface NetworkIo {
  resolve(hostname: string, signal: AbortSignal): Promise<readonly string[]>;
  connect(
    url: URL,
    selectedAddress: string,
    signal: AbortSignal,
    /** Fixed request headers (e.g. the identifiable User-Agent); never caller-controlled. */
    headers?: Readonly<Record<string, string>>,
  ): Promise<PinnedConnection>;
}
