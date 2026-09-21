import { SecureHttpUrl, SecureTransportError } from "../transport/index.js";
import type { SecureHttpTransport, SecureHttpRequest } from "../transport/index.js";

/**
 * robots.txt evaluation for one scan session, developed against RFC 9309 without any runtime
 * consultation. Implemented semantics: the rule path matches the URI path starting at the
 * FIRST octet (§2.2.2); `*` matches zero or more of any character, `/` included (§5.1), in any
 * valid combination with `$`, which anchors the whole pattern to the end of the path. The
 * matcher is a complete rolling dynamic program (no regex, no backtracking, no greedy
 * shortcuts), so a match exists if and only if the RFC says so. Longest match wins with Allow
 * winning ties; the matched length is the maximal path span of a valid instantiation.
 * Directive names are case-insensitive with case-sensitive values; empty Disallow values match
 * nothing; per the RFC ABNF (EOL = *WS [comment] NL) a raw `#` starts a line comment anywhere
 * in the line, while `%23` stays a literal pattern octet (reserved, never decoded).
 * Percent-encoding comparison per the RFC: percent-encoded ASCII octets that are NOT RFC 3986
 * reserved characters are decoded on both sides, reserved octets stay encoded, and raw
 * non-ASCII characters are percent-encoded on both sides prior to comparison (§2.2.1).
 * Unknown directives (Sitemap, Crawl-delay, ...) are ignored, which the RFC permits. The
 * parsing limit is the RFC §2.5 minimum of 500 KiB (512000 bytes); beyond it, and on invalid
 * UTF-8, uninterpretable patterns, invalid percent-encoding, exceeded rule/pattern/complexity
 * limits or exceeded matching budgets, the scan FAILS CLOSED with a sanitized technical
 * reason — there is never a permissive interpretation. The extra limits are implementation
 * limits documented as such; files that exceed them are refused, not partially interpreted.
 * robots.txt is neither authentication nor proof of authorization.
 */

export const ROBOTS_LIMITS = Object.freeze({
  /** RFC 9309 §2.5 minimum parsing limit: 500 KiB, exactly. Content-Length beyond it is
   * rejected before the body; chunked bodies stop at the first chunk past it. */
  maxBytes: 500 * 1024,
  /** Implementation limit on the directive part of a line (after comment stripping). */
  maxLineBytes: 4096,
  /** Implementation limit on the number of Allow/Disallow rules per origin. */
  maxRules: 1024,
  /** Implementation limit on a single pattern (percent-normalized), fail-closed. */
  maxPatternBytes: 1024,
  /** Implementation limit on wildcard segments per pattern (split on `*`). */
  maxSegments: 32,
  /** Implementation limit on the candidate path before matching: longer paths are BLOCKED. */
  maxPathBytes: 4096,
  /** Deterministic a-priori matching work budget per evaluation, fail-closed (blocked). */
  maxMatchWork: 8_388_608,
});

export type RobotsBlockReason =
  "robots_disallowed" | "robots_http_401" | "robots_http_403" | "robots_http_429";
export type RobotsErrorReason =
  | "robots_http_5xx"
  | "robots_timeout"
  | "robots_too_large"
  | "robots_malformed"
  | "robots_redirect_blocked"
  | "robots_tls_dns";

export type RobotsPolicy =
  | { status: "allowed"; rules: readonly RobotsRule[] }
  | { status: "blocked"; reason: RobotsBlockReason }
  | { status: "error"; reason: RobotsErrorReason };

export interface RobotsRule {
  /** Pattern with inline comments stripped and percent-normalization applied. */
  pattern: string;
  allow: boolean;
  /** Compiled literal segments (split on `*`); used by the linear DP matcher, never regex. */
  segments: string[];
  /** `$` final anchor present. */
  anchored: boolean;
}

/** Product token of a User-Agent: the part before the first `/`, lowercased. */
export function userAgentToken(userAgent: string): string {
  return userAgent.split("/")[0]?.toLowerCase() ?? "";
}

/** RFC 3986 reserved characters stay percent-encoded on both sides of the comparison. */
const RESERVED_OCTETS = new Set("/?#[]@!$&'()*+,;=".split("").map((char) => char.charCodeAt(0)));

/** RFC 9309 §2.2.1 comparison normalization: unreserved ASCII octets decoded, nothing else. */
export function decodePercentOctetsForRobots(value: string): string {
  let out = "";
  for (let index = 0; index < value.length; index++) {
    const char = value[index];
    if (
      char === "%" &&
      index + 2 < value.length &&
      /^[0-9a-fA-F]{2}$/.test(value.slice(index + 1, index + 3))
    ) {
      const octet = Number.parseInt(value.slice(index + 1, index + 3), 16);
      if (octet >= 0x20 && octet < 0x7f && !RESERVED_OCTETS.has(octet)) {
        out += String.fromCharCode(octet);
        index += 2;
        continue;
      }
    }
    out += char;
  }
  return out;
}

