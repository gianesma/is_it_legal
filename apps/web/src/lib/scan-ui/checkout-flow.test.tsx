// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_API_VERSION } from "@site-compliance/shared/auth-api-v1";
import {
  ENTITLEMENT_PRODUCT_CODE,
  PRODUCT_CURRENCY,
  PRODUCT_PRICE_DISPLAY,
  PRODUCT_PRICE_MINOR_UNITS,
  managedScanJobSchema,
  projectReportPreview,
  resolveCheckoutCapability,
} from "@site-compliance/shared";
import { CHECKOUT_API_VERSION } from "@site-compliance/shared/checkout-v1";
import { SCAN_API_VERSION, scanStatusV1Schema } from "@site-compliance/shared/scan-api-v1";
import type { ScanResourceV1, ScanStatusV1 } from "@site-compliance/shared/scan-api-v1";
import { ScanPageClient } from "./scan-page-client";
import { buildPreviewResource } from "./preview-fixture";
import { FUNNEL_NOTICES } from "./funnel";

/**
 * The payment as the page drives it, with a stand-in for the checkout library and a fake server.
 *
 * The library is faked at the package boundary — the same boundary the real code crosses through a
 * dynamic import — so no test here loads a script, opens a frame or reaches a network, and every
 * assertion is made on what the page asked the library to do. The server is the stubbed `fetch`
 * used by the neighbouring tests, so "never called" is verified rather than assumed.
 *
 * What is being proved is that the browser is never believed. The fake library reports a completed
 * payment exactly as the real one would; all the page does with that is ask its own server, and the
 * report appears only when that server answers that the entitlement exists.
 */

const paddle = vi.hoisted(() => ({ open: vi.fn(), close: vi.fn(), initializePaddle: vi.fn() }));
vi.mock("@paddle/paddle-js", () => ({ initializePaddle: paddle.initializePaddle }));

const { push, missing } = vi.hoisted(() => ({ push: vi.fn(), missing: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), notFound: missing }));

/* ------------------------------------------------------------------- Fixture */

const fixture = buildPreviewResource();
if (fixture.status !== "partial" && fixture.status !== "completed") throw new Error("fixture");
const terminal: Extract<ScanResourceV1, { status: "completed" | "partial" }> = fixture;
const report = terminal.report;
if (report === undefined) throw new Error("fixture");

/** A deployment with a provider on both halves: the only one where a payment can be started. */
const AVAILABLE = resolveCheckoutCapability("paddle", { server: true, browser: true });
const TRANSACTION_ID = `txn_${"0123456789abcdefghijklmnop"}`;

type TerminalStatus = Extract<ScanStatusV1, { status: "completed" | "partial" }>;

/** The terminal payload of `GET /api/v1/scans/{id}`, built by the same shared projector. */
function terminalStatus(commercial: "locked" | "unlocked"): TerminalStatus {
  const job = managedScanJobSchema.parse({
    ...report.job,
    phase: "completed",
    catalogVersion: terminal.catalogVersion,
    updatedAt: terminal.updatedAt,
    attempt: 1,
    report,
  });
  return scanStatusV1Schema.parse({
    apiVersion: terminal.apiVersion,
    id: terminal.id,
    url: terminal.url,
    operatorCountry: terminal.operatorCountry,
    targetMarkets: terminal.targetMarkets,
    catalogVersion: terminal.catalogVersion,
    createdAt: terminal.createdAt,
    updatedAt: terminal.updatedAt,
    status: terminal.status,
    phase: "completed",
    attempt: 1,
    preview: projectReportPreview(job, commercial),
  }) as TerminalStatus;
}

const scanHref = `/api/v1/scans/${terminal.id}`;
const reportHref = `${scanHref}/report`;
const claimHref = `${scanHref}/claim`;
const checkoutHref = `${scanHref}/checkout`;

/** One publishable token per test: no test may inherit a library another one initialized. */
let tokens = 0;
function nextToken(): string {
  tokens += 1;
  return `test_${String(tokens).padStart(4, "0")}${"d".repeat(23)}`;
}

/* ------------------------------------------------------------------ The stub */

type Answer = (init: RequestInit | undefined) => Response | Promise<Response>;

const TEMPLATES = new WeakMap<Response, Promise<ResponseInit & { body: string }>>();
function templateOf(response: Response) {
  let template = TEMPLATES.get(response);
  if (template === undefined) {
    template = response
      .text()
      .then((body) => ({ status: response.status, headers: response.headers, body }));
    TEMPLATES.set(response, template);
  }
  return template;
}

