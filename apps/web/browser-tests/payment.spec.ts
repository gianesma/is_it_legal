import { test, expect } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { FUNNEL_NOTICES } from "../src/lib/scan-ui/funnel";
import {
  LOCKED_REPORT,
  REPORT_ONLY,
  checkoutPath,
  claimPath,
  reportPath,
  scanPath,
  status,
  terminal,
} from "./scan-fixture";

/**
 * The payment, in a real browser, against a checkout library this repository wrote.
 *
 * This is the one place where the parts that only exist together can be observed together: the
 * page's own state machine, the browser's Content Security Policy, the script the provider's module
 * injects, and the wait that follows a payment. Nothing here reaches the network — the library's
 * CDN request is fulfilled by the stand-in below, every other off-origin request is refused, and
 * the server is the development one the config starts.
 *
 * What the stand-in is *not* is a payment: it records what it was asked to open and lets the test
 * emit the events the provider would emit. That is enough for the two claims that matter most and
 * that no unit test can make — that the library is loaded only after a press, and that a completed
 * payment unlocks nothing on its own. The entitlement is granted by `state.commercial`, which is
 * this suite's stand-in for the server's own answer, and by nothing the fake can say.
 */

const ORIGIN = "http://127.0.0.1:3100";
const PADDLE_SCRIPT = "https://cdn.paddle.com/paddle/v2/paddle.js";
const TRANSACTION_ID = `txn_${"0123456789abcdefghijklmnop"}`;
const CLIENT_TOKEN = `test_${"e".repeat(27)}`;

/**
 * The provider's library as this suite needs it: the four things the real one does that the page
 * depends on. `Environment.set` is recorded too, because "the environment is set explicitly before
 * initialization" is a claim about the order of two calls.
 */
const FAKE_LIBRARY = `(() => {
  const state = { environment: null, initialized: 0, options: null, opens: [], closed: 0 };
  let notify = null;
  window.__fakePaddle = state;
  window.__fakePaddleEmit = (event) => { if (notify !== null) notify(event); };
  window.PaddleBillingV1 = {
    Environment: { set: (value) => { state.environment = value; } },
    Initialize: (options) => {
      state.initialized += 1;
      notify = options.eventCallback;
      state.options = {
        token: options.token,
        checkout: options.checkout === undefined ? null : options.checkout,
        keys: Object.keys(options).sort(),
      };
    },
    Checkout: {
      open: (options) => { state.opens.push(options); },
      close: () => { state.closed += 1; },
    },
  };
})();`;

/** What the stand-in recorded. JSON only: the event callback stays behind, in the page. */
interface FakePaddle {
  readonly environment: string | null;
  readonly initialized: number;
  readonly options: {
    readonly token: string;
    readonly checkout: unknown;
    readonly keys: string[];
  } | null;
  readonly opens: ReadonlyArray<Record<string, unknown>>;
  readonly closed: number;
}

interface WindowWithFake {
  __fakePaddle?: FakePaddle;
  __fakePaddleEmit?: (event: unknown) => void;
}

/** The state the test owns: what the server answers, and what the transaction route answers. */
interface World {
  /** Where the seller's own proof stands. The only thing in this file that can unlock a report. */
  commercial: "locked" | "unlocked";
  /** What the transaction route says; `held` is the one that answers only when released. */
  answer: "ready" | "pending" | "unavailable" | "already_unlocked" | "held";
}

async function harness(page: Page, overrides: Partial<World> = {}) {
  const state: World = { commercial: "locked", answer: "ready", ...overrides };
  const requests: string[] = [];
  const bodies: string[] = [];
  const provider: string[] = [];
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route("**/*", async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.href === PADDLE_SCRIPT) {
      provider.push(url.href);
      return route.fulfill({
        status: 200,
        contentType: "application/javascript",
        body: FAKE_LIBRARY,
      });
    }
    if (url.origin !== ORIGIN) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    requests.push(`${request.method()} ${url.pathname}`);
    const json = (body: unknown, code = 200) => route.fulfill({ status: code, json: body });

    if (url.pathname === "/api/v1/auth/session")
      return json({ apiVersion: "v1", status: "authenticated" });
    if (url.pathname === claimPath) return json({ status: "claimed" });
    if (url.pathname === reportPath)
      return state.commercial === "unlocked" ? json(terminal) : json(LOCKED_REPORT, 402);
    if (url.pathname === checkoutPath) {
      bodies.push(request.postData() ?? "");
      if (state.answer === "held") await held;
      if (state.answer === "pending") return json({}, 409);
      if (state.answer === "unavailable") return json({}, 503);
      if (state.answer === "already_unlocked")
        return json({ apiVersion: "1", status: "already_unlocked", environment: "sandbox" });
      return json({
        apiVersion: "1",
        status: "ready",
        transactionId: TRANSACTION_ID,
        environment: "sandbox",
        clientToken: CLIENT_TOKEN,
      });
    }
    if (url.pathname === scanPath) return json(status(state.commercial));
    return json({}, 200);
  });

  return { state, requests, bodies, provider, release: () => release() };
}