/** RFC 9309 §2.2.1: non-ASCII octets are percent-encoded on both sides prior to comparison. */
function encodeNonAsciiOctets(value: string): string {
  let out = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    out += code > 0x7e ? encodeURIComponent(char) : char;
  }
  return out;
}

interface RobotsGroup {
  token: string;
  rules: RobotsRule[];
}

function compilePattern(value: string): RobotsRule {
  if (/%(?![0-9a-fA-F]{2})/.test(value)) throw new Error("Malformed robots.txt");
  const decoded = encodeNonAsciiOctets(decodePercentOctetsForRobots(value));
  if (decoded.length > ROBOTS_LIMITS.maxPatternBytes) throw new Error("Malformed robots.txt");
  const anchored = decoded.endsWith("$");
  const segments = (anchored ? decoded.slice(0, -1) : decoded).split("*");
  if (segments.length > ROBOTS_LIMITS.maxSegments) throw new Error("Malformed robots.txt");
  return { pattern: decoded, allow: false, segments, anchored };
}

/**
 * Incremental line-oriented parser: fed with raw chunks, it decodes UTF-8 with a fatal
 * decoder (stateful across chunk boundaries), splits lines on CR/LF/CRLF and processes each
 * line as soon as it completes — the whole body is never retained, only the current
 * unterminated line plus the pending partial UTF-8 sequence. Every failure mode (invalid
 * UTF-8, control characters, missing separators, malformed percent-encoding, exceeded
 * implementation limits) sets a fail-closed flag; nothing is ever interpreted permissively.
 */
class RobotsIncrementalParser {
  private readonly token: string;
  private readonly decoder = new TextDecoder("utf-8", { fatal: true });
  private pending = "";
  private bytes = 0;
  private failed = false;
  private readonly groups: RobotsGroup[] = [];
  private current: RobotsGroup | undefined;
  private rules = 0;

  constructor(agentToken: string) {
    this.token = agentToken.toLowerCase();
  }

  /** Feeds one raw chunk. Never throws: failures set the internal fail-closed flag. */
  push(chunk: Uint8Array): void {
    if (this.failed) return;
    if (this.bytes + chunk.byteLength > ROBOTS_LIMITS.maxBytes) {
      this.failed = true;
      return;
    }
    this.bytes += chunk.byteLength;
    let text: string;
    try {
      text = this.decoder.decode(chunk, { stream: true });
    } catch {
      this.failed = true;
      return;
    }
    this.pending += text;
    this.drain(false);
  }

  /** Flushes the decoder (fatal on truncated sequences) and returns the selected rules. */
  finish(): readonly RobotsRule[] {
    if (this.failed) throw new Error("Malformed robots.txt");
    let tail: string;
    try {
      tail = this.decoder.decode();
    } catch {
      throw new Error("Malformed robots.txt");
    }
    this.pending += tail;
    this.drain(true);
    if (this.failed) throw new Error("Malformed robots.txt");
    return this.groups
      .filter((group) => group.token === "*" || group.token === this.token)
      .flatMap((group) => group.rules);
  }

  private drain(final: boolean): void {
    while (!this.failed) {
      let index = -1;
      let terminator = 0;
      for (let i = 0; i < this.pending.length; i++) {
        const char = this.pending[i];
        if (char === "\n") {
          index = i;
          terminator = 1;
          break;
        }
        if (char === "\r") {
          index = i;
          terminator = this.pending[i + 1] === "\n" ? 2 : 1;
          break;
        }
      }
      if (index === -1) {
        if (final && this.pending.length > 0) {
          const rest = this.pending;
          this.pending = "";
          this.processLine(rest);
        }
        return;
      }
      const line = this.pending.slice(0, index);
      this.pending = this.pending.slice(index + terminator);
      this.processLine(line);
    }
  }

  private processLine(raw: string): void {
    if (this.failed) return;
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(raw)) {
      this.failed = true;
      return;
    }
    // RFC 9309 ABNF: EOL = *WS [comment] NL — a raw `#` starts a line comment at any
    // position, no preceding whitespace required; `%23` stays a literal pattern octet.
    const comment = raw.indexOf("#");
    const line = (comment === -1 ? raw : raw.slice(0, comment)).trim();
    if (!line) return;
    if (line.length > ROBOTS_LIMITS.maxLineBytes) {
      this.failed = true;
      return;
    }
    const separator = line.indexOf(":");
    if (separator === -1) {
      this.failed = true;
      return;
    }
    const directive = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (directive === "user-agent") {
      this.current = { token: value.toLowerCase(), rules: [] };
      this.groups.push(this.current);
      return;
    }
    if (directive !== "allow" && directive !== "disallow") return;
    if (!value || !this.current) return;
    this.rules++;
    if (this.rules > ROBOTS_LIMITS.maxRules) {
      this.failed = true;
      return;
    }
    try {
      this.current.rules.push({ ...compilePattern(value), allow: directive === "allow" });
    } catch {
      this.failed = true;
    }
  }
}

