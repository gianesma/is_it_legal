/**
 * Movement contract of the homepage ticker, kept as pure functions so the runtime behaviour is
 * assertable without a browser: the component only owns the refs and the frame loop.
 *
 * The band is moved by JS (transform written per frame), never by a CSS animation, for three
 * concrete reasons found in the previous implementation:
 *  - `@media (prefers-reduced-motion: reduce) { * { animation: none !important } }` removed the
 *    animation globally, so on such systems the band never moved and there was no way to start it;
 *  - `.nb-marquee:focus-within > div { animation-play-state: paused }` matched the container's own
 *    toggle button, so after the first click the band stayed frozen even when the inline style was
 *    cleared ("Riprendi animazione" did nothing);
 *  - a stylesheet `animation-play-state` cannot be released by React clearing an inline value.
 * Driving the transform from a single `requestAnimationFrame` loop keeps pause/resume, tab
 * visibility and resize under one explicit, testable state.
 */

/** Readable, constant speed: a full item every few seconds, never a lurch. */
export const TICKER_SPEED_PX_PER_SECOND = 60;

/** Items shown before the copy, so the band is never empty and the loop has a seam to hide. */
export const TICKER_MIN_ITEMS = 4;

export const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * The single source of truth of the toggle. `override` is the user's explicit choice (null
 * until they touch the button): reduced motion starts the band stopped, any other system starts
 * it moving, and an explicit choice always wins afterwards.
 */
export function tickerShouldRun(override: boolean | null, prefersReducedMotion: boolean): boolean {
  return override ?? !prefersReducedMotion;
}

/** Visible and accessible label of the toggle: exactly the action it performs next. */
export function tickerActionLabel(running: boolean): string {
  return running ? "Pausa animazione" : "Avvia animazione";
}

/** Announced state, so the toggle is never read as a bare "pressed". */
export function tickerStatusLabel(running: boolean): string {
  return running ? "Scorrimento automatico attivo" : "Scorrimento automatico in pausa";
}

/**
 * Advance the travelled distance by a real elapsed time. The distance is wrapped modulo one
 * copy so the seam of the duplicated content is always the visible boundary: the loop is
 * continuous and cannot drift or leave an empty gap. A non-positive copy width (unmeasured or
 * hidden band) or a negative delta (clock going backwards) leaves the offset untouched.
 */
export function advanceTickerOffset(
  offset: number,
  elapsedMs: number,
  copyWidth: number,
  speed = TICKER_SPEED_PX_PER_SECOND,
): number {
  if (!(copyWidth > 0) || !(elapsedMs > 0)) return offset >= 0 ? offset : 0;
  const next = offset + (elapsedMs / 1000) * speed;
  return ((next % copyWidth) + copyWidth) % copyWidth;
}

/** The inline transform for a travelled distance: whole pixels, no sub-pixel shimmer. */
export function tickerTransform(offset: number): string {
  return `translate3d(${-Math.round(offset)}px, 0, 0)`;
}
