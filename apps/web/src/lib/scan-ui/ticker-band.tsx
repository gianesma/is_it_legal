"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  REDUCED_MOTION_QUERY,
  advanceTickerOffset,
  tickerActionLabel,
  tickerShouldRun,
  tickerStatusLabel,
  tickerTransform,
} from "./ticker";

/**
 * One `requestAnimationFrame` loop, one explicit state.
 *
 * The band is a duplicated row of items moved by `transform`; the travelled distance is wrapped
 * modulo the measured width of the FIRST copy, so the seam always lands on identical content and
 * the loop never shows a gap. Everything that can stop the band is handled here rather than in
 * CSS: the toggle (a real state change, so focus on the button cannot freeze the band), the tab
 * becoming hidden (frames stop, the clock is rebased on return instead of jumping) and a resize
 * (the copy is re-measured by a ResizeObserver, never by a layout read per frame).
 *
 * One copy must be at least as wide as the viewport, otherwise the moment the seam reaches the
 * right edge leaves an empty strip. The item list is therefore repeated inside the copy until it
 * covers the viewport; the repetitions are decorative and hidden from assistive technology, so a
 * screen reader still reads each item exactly once.
 *
 * Reduced motion is honoured as a STARTING state, not as a cage: the band starts stopped, the
 * toggle offers "Avvia animazione" and the user's explicit choice always wins.
 */

function subscribeReducedMotion(onChange: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
  const query = window.matchMedia(REDUCED_MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function reducedMotionSnapshot(): boolean {
  return typeof window.matchMedia === "function"
    ? window.matchMedia(REDUCED_MOTION_QUERY).matches
    : false;
}

/** Server and first-hydration render: no system preference is knowable, so nothing is stopped. */
function reducedMotionServerSnapshot(): boolean {
  return false;
}

export function Ticker({
  items,
  className = "",
}: {
  items: readonly string[];
  className?: string;
}) {
  const prefersReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    reducedMotionSnapshot,
    reducedMotionServerSnapshot,
  );
  const [override, setOverride] = useState<boolean | null>(null);
  const [repeat, setRepeat] = useState(1);
  const running = tickerShouldRun(override, prefersReducedMotion);
  const viewportRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLSpanElement>(null);
  const copyWidthRef = useRef(0);
  const repeatRef = useRef(1);
  const offsetRef = useRef(0);

  // Measure the first copy (not the pair): half of the duplicated track is exactly one loop.
  // The item list is repeated until one copy covers the viewport, so no offset can expose a gap.
  useEffect(() => {
    const copy = copyRef.current;
    if (!copy) return;
    repeatRef.current = repeat;
    const measure = () => {
      const width = copy.getBoundingClientRect().width;
      if (!(width > 0)) return;
      const natural = width / repeatRef.current;
      const needed = Math.max(1, Math.ceil(window.innerWidth / natural));
      if (needed !== repeatRef.current) {
        setRepeat(needed);
        return;
      }
      copyWidthRef.current = width;
    };
    measure();
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver === "function") {
      observer = new ResizeObserver(measure);
      observer.observe(copy);
    }
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [repeat]);

  useEffect(() => {
    const track = trackRef.current;
    if (!running || !track) return;
    let frame = 0;
    let previous: number | null = null;
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      // Frames stop while the tab is hidden; on return the clock is rebased instead of
      // replaying the whole absence in one jump, so the band restarts smoothly.
      if (previous === null || document.visibilityState !== "visible") {
        previous = now;
        return;
      }
      const elapsed = now - previous;
      previous = now;
      offsetRef.current = advanceTickerOffset(offsetRef.current, elapsed, copyWidthRef.current);
      track.style.transform = tickerTransform(offsetRef.current);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [running]);

  // A band that is stopped keeps its travelled position: no layout shift, no snap to zero.
  const toggle = useCallback(() => {
    setOverride((current) => !tickerShouldRun(current, prefersReducedMotion));
  }, [prefersReducedMotion]);

  return (
    <div className={`nb-dark nb-marquee ${className}`.trim()} ref={viewportRef}>
      <div className="nb-marquee-track" ref={trackRef} data-running={running}>
        {[0, 1].map((copy) => (
          <span
            key={copy}
            className="nb-marquee-copy"
            ref={copy === 0 ? copyRef : undefined}
            aria-hidden={copy === 1 ? true : undefined}
          >
            {Array.from({ length: repeat }, (_, set) =>
              items.map((item) => (
                <span
                  key={`${set}-${item}`}
                  className="nb-marquee-item"
                  aria-hidden={set > 0 ? true : undefined}
                >
                  ✳ {item}
                </span>
              )),
            )}
          </span>
        ))}
      </div>
      <button type="button" className="nb-motion-button" aria-pressed={running} onClick={toggle}>
        {tickerActionLabel(running)}
      </button>
      <p className="sr-only" role="status" aria-live="polite">
        {tickerStatusLabel(running)}
      </p>
    </div>
  );
}
