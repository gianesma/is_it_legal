import { parsePublicHttpUrl } from "@site-compliance/shared";

const messages = {
  unsafe_url: "URL non consentito.",
  method_not_allowed: "Metodo HTTP non consentito.",
  unsafe_dns: "Destinazione DNS non consentita.",
  dns_failed: "Risoluzione DNS non riuscita.",
  unexpected_remote_address: "Destinazione della connessione inattesa.",
  timeout: "Tempo massimo superato.",
  cancelled: "Richiesta annullata.",
  unsafe_redirect: "Redirect non consentito.",
  redirect_policy_blocked: "Redirect escluso dalla policy di raccolta.",
  redirect_limit: "Limite o ciclo di redirect rilevato.",
  response_too_large: "Limite di dimensione della risposta superato.",
  unsupported_content_encoding: "Codifica della risposta non supportata.",
  tls_error: "Verifica o connessione TLS non riuscita.",
  network_error: "Richiesta di rete non riuscita.",
  scan_limit_exceeded: "Budget della sessione di scansione esaurito.",
  concurrency_limit: "Limite di concorrenza della sessione raggiunto.",
} as const;

export type SecureTransportErrorCode = keyof typeof messages;

/** Deliberately excludes cause, native error text and stack from the public boundary. */
export class SecureTransportError extends Error {
  readonly code: SecureTransportErrorCode;
  readonly progress: SecureHttpProgress | undefined;

  constructor(code: SecureTransportErrorCode, progress?: SecureHttpProgress) {
    super(messages[code] ?? messages.network_error);
    this.name = "SecureTransportError";
    this.code = Object.hasOwn(messages, code) ? code : "network_error";
    this.progress = progress ? structuredClone(progress) : undefined;
    Object.defineProperty(this, "stack", {
      value: undefined,
      writable: false,
      configurable: false,
    });
  }

  toJSON() {
    return { code: this.code, message: this.message };
  }
}

/** Opaque validated input. Revalidated at every network boundary, including redirects. */
export class SecureHttpUrl {
  readonly #href: string;
  private constructor(href: string) {
    this.#href = href;
  }
  static parse(input: string): SecureHttpUrl {
    try {
      return new SecureHttpUrl(parsePublicHttpUrl(input));
    } catch {
      throw new SecureTransportError("unsafe_url");
    }
  }
  get href(): string {
    return this.#href;
  }
  toJSON(): string {
    return redactTransportUrl(this.#href);
  }
}

/** Drop credentials, path, query and fragment; path segments can contain personal data too. */
export function redactTransportUrl(input: string): string {
  try {
    const url = new URL(input);
    if (!["http:", "https:"].includes(url.protocol)) return "[redacted-url]";
    return url.origin + "/";
  } catch {
    return "[redacted-url]";
  }
}

export interface SecureHttpRequest {
  url: SecureHttpUrl;
  method: "GET" | "HEAD";
  signal?: AbortSignal;
  /** Additional restriction only; URL/DNS/socket verification remains mandatory. Synchronous. */
  allowRedirect?: (target: SecureHttpUrl) => boolean;
  /** Trusted synchronous consumer; buffer is cleared after return, never attached to responses/errors. */
  consumeDocument?: (document: SecureHttpDocument) => undefined;
}

export interface SecureHttpDocument {
  finalUrl: SecureHttpUrl;
  statusCode: number;
  contentType: string | null;
  charset: string | null;
  bytesRead: number;
  bodySha256: string;
  /** Only final text/html is buffered. No redirects, non-HTML bodies, streams or raw headers. */
  body: Uint8Array | null;
}

export interface TlsMetadata {
  protocol: "TLSv1.2" | "TLSv1.3" | null;
  certificateValidFrom: string | null;
  certificateValidTo: string | null;
  certificateValidAtObservation: boolean | null;
}

/** Raw values are not retained, even for allowlisted response headers. */
export const RETAINED_RESPONSE_HEADERS = [
  "strict-transport-security",
  "content-length",
  "content-type",
] as const;
export interface FilteredResponseHeaders {
  hstsPresent: boolean;
  contentLength: number | null;
}

export interface ConnectionMetadata {
  url: string;
  protocol: "http:" | "https:";
  hostname: string;
  remoteAddress: string;
  statusCode: number;
  headers: FilteredResponseHeaders;
  tls: TlsMetadata | null;
  observedAt: string;
  bytesRead: number;
  complete: boolean;
  redirectTo?: string;
}

export interface SecureHttpProgress {
  requestedUrl: string;
  startedAt: string;
  hops: ConnectionMetadata[];
  bytesRead: number;
}

export interface SecureHttpResponse extends SecureHttpProgress {
  finalUrl: string;
  finishedAt: string;
}

export interface SecureHttpTransport {
  /** One instance per scan: budgets and deadline persist across calls. No open streams escape. */
  request(request: SecureHttpRequest): Promise<SecureHttpResponse>;
}