/** The control the whole flow starts from. One name, used everywhere, so it cannot drift. */
const payButton = (page: Page) => page.getByRole("button", { name: "Continua al pagamento" });

/**
 * The page's own refusals, and only those. The framework keeps an empty route announcer in the
 * document — it is an `alert` too, and it belongs to the router rather than to this screen.
 */
const refusal = (page: Page) => page.locator("main").getByRole("alert");

/** Waits for the screen a caller reaches when the scan is theirs and nothing is unlocked yet. */
async function preCheckout(page: Page, overrides: Partial<World> = {}) {
  const server = await harness(page, overrides);
  await page.goto(`/scans/${terminal.id}`);
  await expect(payButton(page)).toBeVisible();
  return server;
}

const fake = (page: Page) => page.evaluate(() => (window as WindowWithFake).__fakePaddle);

/** Emits one event on the channel the library was initialized with, exactly as the provider does. */
async function emit(page: Page, event: unknown) {
  await page.evaluate((payload) => (window as WindowWithFake).__fakePaddleEmit?.(payload), event);
}

/** Presses, and waits until the checkout library has been asked to open something. */
async function press(page: Page) {
  await payButton(page).click();
  await expect.poll(async () => (await fake(page))?.opens.length ?? 0, { timeout: 15_000 }).toBe(1);
}

async function noOverflow(page: Page, width: number) {
  const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(fits, `horizontal overflow at ${width}px`).toBe(true);
}

test("the last stop states the terms, and loads nothing at all", async ({ page }) => {
  const server = await preCheckout(page);
  await expect(page.getByText("€8,90")).toBeVisible();
  await expect(page.getByText("Una tantum")).toBeVisible();
  await expect(page.getByText("365 giorni")).toBeVisible();
  await expect(page.getByText(/nessun abbonamento/)).toBeVisible();
  await expect(
    page.getByText("Il pagamento si completa su una pagina esterna protetta; il report resta qui."),
  ).toBeVisible();

  // Opening the page — and reading the preview — asks the provider for nothing. The library is in
  // the document only after a press, and nothing has been pressed.
  expect(server.provider).toEqual([]);
  expect(await fake(page)).toBeUndefined();
  expect(await page.evaluate(() => document.documentElement.innerHTML)).not.toMatch(
    /cdn\.paddle\.com/i,
  );
});

test("the policy of the scan page allows the sandbox hosts, and no other provider host", async ({
  page,
}) => {
  const server = await harness(page);
  const response = await page.goto(`/scans/${terminal.id}`);
  await expect(payButton(page)).toBeVisible();
  expect(server.provider).toEqual([]);

  // Read from the document's own answer: the policy is a browser control, so the copy that has to
  // be right is the one the browser was sent. Sandbox hosts and the script host, never the live
  // ones, and never a wildcard over the provider's whole domain.
  const policy = response?.headers()["content-security-policy"] ?? "";
  expect(policy).not.toBe("");
  expect(policy).not.toContain("*");
  expect(policy).toContain("https://cdn.paddle.com");
  expect(policy).toContain("https://sandbox-buy.paddle.com");
  expect(policy).toContain("https://sandbox-api.paddle.com");
  expect(policy).not.toMatch(/https:\/\/(buy|api|checkout-service)\.paddle\.com/);
});

test("the press disables the control, sends one empty request and opens that transaction", async ({
  page,
}) => {
  const server = await preCheckout(page, { answer: "held" });
  const control = payButton(page);
  await control.click();
  await expect(control).toBeDisabled();
  await expect(control).toHaveAttribute("aria-busy", "true");
  // The label does not move under the pointer: what says "in progress" is the spinner.
  await expect(control).toHaveText("Continua al pagamento");

  // A second press cannot reach the server, and not because of a timer: while the request is in
  // flight the control has no handler left to call. A dispatched click is the strongest form of
  // the same question, and the answer is still one request.
  await control.dispatchEvent("click");
  expect(server.bodies).toEqual(["{}"]);

  server.release();
  await expect.poll(async () => (await fake(page))?.opens.length ?? 0).toBe(1);

  const recorded = (await fake(page))!;
  // The environment is set before the library is initialized, explicitly, and never inferred from
  // the token's shape or from `NODE_ENV`.
  expect(recorded.environment).toBe("sandbox");
  expect(recorded.initialized).toBe(1);
  // What the page hands the library: the transaction, the display contract, the callback and the
  // publishable token. Nothing to buy — no line items, no price, no customer, no custom data.
  expect(recorded.options?.token).toBe(CLIENT_TOKEN);
  expect(recorded.options?.keys).toEqual(["checkout", "eventCallback", "token"]);
  expect(recorded.options?.checkout).toEqual({
    settings: { displayMode: "overlay", variant: "one-page", theme: "light", locale: "it" },
  });
  expect(recorded.opens).toEqual([
    {
      transactionId: TRANSACTION_ID,
      settings: { displayMode: "overlay", variant: "one-page", theme: "light", locale: "it" },
    },
  ]);
  for (const key of ["items", "customData", "customer", "customerId", "successUrl"])
    expect(recorded.opens[0]).not.toHaveProperty(key);

  expect(server.requests.filter((entry) => entry === `POST ${checkoutPath}`)).toHaveLength(1);
  await expect(page.getByText(/Completa il pagamento nella finestra protetta/)).toBeVisible();
});

