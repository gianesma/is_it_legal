// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Ticker } from "./ticker-band";
import { REDUCED_MOTION_QUERY } from "./ticker";

/**
 * The homepage ticker, driven deterministically: frames and the measured copy width are supplied
 * by the test, so "it moves", "pause really stops it" and "reduced motion starts it stopped but
 * the user can start it" are asserted on the real component — not inferred from CSS keyframes.
 */

const ITEM_WIDTH = 100;
let frames = new Map<number, FrameRequestCallback>();
let handle = 0;
let innerWidthSpy: { mockReturnValue: (value: number) => unknown };
let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

function flushFrame(time: number) {
  const pending = [...frames.entries()];
  for (const [id, callback] of pending) {
    frames.delete(id);
    callback(time);
  }
}

function stubMatchMedia(reduced: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === REDUCED_MOTION_QUERY ? reduced : false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}

function track() {
  return container.querySelector<HTMLElement>(".nb-marquee-track")!;
}

function toggle() {
  const found = container.querySelector<HTMLButtonElement>(".nb-motion-button")!;
  if (!found) throw new Error("Ticker toggle missing");
  return found;
}

async function mount() {
  await act(async () => {
    root.render(<Ticker items={["uno", "due", "tre", "quattro"]} />);
  });
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  frames = new Map();
  handle = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    handle += 1;
    frames.set(handle, callback);
    return handle;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.delete(id);
  });
  // A copy is exactly as wide as the items it holds, so the "no gap" rule is measurable.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    const width = this.classList.contains("nb-marquee-copy")
      ? this.querySelectorAll(".nb-marquee-item").length * ITEM_WIDTH
      : 0;
    return {
      width,
      height: width > 0 ? 40 : 0,
      top: 0,
      left: 0,
      right: width,
      bottom: width > 0 ? 40 : 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;
  });
  innerWidthSpy = vi.spyOn(window, "innerWidth", "get").mockReturnValue(4 * ITEM_WIDTH);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("homepage ticker", () => {
  it("scrolls on its own and duplicates the content for a seamless loop", async () => {
    stubMatchMedia(false);
    await mount();
    // Both copies exist and the second is decorative: the seam always shows identical items.
    expect(container.querySelectorAll(".nb-marquee-copy")).toHaveLength(2);
    expect(container.querySelectorAll(".nb-marquee-copy")[1]!.getAttribute("aria-hidden")).toBe(
      "true",
    );
    expect(toggle().textContent).toBe("Pausa animazione");
    expect(toggle().getAttribute("aria-pressed")).toBe("true");
    expect(track().dataset.running).toBe("true");
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "Scorrimento automatico attivo",
    );
    await act(async () => {
      flushFrame(0);
    });
    expect(track().style.transform).toBe("");
    await act(async () => {
      flushFrame(500);
    });
    expect(track().style.transform).toBe("translate3d(-30px, 0, 0)");
    await act(async () => {
      flushFrame(1500);
    });
    expect(track().style.transform).toBe("translate3d(-90px, 0, 0)");
  });

  it("repeats the items until one copy covers the viewport, hiding the duplicates from readers", async () => {
    // A 1000px viewport against a 400px item set: one copy must grow to three repetitions.
    innerWidthSpy.mockReturnValue(1000);
    stubMatchMedia(false);
    await mount();
    const copies = container.querySelectorAll(".nb-marquee-copy");
    expect(copies[0]!.querySelectorAll(".nb-marquee-item")).toHaveLength(12);
    // The seam still lands on identical content and no offset can expose an empty strip.
    expect(copies[1]!.querySelectorAll(".nb-marquee-item")).toHaveLength(12);
    expect(12 * ITEM_WIDTH).toBeGreaterThanOrEqual(1000);
    // Each item is announced exactly once: the decorative repetitions are hidden.
    const announced = [...container.querySelectorAll(".nb-marquee-item")].filter(
      (node) => node.closest('[aria-hidden="true"]') === null,
    );
    expect(announced.map((node) => node.textContent)).toEqual([
      "✳ uno",
      "✳ due",
      "✳ tre",
      "✳ quattro",
    ]);
    await act(async () => {
      flushFrame(0);
      flushFrame(1000);
    });
    // The loop is measured on the whole copy: after 60px the band has moved, never jumped.
    expect(track().style.transform).toBe("translate3d(-60px, 0, 0)");
  });

  it("pause really stops the movement and resume keeps the travelled position", async () => {
    stubMatchMedia(false);
    await mount();
    await act(async () => {
      flushFrame(0);
      flushFrame(500);
    });
    expect(track().style.transform).toBe("translate3d(-30px, 0, 0)");
    await act(async () => {
      toggle().click();
    });
    expect(toggle().textContent).toBe("Avvia animazione");
    expect(toggle().getAttribute("aria-pressed")).toBe("false");
    expect(track().dataset.running).toBe("false");
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "Scorrimento automatico in pausa",
    );
    // No frame is pending after the pause: time passing cannot advance the band.
    expect(frames.size).toBe(0);
    await act(async () => {
      flushFrame(60_000);
    });
    expect(track().style.transform).toBe("translate3d(-30px, 0, 0)");
    await act(async () => {
      toggle().click();
    });
    expect(toggle().textContent).toBe("Pausa animazione");
    // Resuming restarts the clock instead of replaying the paused time.
    await act(async () => {
      flushFrame(60_000);
      flushFrame(60_500);
    });
    expect(track().style.transform).toBe("translate3d(-60px, 0, 0)");
  });

  it("starts stopped with reduced motion but can be started by the user", async () => {
    stubMatchMedia(true);
    await mount();
    expect(toggle().textContent).toBe("Avvia animazione");
    expect(toggle().getAttribute("aria-pressed")).toBe("false");
    expect(track().dataset.running).toBe("false");
    expect(frames.size).toBe(0);
    await act(async () => {
      toggle().click();
    });
    expect(toggle().textContent).toBe("Pausa animazione");
    expect(track().dataset.running).toBe("true");
    await act(async () => {
      flushFrame(0);
      flushFrame(1000);
    });
    expect(track().style.transform).toBe("translate3d(-60px, 0, 0)");
  });
});