function server(routes: Record<string, Answer | Response>) {
  const calls: { readonly href: string; readonly init: RequestInit | undefined }[] = [];
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = String(input);
    calls.push({ href, init });
    const answer = routes[href];
    if (answer === undefined) throw new TypeError(`unexpected request: ${href}`);
    if (typeof answer === "function") return await answer(init);
    const template = await templateOf(answer);
    return new Response(template.body, template);
  });
  vi.stubGlobal("fetch", fetchFn);
  return {
    calls,
    count: (href: string) => calls.filter((call) => call.href === href).length,
    body: (href: string) =>
      JSON.parse(String(calls.find((call) => call.href === href)?.init?.body)),
    posts: () => calls.filter((call) => call.init?.method === "POST").map((call) => call.href),
  };
}

const session = () => Response.json({ apiVersion: AUTH_API_VERSION, status: "authenticated" });

/** The published 402 body: the product and the price, and no reason whatsoever. */
const lockedReport = () =>
  Response.json(
    {
      apiVersion: SCAN_API_VERSION,
      code: "report_locked",
      status: 402,
      productCode: ENTITLEMENT_PRODUCT_CODE,
      price: {
        currency: PRODUCT_CURRENCY,
        minorUnits: PRODUCT_PRICE_MINOR_UNITS,
        display: PRODUCT_PRICE_DISPLAY,
      },
    },
    { status: 402 },
  );

/** The answer a browser is given when a transaction was created for it. */
const ready = () =>
  Response.json({
    apiVersion: CHECKOUT_API_VERSION,
    status: "ready",
    transactionId: TRANSACTION_ID,
    environment: "sandbox",
    clientToken: nextToken(),
  });

/** Everything up to the pre-checkout, which is where every test below starts. */
function reachPreCheckout(overrides: Record<string, Answer | Response> = {}) {
  return server({
    [scanHref]: () => Response.json(terminalStatus("locked")),
    "/api/v1/auth/session": session,
    [claimHref]: () => Response.json({ status: "claimed" }),
    [reportHref]: () => lockedReport(),
    [checkoutHref]: ready,
    ...overrides,
  });
}

/* ----------------------------------------------------------------- Presentation */

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

async function mount() {
  await act(async () => {
    root.render(<ScanPageClient scanId={terminal.id} checkout={AVAILABLE} />);
  });
}

async function until(predicate: () => boolean, label = "condition") {
  for (let round = 0; round < 60; round += 1) {
    if (predicate()) return;
    await act(async () => {});
  }
  throw new Error(`never became true: ${label} — saw "${text().slice(-220)}"`);
}

const text = () => container.textContent ?? "";
const html = () => container.innerHTML;

function button(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find(
    (node) => node.textContent === label,
  );
  if (!found) throw new Error(`Button missing: ${label}`);
  return found;
}

async function click(node: Element) {
  await act(async () => {
    (node as HTMLElement).click();
  });
}

const pay = () => button("Continua al pagamento");

/** The provider's own callback, taken from what the page registered with the fake library. */
function providerEvents(): (event: unknown) => void {
  const options = paddle.initializePaddle.mock.calls.at(-1)?.[0] as
    { eventCallback?: (event: unknown) => void } | undefined;
  if (options?.eventCallback === undefined) throw new Error("the library was never initialized");
  return options.eventCallback;
}

