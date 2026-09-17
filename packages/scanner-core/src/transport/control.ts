import { isIP } from "node:net";
import { SecureTransportError } from "./contracts.js";

/** Socket peers may express IPv4 as mapped IPv6; DNS policy still rejects mapped answers. */
function normalizedIp(address: string): string {
  const lower = address.toLowerCase();
  if (lower.startsWith("::ffff:") && isIP(lower.slice(7)) === 4) return lower.slice(7);
  if (isIP(lower) === 6) return new URL(`http://[${lower}]/`).hostname;
  return lower;
}

export function assertRemoteAddress(selected: string, actual: string | undefined): void {
  if (!actual || !isIP(actual) || normalizedIp(selected) !== normalizedIp(actual))
    throw new SecureTransportError("unexpected_remote_address");
}

export function checkAborted(signal: AbortSignal): void {
  if (signal.aborted)
    throw signal.reason instanceof SecureTransportError
      ? signal.reason
      : new SecureTransportError("cancelled");
}

/** Wall-clock timeout includes DNS, TCP, TLS, headers and the entire body (not inactivity only). */
export async function withDeadline<T>(
  parent: AbortSignal | undefined,
  timeoutMs: number,
  operation: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  if (parent?.aborted) throw new SecureTransportError("cancelled");
  if (timeoutMs <= 0) throw new SecureTransportError("timeout");
  const controller = new AbortController();
  const cancel = () => controller.abort(new SecureTransportError("cancelled"));
  const timer = setTimeout(
    () => controller.abort(new SecureTransportError("timeout")),
    Math.max(0, timeoutMs),
  );
  let rejectAbort: (() => void) | undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    rejectAbort = () => reject(controller.signal.reason);
    controller.signal.addEventListener("abort", rejectAbort, { once: true });
  });
  parent?.addEventListener("abort", cancel, { once: true });
  if (parent?.aborted) cancel();
  try {
    return await Promise.race([
      Promise.resolve().then(() => {
        checkAborted(controller.signal);
        return operation(controller.signal);
      }),
      aborted,
    ]);
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", cancel);
    if (rejectAbort) controller.signal.removeEventListener("abort", rejectAbort);
  }
}
