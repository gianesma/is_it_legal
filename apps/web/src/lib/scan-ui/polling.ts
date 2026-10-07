export interface PollSchedule {
  readonly maxAttempts: number;
  readonly initialDelayMs: number;
  readonly maxDelayMs: number;
}

export const DEFAULT_POLL_SCHEDULE: PollSchedule = Object.freeze({
  maxAttempts: 32,
  initialDelayMs: 800,
  maxDelayMs: 5000,
});

/** Total polling budget: with the default schedule this reaches about 120 seconds. */
export const DEFAULT_POLL_BUDGET_MS = 120_000;

/**
 * The wait that follows a completed payment, and it is a different wait from the scan's.
 *
 * Nothing the browser saw completed anything: the only thing that unlocks a report is a signed
 * notification the server verified and matched to a stored attempt, so all this page can do is ask
 * its own server, every two seconds, whether that has happened yet. A flat two seconds — not a
 * backoff — because the ordinary case is a few seconds and the person is watching; a short minute
 * in total, because a longer spin is worse than a sentence that says the unlock is taking longer
 * and offers a control to ask again.
 */
export const ENTITLEMENT_POLL_SCHEDULE: PollSchedule = Object.freeze({
  maxAttempts: 30,
  initialDelayMs: 2000,
  maxDelayMs: 2000,
});

export const ENTITLEMENT_POLL_BUDGET_MS = 60_000;

/** Bounded exponential backoff: 800, 1600, 3200, then capped at 5000 ms. */
export function nextPollDelayMs(
  attempt: number,
  schedule: PollSchedule = DEFAULT_POLL_SCHEDULE,
): number {
  return Math.min(schedule.initialDelayMs * 2 ** (attempt - 1), schedule.maxDelayMs);
}

export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(new DOMException("Aborted", "AbortError"));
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

export type WatchOutcome<T> =
  | { kind: "terminal"; resource: T }
  | { kind: "not_found" }
  | { kind: "timeout" }
  | { kind: "cancelled" }
  | { kind: "error" };

/** Bounded poll loop: stops on terminal state, budget timeout, cancellation or a vanished resource. */
export async function watchScan<T>(
  poll: (signal: AbortSignal) => Promise<T | null>,
  isTerminal: (resource: T) => boolean,
  options: {
    signal: AbortSignal;
    schedule?: PollSchedule;
    budgetMs?: number;
    now?: () => number;
    onUpdate?: (resource: T) => void;
  },
): Promise<WatchOutcome<T>> {
  const schedule = options.schedule ?? DEFAULT_POLL_SCHEDULE;
  const budgetMs = options.budgetMs ?? DEFAULT_POLL_BUDGET_MS;
  const now = options.now ?? (() => Date.now());
  const startedAt = now();
  for (let attempt = 1; attempt <= schedule.maxAttempts; attempt++) {
    if (options.signal.aborted) return { kind: "cancelled" };
    let resource: T | null;
    try {
      resource = await poll(options.signal);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError")
        return { kind: "cancelled" };
      return { kind: "error" };
    }
    if (options.signal.aborted) return { kind: "cancelled" };
    if (resource === null) return { kind: "not_found" };
    options.onUpdate?.(resource);
    if (isTerminal(resource)) return { kind: "terminal", resource };
    if (attempt === schedule.maxAttempts) return { kind: "timeout" };
    const delay = Math.min(
      nextPollDelayMs(attempt, schedule),
      Math.max(0, budgetMs - (now() - startedAt)),
    );
    if (delay === 0) return { kind: "timeout" };
    try {
      await sleep(delay, options.signal);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError")
        return { kind: "cancelled" };
      return { kind: "error" };
    }
  }
  return { kind: "timeout" };
}