/**
 * Pure parser over an already-decoded text: group selection and Allow/Disallow rules only.
 * The fetch path streams raw bytes through {@link RobotsIncrementalParser}; this wrapper
 * re-encodes the text so both paths share the exact same line/comment/limit logic.
 */
export function parseRobotsRules(text: string, agentToken: string): readonly RobotsRule[] {
  const parser = new RobotsIncrementalParser(agentToken);
  parser.push(new TextEncoder().encode(text));
  return parser.finish();
}

/**
 * Complete, deterministic wildcard match over the literal segments — a rolling dynamic
 * program, never a regex and never a greedy shortcut. `E[i][p]` is the maximal path position
 * at which segments `i..` can end when matching starts at path position `p`, or -1 when
 * impossible. The implicit wildcard before each segment may consume any run of octets, so
 * every occurrence of a literal is considered (KMP per segment); `$` anchors the whole
 * pattern to the end of the path; the first literal must sit at the first octet (§2.2.2).
 * Cost per rule is O(segments × (path + pattern)) with two rolling arrays, entirely
 * predictable — no backtracking, no ReDoS surface. Returns the maximal matched span, or null.
 */
export function matchLength(path: string, rule: RobotsRule): number | null {
  const segments = rule.segments;
  const length = path.length;
  let next = new Int32Array(length + 1);
  if (rule.anchored) {
    for (let position = 0; position <= length; position++)
      next[position] = position === length ? length : -1;
  } else {
    for (let position = 0; position <= length; position++) next[position] = position;
  }
  for (let index = segments.length - 1; index >= 0; index--) {
    const segment = segments[index];
    const current = new Int32Array(length + 1);
    if (segment === undefined || segment === "") {
      // Explicit wildcard segment: it may consume zero or more octets, so E[i][p] is the
      // suffix maximum of E[i+1].
      let suffixMaximum = -1;
      for (let position = length; position >= 0; position--) {
        const value = next[position] ?? -1;
        if (value !== -1 && value > suffixMaximum) suffixMaximum = value;
        current[position] = suffixMaximum;
      }
    } else if (index === 0) {
      // The first literal must sit at the first octet (RFC 9309 §2.2.2).
      current[0] = path.startsWith(segment) ? (next[segment.length] ?? -1) : -1;
    } else {
      // Occurrences of the literal via the KMP prefix function; the implicit wildcard before
      // this segment may consume any run of octets, so E[i][p] is the suffix maximum of the
      // ends reachable from each occurrence at q >= p.
      const prefixFunction = new Int32Array(segment.length);
      for (let i = 1, matched = 0; i < segment.length; i++) {
        while (matched > 0 && segment.charCodeAt(i) !== segment.charCodeAt(matched))
          matched = prefixFunction[matched - 1] ?? 0;
        if (segment.charCodeAt(i) === segment.charCodeAt(matched)) matched++;
        prefixFunction[i] = matched;
      }
      const contributions = new Int32Array(length + 1).fill(-1);
      for (let position = 0, matched = 0; position < length; position++) {
        while (matched > 0 && path.charCodeAt(position) !== segment.charCodeAt(matched))
          matched = prefixFunction[matched - 1] ?? 0;
        if (path.charCodeAt(position) === segment.charCodeAt(matched)) matched++;
        if (matched === segment.length) {
          const start = position - segment.length + 1;
          contributions[start] = next[start + segment.length] ?? -1;
          matched = prefixFunction[matched - 1] ?? 0;
        }
      }
      let suffixMaximum = -1;
      for (let position = length; position >= 0; position--) {
        const value = contributions[position] ?? -1;
        if (value !== -1 && value > suffixMaximum) suffixMaximum = value;
        current[position] = suffixMaximum;
      }
    }
    next = current;
  }
  const matched = next[0] ?? -1;
  return matched === -1 ? null : matched;
}

/** Longest match wins; on equal matched spans Allow wins. Never throws; the path length and
 * the total matching work are bounded BEFORE matching: any candidate beyond the limits is
 * blocked (fail-closed, deterministic), never crawled. */
