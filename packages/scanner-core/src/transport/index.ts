import { createTransport } from "./engine.js";
import type { TransportOptions } from "./engine.js";
import { nativeIo } from "./native.js";
import type { SecureHttpTransport } from "./contracts.js";
import { DEFAULT_SCAN_LIMITS } from "../security.js";
import type { ScanLimits } from "../security.js";

export * from "./contracts.js";
export { createTransportEvidenceCollector } from "./collector.js";
// Types only, for tests and trusted composition: a replacement must still be a full
// SecureHttpTransport, and every policy check in the engine remains mandatory.
export type { NetworkIo, PinnedConnection, WireResponse } from "./ports.js";
// Trusted composition seam with a custom IO: the engine still enforces every DNS, IP, peer,
// redirect and budget check on any IO, so this export cannot relax the security policy.
export { createTransport } from "./engine.js";
// Per-origin pacing for one scan session (injected clock/sleep, AbortSignal-cancellable).
export { createOriginPacer } from "../pacing.js";
export type { OriginPacer, OriginPacerOptions } from "../pacing.js";

/** Create exactly one session per scan. No options can relax the security policy:
 * optional limits are validated as narrowing-only by narrowScanLimits, and the optional
 * User-Agent is the validated application identifier (never a browser impersonation). */
export function createSecureHttpTransport(
  limits?: ScanLimits,
  options?: TransportOptions,
): SecureHttpTransport {
  return createTransport(nativeIo, limits ?? DEFAULT_SCAN_LIMITS, options);
}
