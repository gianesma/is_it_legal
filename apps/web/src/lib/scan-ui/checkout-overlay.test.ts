// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createCheckoutOverlay } from "./checkout-overlay";
import type { CheckoutOverlayEvent } from "./checkout-overlay";

/**
 * The seam that loads the checkout library, driven by a module that stands in for it.
 *
 * No test below touches the network: the library is injected through the same option the real code
 * leaves open for exactly this, and the CDN is never reached. What is asserted is the contract the
 * page depends on — when the library is loaded (never before a press), how many times it is
 * initialized, what it is initialized and opened with, and what the module is willing to translate
 * from the provider's events.
 */

type Module = Parameters<typeof createCheckoutOverlay>[0]["load"] extends
  (() => Promise<infer T>) | undefined
  ? T
  : never;

const TRANSACTION_ID = "txn_01hzy8p9q2r3s4t5u6v7w8x9y0";

/** A stand-in for the provider's module: it records the calls and answers as the real one does. */
function fakeModule() {
  const open = vi.fn();
  const close = vi.fn();
  const initializePaddle = vi.fn(async (_options: Record<string, unknown>) => ({
    Checkout: { open, close },
  }));
  const library = { initializePaddle } as unknown as Module;
  return { library, initializePaddle, open, close };
}

/** One token per test: the instance cache is keyed by it, and no test may inherit another's. */
let tokens = 0;
function nextToken(): string {
  tokens += 1;
  return `test_${String(tokens).padStart(4, "0")}${"d".repeat(23)}`;
}

function overlayOf(
  options: {
    events?: CheckoutOverlayEvent[];
    load?: () => Promise<Module>;
    fake?: ReturnType<typeof fakeModule>;
    token?: string;
    environment?: "sandbox" | "live";
  } = {},
) {
  const events = options.events ?? [];
  // The module the seam will actually receive: passed in when a test needs to hold on to the same
  // mock the overlay will call.
  const fake = options.fake ?? fakeModule();
  const load = vi.fn(options.load ?? (async () => fake.library));
  const overlay = createCheckoutOverlay({
    environment: options.environment ?? "sandbox",
    clientToken: options.token ?? nextToken(),
    onEvent: (event) => events.push(event),
    load,
  });
  return { overlay, load, events, ...fake };
}

