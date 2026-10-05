import { describe, expect, it } from "vitest";
import {
  TICKER_SPEED_PX_PER_SECOND,
  advanceTickerOffset,
  tickerActionLabel,
  tickerShouldRun,
  tickerStatusLabel,
  tickerTransform,
} from "./ticker";

/**
 * Movement contract of the homepage ticker: pure functions, no DOM. The browser test proves the
 * real band moves; these tests pin the rules that make the movement continuous, readable and
 * releasable — the three things the previous CSS animation could not do.
 */
describe("ticker movement contract", () => {
  it("starts moving without reduced motion, stopped with it, and always honours the explicit choice", () => {
    expect(tickerShouldRun(null, false)).toBe(true);
    expect(tickerShouldRun(null, true)).toBe(false);
    // Reduced motion is a starting state, not a cage: the user can start the band.
    expect(tickerShouldRun(true, true)).toBe(true);
    // An explicit pause wins everywhere, including on systems without the preference.
    expect(tickerShouldRun(false, false)).toBe(false);
    expect(tickerShouldRun(true, false)).toBe(true);
    expect(tickerShouldRun(false, true)).toBe(false);
  });

  it("labels the toggle with the action it performs next", () => {
    expect(tickerActionLabel(true)).toBe("Pausa animazione");
    expect(tickerActionLabel(false)).toBe("Avvia animazione");
    expect(tickerStatusLabel(true)).toBe("Scorrimento automatico attivo");
    expect(tickerStatusLabel(false)).toBe("Scorrimento automatico in pausa");
  });

  it("advances by the real elapsed time at a constant speed", () => {
    expect(advanceTickerOffset(0, 1000, 5000)).toBe(TICKER_SPEED_PX_PER_SECOND);
    expect(advanceTickerOffset(0, 500, 5000)).toBe(TICKER_SPEED_PX_PER_SECOND / 2);
    expect(advanceTickerOffset(120, 100, 5000)).toBeCloseTo(126, 5);
  });

  it("wraps modulo one copy so the seam is always identical content and no gap can appear", () => {
    expect(advanceTickerOffset(0, 100_000, 5000)).toBeCloseTo(1000, 5);
    expect(advanceTickerOffset(4990, 1000, 5000)).toBeCloseTo(4990 + 60 - 5000, 5);
    expect(advanceTickerOffset(2500, 0, 5000)).toBe(2500);
  });

  it("never moves without a measured copy or with a non-monotonic clock", () => {
    expect(advanceTickerOffset(300, 500, 0)).toBe(300);
    expect(advanceTickerOffset(300, 500, Number.NaN)).toBe(300);
    expect(advanceTickerOffset(300, -40, 5000)).toBe(300);
    // A negative offset from an unmetered start is clamped, never rendered as a jump.
    expect(advanceTickerOffset(-5, 0, 0)).toBe(0);
  });

  it("renders whole pixels in a composited transform", () => {
    expect(tickerTransform(0)).toBe("translate3d(0px, 0, 0)");
    expect(tickerTransform(123.6)).toBe("translate3d(-124px, 0, 0)");
  });
});