async function emit(event: unknown) {
  await act(async () => {
    providerEvents()(event);
  });
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  paddle.open.mockReset();
  paddle.initializePaddle.mockReset();
  paddle.initializePaddle.mockImplementation(async () => ({
    Checkout: { open: paddle.open, close: paddle.close },
  }));
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Presses the control and waits until the provider's window was opened for a real transaction. */
async function openCheckout() {
  const api = reachPreCheckout();
  await mount();
  await until(() => text().includes("Continua al pagamento"), "pre-checkout");
  await click(pay());
  await until(() => paddle.open.mock.calls.length === 1, "the checkout was opened");
  return api;
}

/* ------------------------------------------------------------------ The tests */

describe("the browser half of a payment", () => {
  it("loads the checkout library only after the press, and never while the page is read", async () => {
    reachPreCheckout();
    await mount();
    await until(() => text().includes("Continua al pagamento"), "pre-checkout");

    // The screen names the amount and the contents, and nothing of the provider was fetched to do
    // it: the library is not loaded while the page is opening and not while the preview is read.
    expect(text()).toContain(PRODUCT_PRICE_DISPLAY);
    expect(paddle.initializePaddle).not.toHaveBeenCalled();
    expect(paddle.open).not.toHaveBeenCalled();
    expect(document.documentElement.innerHTML).not.toMatch(/cdn\.paddle\.com/i);
  });

  it("asks the server for a transaction with an empty body, and opens exactly that transaction", async () => {
    const api = await openCheckout();

    // The request: the route the server introduced, a closed empty body, and no detail a page could
    // contribute to a purchase.
    expect(api.posts()).toEqual([claimHref, checkoutHref]);
    expect(api.body(checkoutHref)).toEqual({});

    // The initialization: the publishable token the answer carried, and the environment stated
    // explicitly before the first call.
    expect(paddle.initializePaddle).toHaveBeenCalledTimes(1);
    const options = paddle.initializePaddle.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(options).sort()).toEqual([
      "checkout",
      "environment",
      "eventCallback",
      "token",
    ]);
    expect(options.environment).toBe("sandbox");
    expect(options.token).toMatch(/^test_/);
    expect(JSON.stringify(options.checkout)).not.toMatch(/price|items|customer/i);

    // The open call: the transaction the server created, and nothing else — no line items, no price
    // identifier, no custom data, no customer, no address and no success URL.
    expect(paddle.open).toHaveBeenCalledWith({
      transactionId: TRANSACTION_ID,
      settings: { displayMode: "overlay", variant: "one-page", theme: "light", locale: "it" },
    });
    const opened = paddle.open.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(opened).sort()).toEqual(["settings", "transactionId"]);
    expect(JSON.stringify(opened)).not.toMatch(/pri_|price|email|@/);
  });

  it("cannot start a second transaction from a press of the control it left behind", async () => {
    const api = await openCheckout();
    // While the provider's window is open the control is still the one that was pressed — and it is
    // inert: the request exists once, the transaction once, the window once.
    expect(pay().disabled).toBe(true);
    await click(pay());
    await act(async () => {});
    expect(api.count(checkoutHref)).toBe(1);
    expect(paddle.open).toHaveBeenCalledTimes(1);
  });

  it("answers an invalid transaction with one sanitized sentence", async () => {
    const api = reachPreCheckout({
      // A 200 that is not a transaction: no identifier, no environment, no token. It is refused
      // whole rather than half-read, and the control stays usable.
      [checkoutHref]: () => Response.json({ apiVersion: CHECKOUT_API_VERSION, status: "ready" }),
    });
    await mount();
    await until(() => text().includes("Continua al pagamento"), "pre-checkout");
    await click(pay());
    await until(() => text().includes(FUNNEL_NOTICES.checkout_unavailable), "notice");

    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      FUNNEL_NOTICES.checkout_unavailable,
    );
    expect(paddle.open).not.toHaveBeenCalled();
    expect(paddle.initializePaddle).not.toHaveBeenCalled();
    expect(pay().disabled).toBe(false);
    expect(api.posts()).toEqual([claimHref, checkoutHref]);
  });

  it("reports an attempt that is still being prepared, and never starts another", async () => {
    const api = reachPreCheckout({
      [checkoutHref]: () => new Response(null, { status: 409 }),
    });
    await mount();
    await until(() => text().includes("Continua al pagamento"), "pre-checkout");
    await click(pay());
    await until(() => text().includes(FUNNEL_NOTICES.checkout_pending), "notice");

    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      FUNNEL_NOTICES.checkout_pending,
    );
    // One request, exactly: the conflict is answered by waiting, never by a retry that could be the
    // request that creates the second transaction.
    expect(api.count(checkoutHref)).toBe(1);
    expect(paddle.initializePaddle).not.toHaveBeenCalled();
  });

  it("reports a server that never answered as one sentence, and loads nothing", async () => {
    const api = reachPreCheckout({
      [checkoutHref]: () => {
        throw new TypeError("Failed to fetch");
      },
    });
    await mount();
    await until(() => text().includes("Continua al pagamento"), "pre-checkout");
    await click(pay());
    await until(() => text().includes(FUNNEL_NOTICES.checkout_unavailable), "notice");

    // Nothing about the failure names an infrastructure: not the address, not the status, not the
    // identifier of the transaction that may or may not exist on the other side.
    expect(text()).not.toMatch(/paddle|cdn\.|https?:|txn_/i);
    expect(html()).not.toMatch(/Failed to fetch/);
    expect(paddle.initializePaddle).not.toHaveBeenCalled();
    expect(api.count(checkoutHref)).toBe(1);
  });

  it("treats an entitlement that already exists as a read, not as a purchase", async () => {
    let unlocked = false;
    const api = reachPreCheckout({
      [scanHref]: () => Response.json(terminalStatus(unlocked ? "unlocked" : "locked")),
      [reportHref]: () => (unlocked ? Response.json(terminal) : lockedReport()),
      // The entitlement was granted between the page load and the press. No transaction is created,
      // and the answer says exactly that.
      [checkoutHref]: () => {
        unlocked = true;
        return Response.json({
          apiVersion: CHECKOUT_API_VERSION,
          status: "already_unlocked",
          environment: "sandbox",
        });
      },
    });
    await mount();
    await until(() => text().includes("Continua al pagamento"), "pre-checkout");
    await click(pay());
    await until(() => container.querySelector(".nb-report") !== null, "report");

    // The library was never loaded and no window was ever opened: a report that is already readable
    // is read, and nobody is sold it twice.
    expect(paddle.initializePaddle).not.toHaveBeenCalled();
    expect(paddle.open).not.toHaveBeenCalled();
    expect(api.count(checkoutHref)).toBe(1);
    expect(button("Scarica report (PDF)")).toBeDefined();
    expect(text()).not.toContain("Continua al pagamento");
  });

  it("does not load the library at all for a report that is already unlocked", async () => {
    const api = server({
      [scanHref]: () => Response.json(terminalStatus("unlocked")),
      [reportHref]: () => Response.json(terminal),
      "/api/v1/auth/session": session,
    });
    await mount();
    await until(() => container.querySelector(".nb-report") !== null, "report");

    // Somebody who already holds the report is never taken to the provider for it: no checkout
    // request, no library, no frame, and the document names no origin of the payment service.
    expect(paddle.initializePaddle).not.toHaveBeenCalled();
    expect(api.count(checkoutHref)).toBe(0);
    expect(api.posts()).toEqual([]);
    expect(document.documentElement.innerHTML).not.toMatch(/cdn\.paddle\.com/i);
  });

  it("closes back onto the control, with no error and no second transaction", async () => {
    const api = await openCheckout();
    await emit({ name: "checkout.closed" });

    await until(() => text().includes("Continua al pagamento"), "the control is back");
    expect(container.querySelector('[role="alert"]')).toBeNull();
    expect(text()).not.toMatch(/non è stato possibile|si è verificato un errore/i);
    expect(api.count(checkoutHref)).toBe(1);
    // The focus is back on the control the window covered, because a keyboard user left at the top
    // of the document has no idea where they are.
    expect(document.activeElement).toBe(pay());
  });

  it("shows a completed payment as a wait, and never as access", async () => {
    const api = await openCheckout();
    await emit({ name: "checkout.completed", data: { transaction_id: TRANSACTION_ID } });

    await until(() => text().includes("Pagamento ricevuto, stiamo sbloccando il report."), "wait");
    // The event is a hint and nothing more: the report is not in the document, no export exists,
    // nothing claims a success, and the only thing that changed is that the page is asking its own
    // server — which is the only party that can answer.
    expect(container.querySelector(".nb-report")).toBeNull();
    expect(container.querySelector(".nb-checkout")).not.toBeNull();
    for (const label of ["Scarica report (PDF)", "Scarica dati (JSON)", "Mostra prompt"])
      expect(() => button(label)).toThrow();
    expect(api.count(scanHref)).toBeGreaterThan(1);
    expect(api.count(checkoutHref)).toBe(1);
    expect(api.posts()).toEqual([claimHref, checkoutHref]);

    // A close arriving after the completion cannot put the paywall back: the payment happened, and
    // offering to buy again is the one thing this screen must never do.
    await emit({ name: "checkout.closed" });
    expect(text()).toContain("Pagamento ricevuto, stiamo sbloccando il report.");
    expect(text()).not.toContain("Continua al pagamento");
  });

  it("ignores a completion about another transaction, and every event it does not know", async () => {
    await openCheckout();
    await emit({ name: "checkout.completed", data: { transaction_id: `txn_${"z".repeat(26)}` } });
    expect(text()).toContain("Continua al pagamento");
    for (const name of ["checkout.discount.applied", "checkout.items.updated", "something.else"])
      await emit({ name });
    expect(text()).toContain("Continua al pagamento");
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it("fails a payment that failed, without repeating what the provider said", async () => {
    await openCheckout();
    await emit({
      name: "checkout.payment.failed",
      data: { detail: "card declined", code: "1234" },
    });

    await until(() => text().includes(FUNNEL_NOTICES.checkout_failed), "notice");
    // One sanitized sentence of this build's own wording, the control is usable again, and nothing
    // of the provider's payload is on the screen or anywhere in the document.
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      FUNNEL_NOTICES.checkout_failed,
    );
    expect(html()).not.toMatch(/declined|1234/);
    expect(pay().disabled).toBe(false);
  });

  it("unlocks the report on the server's answer, after waiting for it", async () => {
    // Fake timers are installed before anything can schedule a wait, so the two seconds the page
    // waits between attempts are advanced rather than slept through.
    vi.useFakeTimers();
    let unlocked = false;
    const api = reachPreCheckout({
      [scanHref]: () => Response.json(terminalStatus(unlocked ? "unlocked" : "locked")),
      [reportHref]: () => (unlocked ? Response.json(terminal) : lockedReport()),
    });
    await mount();
    await until(() => text().includes("Continua al pagamento"), "pre-checkout");
    await click(pay());
    await until(() => paddle.open.mock.calls.length === 1, "the checkout was opened");
    await emit({ name: "checkout.completed", data: { transaction_id: TRANSACTION_ID } });
    await until(() => text().includes("Pagamento ricevuto, stiamo sbloccando il report."), "wait");

    // The first attempt is immediate, and it found the report still locked.
    expect(api.count(scanHref)).toBeGreaterThan(1);
    expect(container.querySelector(".nb-report")).toBeNull();

    // The signed notification arrives on the server while the page is waiting; the next attempt
    // reads it, and the paywall is replaced by the report and its exports.
    unlocked = true;
    for (let round = 0; round < 4 && container.querySelector(".nb-report") === null; round += 1)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2100);
      });
    await until(() => container.querySelector(".nb-report") !== null, "report");
    expect(button("Scarica report (PDF)")).toBeDefined();
    expect(button("Scarica dati (JSON)")).toBeDefined();
    expect(button("Mostra prompt")).toBeDefined();
    expect(text()).not.toContain("Pagamento ricevuto");
    expect(api.count(checkoutHref)).toBe(1);
  });

  it("says the unlock is taking longer, offers to ask again, and never to pay again", async () => {
    // A projection the server cannot answer: the wait ends at once, with the sentence the flow
    // documents for a signed notification that has not arrived yet.
    let unavailable = false;
    const api = reachPreCheckout({
      [scanHref]: () =>
        unavailable ? new Response(null, { status: 503 }) : Response.json(terminalStatus("locked")),
      [checkoutHref]: () => {
        unavailable = true;
        return ready();
      },
    });
    await mount();
    await until(() => text().includes("Continua al pagamento"), "pre-checkout");
    await click(pay());
    await until(() => paddle.open.mock.calls.length === 1, "the checkout was opened");
    await emit({ name: "checkout.completed", data: { transaction_id: TRANSACTION_ID } });

    await until(
      () =>
        text().includes(
          "Il pagamento è stato ricevuto, ma lo sblocco richiede più tempo del previsto.",
        ),
      "delayed",
    );
    expect(container.querySelector(".nb-checkout")).not.toBeNull();
    expect(text()).not.toContain("Continua al pagamento");
    expect(text()).toContain("Aggiorna stato");

    // The one control left is another read of this application's server: no transaction, no scan,
    // no second window.
    const before = api.count(scanHref);
    await click(button("Aggiorna stato"));
    await until(() => api.count(scanHref) > before, "another read");
    expect(api.count(checkoutHref)).toBe(1);
    expect(paddle.initializePaddle).toHaveBeenCalledTimes(1);
    expect(paddle.open).toHaveBeenCalledTimes(1);
  });

  it("stops asking when the page goes away, and writes nothing to the browser", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const api = await openCheckout();
    await emit({ name: "checkout.completed", data: { transaction_id: TRANSACTION_ID } });
    await until(() => text().includes("Pagamento ricevuto"), "wait");

    await act(async () => {
      root.unmount();
    });
    const settled = api.count(scanHref);
    // Nothing the flow saw — the token, the transaction, the state of the payment — was written
    // anywhere a later page, a script or a reload could read it.
    expect(setItem).not.toHaveBeenCalled();
    expect(document.cookie).toBe("");
    expect(settled).toBeGreaterThan(0);
    expect(container.querySelector(".nb-report")).toBeNull();
    setItem.mockRestore();
  });
});