describe("the checkout overlay", () => {
  it("loads nothing until somebody opens a checkout", async () => {
    const { load, initializePaddle } = overlayOf();
    // Creating the seam is free: the module is not imported, the script is not fetched, and the
    // library is not initialized. A page that is merely rendered never reaches the provider.
    expect(load).not.toHaveBeenCalled();
    expect(initializePaddle).not.toHaveBeenCalled();
  });

  it("initializes once per configuration, and opens with the transaction and nothing else", async () => {
    const token = nextToken();
    const first = overlayOf({ token });
    expect(await first.overlay.open(TRANSACTION_ID)).toEqual({ kind: "opened" });

    // The display contract, set at initialization and repeated at open: an overlay — never a
    // navigation, never a new tab — the one-page variant, the light theme the surface was designed
    // against, and Italian, which the checkout supports officially and which never follows the
    // browser's language.
    expect(first.initializePaddle).toHaveBeenCalledTimes(1);
    expect(first.initializePaddle).toHaveBeenCalledWith(
      expect.objectContaining({
        token,
        environment: "sandbox",
        checkout: {
          settings: { displayMode: "overlay", variant: "one-page", theme: "light", locale: "it" },
        },
      }),
    );
    // The transaction the server created for this scan and this account, and no second description
    // of a purchase: no line items, no price, no customer, no custom data, no address.
    expect(first.open).toHaveBeenCalledTimes(1);
    expect(first.open).toHaveBeenCalledWith({
      transactionId: TRANSACTION_ID,
      settings: { displayMode: "overlay", variant: "one-page", theme: "light", locale: "it" },
    });
    const opened = first.open.mock.calls[0]?.[0] as Record<string, unknown>;
    for (const key of ["items", "customData", "customer", "customerId", "successUrl"])
      expect(opened).not.toHaveProperty(key);

    // A second seam built for the same deployment shares the initialized instance — that is what
    // survives a Fast Refresh, when this module is evaluated again and would otherwise initialize
    // the library a second time.
    const again = overlayOf({ token });
    expect(await again.overlay.open(TRANSACTION_ID)).toEqual({ kind: "opened" });
    expect(again.initializePaddle).not.toHaveBeenCalled();

    // A different configuration is a different instance: a token is never reused across
    // environments.
    const other = overlayOf({ environment: "live", token: nextToken() });
    expect(await other.overlay.open(TRANSACTION_ID)).toEqual({ kind: "opened" });
    expect(other.initializePaddle).toHaveBeenCalledTimes(1);
    expect(other.initializePaddle).toHaveBeenCalledWith(
      expect.objectContaining({ environment: "production" }),
    );
  });

  it("translates the events it understands and ignores every other", async () => {
    const events: CheckoutOverlayEvent[] = [];
    const { overlay, initializePaddle } = overlayOf({ events });
    await overlay.open(TRANSACTION_ID);
    const callback = initializePaddle.mock.calls[0]?.[0]?.eventCallback as (event: unknown) => void;
    expect(callback).toBeTypeOf("function");

    callback({ name: "checkout.completed", data: { transaction_id: TRANSACTION_ID } });
    callback({ name: "checkout.closed" });
    callback({ name: "checkout.payment.failed" });
    callback({ name: "checkout.error" });
    callback({ name: "checkout.warning" });
    expect(events).toEqual([
      { kind: "completed", transactionId: TRANSACTION_ID },
      { kind: "closed" },
      { kind: "failed" },
      { kind: "failed" },
      { kind: "warning" },
    ]);

    // Anything else is dropped, and a payload is never forwarded: the four facts above are the
    // whole vocabulary this interface acts on.
    events.length = 0;
    for (const event of [
      { name: "checkout.updated", data: { transaction_id: TRANSACTION_ID } },
      { name: "checkout.items.updated" },
      { name: "checkout.customer.created" },
      { name: "checkout.discount.applied" },
      { name: "something.else" },
      { name: "" },
      {},
      { name: 42 },
    ])
      callback(event);
    expect(events).toEqual([]);

    // A completion whose payload is unreadable is still a completion: it names no transaction, and
    // the page takes it as a hint to ask its own server, which is the only thing it can cause.
    callback({ name: "checkout.completed" });
    callback({ name: "checkout.completed", data: {} });
    callback({ name: "checkout.completed", data: { transaction_id: 7 } });
    expect(events).toEqual([
      { kind: "completed", transactionId: null },
      { kind: "completed", transactionId: null },
      { kind: "completed", transactionId: null },
    ]);
  });

  it("does nothing on a server, and hands the reason for a failure to nobody", async () => {
    // Rendered on the server there is no document to open a window in: the answer is that it could
    // not be opened, and the library is not even loaded to find that out.
    const server = overlayOf();
    vi.stubGlobal("window", undefined);
    expect(await server.overlay.open(TRANSACTION_ID)).toEqual({ kind: "unavailable" });
    expect(server.load).not.toHaveBeenCalled();
    vi.unstubAllGlobals();

    // A module that cannot be loaded, and an initialization that throws, are one answer. The
    // provider's own message is not returned, not shown and not logged: it describes a failure this
    // page cannot repair, and the visitor keeps a control that can be pressed again.
    const broken = overlayOf({
      load: async () => {
        throw new Error("paddle.js could not be loaded from https://cdn.paddle.com");
      },
    });
    expect(await broken.overlay.open(TRANSACTION_ID)).toEqual({ kind: "unavailable" });

    const refused = overlayOf();
    refused.initializePaddle.mockRejectedValueOnce(new Error("token refused: test_xxx"));
    expect(await refused.overlay.open(TRANSACTION_ID)).toEqual({ kind: "unavailable" });
  });

  it("does not remember an initialization that failed", async () => {
    const token = nextToken();
    const fake = fakeModule();
    const first = overlayOf({ token, fake });
    first.initializePaddle.mockRejectedValueOnce(new Error("offline"));
    expect(await first.overlay.open(TRANSACTION_ID)).toEqual({ kind: "unavailable" });

    // The token could not be used the first time, so the next press tries again instead of being
    // answered forever from a cache of a failure.
    const second = overlayOf({ token });
    expect(await second.overlay.open(TRANSACTION_ID)).toEqual({ kind: "opened" });
    expect(second.initializePaddle).toHaveBeenCalledTimes(1);
  });
});