export function robotsAllows(path: string, rules: readonly RobotsRule[]): boolean {
  let target: string;
  try {
    target = encodeNonAsciiOctets(decodePercentOctetsForRobots(path === "" ? "/" : path));
  } catch {
    return false; // unencodable path: fail closed, never crawled
  }
  if (target.length > ROBOTS_LIMITS.maxPathBytes) return false;
  let work = 0;
  for (const rule of rules)
    for (const segment of rule.segments) work += target.length + 1 + (segment?.length ?? 0);
  if (work > ROBOTS_LIMITS.maxMatchWork) return false;
  let best: { length: number; allow: boolean } | undefined;
  for (const rule of rules) {
    const length = matchLength(target, rule);
    if (
      length !== null &&
      (best === undefined || length > best.length || (length === best.length && rule.allow))
    )
      best = { length, allow: rule.allow };
  }
  return best?.allow !== false;
}

export interface FetchRobotsDependencies {
  transport: SecureHttpTransport;
  /** Canonical scan origin; the robots URL is derived as https://origin/robots.txt. */
  origin: string;
  userAgent: string;
  signal: AbortSignal;
}

/** Additive per-request extensions read by the transport engine; the published contract is untouched. */
interface CappedRobotsRequest extends SecureHttpRequest {
  maxResponseBytes?: number;
  onChunk?: (chunk: Uint8Array) => void;
}

/**
 * One fetch per origin through the same secure transport session, so request, bytes and time
 * consume the scan budgets. The request carries the additive 500 KiB cap: a larger
 * Content-Length is rejected before reading the body and a chunked body stops at the first
 * chunk past the cap, with the transport closing the connection safely. The body is parsed
 * incrementally per chunk (fatal UTF-8 decoder, line by line) and never retained; a transport
 * without the additive hook falls back to the bounded whole-body parse. 404/410 allow the
 * scan; 401/403/429 block it prudently without retry; 5xx, timeout, TLS/DNS, redirect blocks,
 * oversized or malformed files fail closed with a sanitized technical reason. The file
 * content, its hash and its URL are never retained beyond this call.
 */
export async function fetchRobotsPolicy(deps: FetchRobotsDependencies): Promise<RobotsPolicy> {
  const url = new URL("/robots.txt", deps.origin);
  const token = userAgentToken(deps.userAgent);
  const parser = new RobotsIncrementalParser(token);
  let rules: readonly RobotsRule[] | undefined;
  let streamed = false;
  let tooLarge = false;
  let malformed = false;
  let statusCode: number | undefined;
  try {
    await deps.transport.request({
      url: SecureHttpUrl.parse(url.href),
      method: "GET",
      signal: deps.signal,
      allowRedirect: (target) => new URL(target.href).origin === new URL(deps.origin).origin,
      consumeDocument: (document) => {
        statusCode = document.statusCode;
        if (document.bytesRead > ROBOTS_LIMITS.maxBytes) {
          tooLarge = true;
          return undefined;
        }
        if (
          document.contentType !== null &&
          document.contentType !== undefined &&
          document.contentType !== "text/plain"
        ) {
          malformed = true;
          return undefined;
        }
        if (streamed) {
          try {
            rules = parser.finish();
          } catch {
            malformed = true;
          }
        } else if (document.body !== null) {
          // Transport without the additive streaming hook: bounded fallback parse.
          try {
            const text = new TextDecoder("utf-8", { fatal: true }).decode(document.body);
            rules = parseRobotsRules(text, token);
          } catch {
            malformed = true;
          }
        }
        return undefined;
      },
      onChunk: (chunk) => {
        streamed = true;
        parser.push(chunk);
      },
      maxResponseBytes: ROBOTS_LIMITS.maxBytes,
    } as CappedRobotsRequest);
  } catch (error) {
    const code = error instanceof SecureTransportError ? error.code : "network_error";
    if (tooLarge || code === "response_too_large")
      return { status: "error", reason: "robots_too_large" };
    if (code === "timeout" || code === "cancelled")
      return { status: "error", reason: "robots_timeout" };
    if (
      code === "redirect_policy_blocked" ||
      code === "redirect_limit" ||
      code === "unsafe_redirect"
    )
      return { status: "error", reason: "robots_redirect_blocked" };
    return { status: "error", reason: "robots_tls_dns" };
  }
  if (tooLarge) return { status: "error", reason: "robots_too_large" };
  if (malformed) return { status: "error", reason: "robots_malformed" };
  if (statusCode === 404 || statusCode === 410) return { status: "allowed", rules: [] };
  if (statusCode === 401) return { status: "blocked", reason: "robots_http_401" };
  if (statusCode === 403) return { status: "blocked", reason: "robots_http_403" };
  if (statusCode === 429) return { status: "blocked", reason: "robots_http_429" };
  if (statusCode !== undefined && statusCode >= 500)
    return { status: "error", reason: "robots_http_5xx" };
  if (statusCode !== undefined && statusCode >= 300)
    return { status: "error", reason: "robots_malformed" };
  if (rules === undefined)
    // A 2xx response without a buffered body (e.g. empty file) carries no rules.
    return { status: "allowed", rules: [] };
  return { status: "allowed", rules };
}