test("closing the provider's window returns to the same screen, with the focus back", async ({
  page,
}) => {
  const server = await preCheckout(page);
  await press(page);
  await emit(page, { name: "checkout.closed" });

  const control = payButton(page);
  await expect(control).toBeEnabled();
  // The window is a frame this page cannot see into, so the focus is taken back here.
  await expect(control).toBeFocused();
  // A close is not an error and not a failure: nothing is said, and nothing is started again.
  expect(await refusal(page).count()).toBe(0);
  expect(server.bodies).toHaveLength(1);
});

test("a completed payment unlocks nothing on its own", async ({ page }) => {
  const server = await preCheckout(page);
  await press(page);
  await emit(page, { name: "checkout.completed", data: { transaction_id: TRANSACTION_ID } });

  await expect(page.getByText("Pagamento ricevuto, stiamo sbloccando il report.")).toBeVisible();
  // No control to buy it again, and no report: an event is not a proof, and only the server has
  // one. The projection still says locked — the notification has not arrived.
  expect(await payButton(page).count()).toBe(0);
  await expect(page.locator(".nb-report")).toHaveCount(0);
  for (const label of ["Scarica report (PDF)", "Scarica dati (JSON)", "Mostra prompt"])
    expect(await page.getByRole("button", { name: label, exact: true }).count()).toBe(0);
  const html = await page.evaluate(() => document.body.innerHTML);
  for (const secret of REPORT_ONLY) expect(html).not.toContain(secret);
  expect(server.bodies).toHaveLength(1);
});

test("the report appears when, and only when, the server's own answer says it is unlocked", async ({
  page,
}) => {
  const server = await preCheckout(page);
  await press(page);
  await emit(page, { name: "checkout.completed", data: { transaction_id: TRANSACTION_ID } });
  await expect(page.getByText("Pagamento ricevuto, stiamo sbloccando il report.")).toBeVisible();

  // The notification the server verified, and nothing else. Until this line the page is a paywall.
  server.state.commercial = "unlocked";
  await expect(page.locator(".nb-report")).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole("button", { name: "Scarica report (PDF)", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Scarica dati (JSON)", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Mostra prompt", exact: true })).toBeVisible();
  await expect(page.getByText("Pagamento ricevuto, stiamo sbloccando il report.")).toHaveCount(0);

  // Nothing about the payment is kept in the browser: no transaction, no token, no flag.
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie.length]),
  ).toEqual([0, 0, 0]);
});

test("a refused payment is one Italian sentence, and the control can be used again", async ({
  page,
}) => {
  const server = await preCheckout(page, { answer: "unavailable" });
  await payButton(page).click();

  await expect(refusal(page)).toHaveText(FUNNEL_NOTICES.checkout_unavailable);
  // The answer the server gave is not shown: no status code, no host, no provider name.
  const seen = await page.evaluate(() => document.querySelector("main")!.innerText);
  expect(seen).not.toMatch(/503|paddle|cdn\.|http:\/\/|\bstack\b/i);
  expect(await fake(page)).toBeUndefined();
  expect(server.bodies).toHaveLength(1);

  // The visitor's own second press, and this time the route answers: the screen recovers without
  // the page having retried anything by itself.
  server.state.answer = "ready";
  await press(page);
  expect(server.bodies).toHaveLength(2);
  await expect(page.getByText(/Completa il pagamento nella finestra protetta/)).toBeVisible();
});

test("a failed payment inside the window is one sanitized sentence and no payload", async ({
  page,
}) => {
  await preCheckout(page);
  await press(page);
  await emit(page, {
    name: "checkout.payment.failed",
    data: { detail: "card declined 4001-0000-0000-0002", code: "1234" },
  });

  await expect(refusal(page)).toHaveText(FUNNEL_NOTICES.checkout_failed);
  const html = await page.evaluate(() => document.body.innerHTML);
  for (const leak of ["card declined", "4001-0000-0000-0002", "1234"])
    expect(html).not.toContain(leak);
  // Nothing was unlocked and nothing was created: the report stays where it was, and the control
  // is back in the visitor's hands.
  await expect(page.locator(".nb-report")).toHaveCount(0);
  await expect(payButton(page)).toBeEnabled();
});

for (const width of [390, 1440] as const) {
  test(`the payment screens hold ${width} pixels without overflow`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await preCheckout(page);
    await noOverflow(page, width);
    await page.screenshot({
      path: join(tmpdir(), `site-compliance-pre-checkout-${width}.png`),
      fullPage: false,
    });

    await press(page);
    await emit(page, { name: "checkout.completed", data: { transaction_id: TRANSACTION_ID } });
    await expect(page.getByText("Pagamento ricevuto, stiamo sbloccando il report.")).toBeVisible();
    await noOverflow(page, width);
    await page.screenshot({
      path: join(tmpdir(), `site-compliance-waiting-${width}.png`),
      fullPage: false,
    });
  });
}
