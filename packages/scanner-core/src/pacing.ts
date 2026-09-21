/** Per-origin pacing for one scan session. No distributed coordination between workers yet:
 * each worker paces its own requests; cross-worker politeness remains an infrastructure
 * concern documented as a later limitation. */
export interface OriginPacerOptions {
  minIntervalMs: number;
  /** Injected clock and sleep keep tests offline and the wait cancellable. */
  clock?: () => number;
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

export interface OriginPacer {
  /** Waits until the minimum interval to this origin elapsed; aborts with the signal. */
  wait(origin: string, signal: AbortSignal): Promise<void>;
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

export function createOriginPacer(options: OriginPacerOptions): OriginPacer {
  if (!Number.isInteger(options.minIntervalMs) || options.minIntervalMs < 0)
    throw new Error("Invalid pacing interval");
  const clock = options.clock ?? Date.now;
  const sleep = options.sleep ?? defaultSleep;
  const lastRequest = new Map<string, number>();
  return {
    async wait(origin, signal) {
      if (options.minIntervalMs === 0) return;
      const previous = lastRequest.get(origin);
      const now = clock();
      if (previous !== undefined) {
        const remaining = previous + options.minIntervalMs - now;
        if (remaining > 0) await sleep(remaining, signal);
      }
      lastRequest.set(origin, clock());
    },
  };
}
