import { createTransport } from "./engine.js";
import { nativeIo } from "./native.js";
import type { SecureHttpTransport } from "./contracts.js";

export * from "./contracts.js";
export { createTransportEvidenceCollector } from "./collector.js";

/** Create exactly one session per scan. No options can relax the security policy. */
export function createSecureHttpTransport(): SecureHttpTransport {
  return createTransport(nativeIo);
}
