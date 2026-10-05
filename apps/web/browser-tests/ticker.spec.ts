import { test, expect } from "@playwright/test";
import type { Page } from "@playwright/test";
import { join } from "node:path";
import { tmpdir } from "node:os";

/**
 * The homepage ticker, observed as it really moves: two distinct instants are compared, so a
 * band that only looks animated (CSS keyframes, a paused animation, a frozen transform) fails.
 * Pause, resume, keyboard focus and the reduced-motion starting state are all covered here.
 */

const SPEED_PX_PER_SECOND = 60;

function pixels(transform: string): number {
  const match = /translate3d\((-?[\d.]+)px/.exec(transform);
  if (!match) throw new Error(`Not a ticker transform: ${transform}`);
  return Number(match[1]);
}

async function readTransform(page: Page): Promise<string> {
  return page.evaluate(
    () => (document.querySelector(".nb-marquee-track") as HTMLElement).style.transform,
  );
}

test("scrolls on its own at a readable constant speed with a seamless copy", async ({ page }) => {
  await page.goto("/");
  const track = page.locator(".nb-marquee-track");
  await expect(track).toHaveAttribute("data-running", "true");
  await expect(page.getByRole("button", { name: "Pausa animazione" })).toBeVisible();

  // The copy grows to cover the viewport as soon as the first measurement lands.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.querySelector(".nb-marquee-copy")!.getBoundingClientRect().width >=
          document.documentElement.clientWidth,
      ),
    )
    .toBe(true);
  const geometry = await page.evaluate(() => {
    const copies = [...document.querySelectorAll<HTMLElement>(".nb-marquee-copy")];
    const first = copies[0]!.getBoundingClientRect();
    const second = copies[1]!.getBoundingClientRect();
    return {
      copies: copies.length,
      copyWidth: first.width,
      gap: second.left - first.left,
      viewport: document.documentElement.clientWidth,
    };
  });
  expect(geometry.copies).toBe(2);
  // The loop seam lands on identical content and a copy covers the viewport: no empty gap.
  expect(geometry.gap).toBeCloseTo(geometry.copyWidth, 0);
  expect(geometry.copyWidth).toBeGreaterThanOrEqual(geometry.viewport);

  const before = pixels(await readTransform(page));
  await page.waitForTimeout(900);
  const after = pixels(await readTransform(page));
  const travelled = before - after;
  expect(travelled).toBeGreaterThan(0);
  const expected = (0.9 * SPEED_PX_PER_SECOND * 1) as number;
  expect(travelled).toBeGreaterThan(expected * 0.5);
  expect(travelled).toBeLessThan(expected * 1.8);
});

test("pause stops the band, resume restarts it from the same position while focused", async ({
  page,
}) => {
  await page.goto("/");
  const pause = page.getByRole("button", { name: "Pausa animazione" });
  await page.waitForTimeout(400);
  await pause.click();
  await expect(page.getByRole("button", { name: "Avvia animazione" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await expect(page.locator(".nb-marquee-track")).toHaveAttribute("data-running", "false");
  await expect(page.getByText("Scorrimento automatico in pausa")).toBeAttached();
  const stopped = await readTransform(page);
  await page.waitForTimeout(700);
  expect(await readTransform(page)).toBe(stopped);
  // The band keeps its position: pausing is not a jump back to the start.
  expect(stopped).not.toBe("translate3d(0px, 0, 0)");

  await page.getByRole("button", { name: "Avvia animazione" }).click();
  // The bug that froze the band was focus on the toggle: it must keep moving while focused.
  await expect(page.locator(".nb-motion-button")).toBeFocused();
  await expect(page.locator(".nb-marquee-track")).toHaveAttribute("data-running", "true");
  const restarted = await readTransform(page);
  await page.waitForTimeout(600);
  const moved = await readTransform(page);
  expect(moved).not.toBe(restarted);
  expect(pixels(restarted) - pixels(moved)).toBeGreaterThan(0);
});

test("reduced motion starts the ticker stopped and the user can explicitly start it", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const start = page.getByRole("button", { name: "Avvia animazione" });
  await expect(start).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator(".nb-marquee-track")).toHaveAttribute("data-running", "false");
  await expect(page.getByText("Scorrimento automatico in pausa")).toBeAttached();
  const still = await readTransform(page);
  await page.waitForTimeout(500);
  expect(await readTransform(page)).toBe(still);
  await start.click();
  await expect(page.getByRole("button", { name: "Pausa animazione" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.waitForTimeout(600);
  expect(await readTransform(page)).not.toBe(still);
});

test("homepage and ticker hold every checked width without overflow", async ({ page }) => {
  await page.goto("/");
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const band = await page.evaluate(() => {
      const marquee = document.querySelector(".nb-marquee")!.getBoundingClientRect();
      const copy = document.querySelector(".nb-marquee-copy")!.getBoundingClientRect();
      return { width: marquee.width, copy: copy.width };
    });
    expect(band.width).toBeLessThanOrEqual(width);
    // Whatever the width, one copy still covers the visible band: the loop has no gap.
    expect(band.copy).toBeGreaterThanOrEqual(band.width);
    await page.screenshot({
      path: join(tmpdir(), `site-compliance-home-${width}.png`),
      fullPage: false,
    });
    await page.locator(".nb-marquee").scrollIntoViewIfNeeded();
    await page.screenshot({
      path: join(tmpdir(), `site-compliance-ticker-${width}.png`),
      fullPage: false,
    });
  }
});

test("ticker state changes never shift the layout", async ({ page }) => {
  await page.goto("/");
  // Document-relative position: scrolling the toggle into view must not read as a layout shift.
  const box = () =>
    page.evaluate(() => {
      const band = document.querySelector(".nb-marquee")!.getBoundingClientRect();
      return { y: band.top + window.scrollY, height: band.height };
    });
  const running = await box();
  await page.getByRole("button", { name: "Pausa animazione" }).click();
  const paused = await box();
  await page.getByRole("button", { name: "Avvia animazione" }).click();
  const resumed = await box();
  for (const state of [paused, resumed]) {
    expect(state.height).toBe(running.height);
    expect(state.y).toBe(running.y);
  }
});
