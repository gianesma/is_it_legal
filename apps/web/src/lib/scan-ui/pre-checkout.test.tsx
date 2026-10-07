// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FULL_REPORT_PRODUCT, REPORT_UNLOCKED_AVAILABILITY_DAYS } from "@site-compliance/shared";
import { PreCheckout } from "./pre-checkout";
import { FUNNEL_NOTICES } from "./funnel";
import type { CheckoutPhase } from "./funnel";

/**
 * The last screen before a payment, in each of the phases it can be rendered in.
 *
 * This component has no network of its own: everything it shows is either a constant of the shared
 * commercial contract or one of the sentences this build wrote, and everything it does is call back
 * into the machine above it. So the properties checked here are presentation ones — the label never
 * moves under the pointer, the state is announced, the focus comes back, the amount and the terms
 * are always on screen, and nothing is ever hidden behind a modal of our own making.
 */

const PHASES: readonly CheckoutPhase[] = [
  { kind: "pre_checkout" },
  { kind: "creating_transaction" },
  { kind: "loading_checkout" },
  { kind: "checkout_open" },
  { kind: "waiting_for_entitlement" },
  { kind: "unlock_delayed" },
  { kind: "checkout_error", notice: "checkout_unavailable" },
];

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

async function mount(element: React.ReactNode) {
  await act(async () => {
    root.render(element);
  });
}

const text = () => container.textContent ?? "";

function button(label: string): HTMLButtonElement | undefined {
  return [...container.querySelectorAll("button")].find((node) => node.textContent === label);
}

async function click(node: Element) {
  await act(async () => {
    (node as HTMLElement).click();
  });
}

/** The pay button as the page renders it: the machine's phase and the capability, nothing else. */
const screen = (phase: CheckoutPhase, onContinue = vi.fn(), onRefresh = vi.fn()) => (
  <PreCheckout enabled phase={phase} onContinue={onContinue} onRefresh={onRefresh} />
);

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
});

describe("the pre-checkout screen", () => {
  it("states the amount, the one-time nature and the window in every phase", async () => {
    for (const phase of PHASES) {
      await mount(screen(phase));
      // The commercial terms are not conditional on where the payment stands: a visitor who is
      // waiting, refused or delayed reads the same amount and the same duration.
      expect(text()).toContain(FULL_REPORT_PRODUCT.priceDisplay);
      expect(text()).toContain("Una tantum");
      expect(text()).toContain(`${REPORT_UNLOCKED_AVAILABILITY_DAYS} giorni`);
      expect(text()).toContain("nessun abbonamento");
      expect(container.querySelector("section.nb-checkout")).not.toBeNull();
      // Never a dialog of our own: the only modal in this flow is the provider's own window, and a
      // second one behind it would trap a keyboard user between two invisible layers.
      expect(container.querySelector('[role="dialog"]')).toBeNull();
      expect(container.querySelector("[aria-modal]")).toBeNull();
    }
  });

  it("keeps the label the one that was pressed, and disables it while the payment starts", async () => {
    const onContinue = vi.fn();
    for (const phase of [
      { kind: "pre_checkout" },
      { kind: "creating_transaction" },
      { kind: "loading_checkout" },
      { kind: "checkout_open" },
    ] as const) {
      await mount(screen(phase, onContinue));
      const control = button("Continua al pagamento");
      expect(control).toBeDefined();
      expect(text()).not.toContain("Pagamento non ancora disponibile");
      // The label never changes under the pointer: from the moment of the press until the window is
      // on screen the button says what it said, and the only thing that moves is the spinner.
      expect(control?.disabled).toBe(phase.kind !== "pre_checkout");
      await click(control!);
      expect(onContinue).toHaveBeenCalledTimes(phase.kind === "pre_checkout" ? 1 : 0);
      onContinue.mockClear();
    }
  });

  it("says that nothing can be bought when the deployment has no provider, and never a lie", async () => {
    await mount(<PreCheckout enabled={false} />);
    const control = button("Pagamento non ancora disponibile");
    expect(control?.disabled).toBe(true);
    expect(container.querySelector("#checkout-unavailable")?.textContent).toContain(
      "Non è stato addebitato nulla",
    );
    // The support sentence is the one the button points at, and the two exist together.
    expect(control?.getAttribute("aria-describedby")).toBe("checkout-unavailable");
  });

  it("announces every state in one live region that is always in the document", async () => {
    for (const phase of PHASES) {
      await mount(screen(phase));
      const region = container.querySelector('[role="status"]');
      expect(region?.getAttribute("aria-live")).toBe("polite");
      expect(region?.getAttribute("aria-atomic")).toBe("true");
    }
    // The waiting sentence and the delayed one are the two the flow documents, and they are not
    // interchangeable: one says the unlock is under way, the other says it is taking longer.
    await mount(screen({ kind: "waiting_for_entitlement" }));
    expect(text()).toContain("Pagamento ricevuto, stiamo sbloccando il report.");
    await mount(screen({ kind: "unlock_delayed" }));
    expect(text()).toContain(
      "Il pagamento è stato ricevuto, ma lo sblocco richiede più tempo del previsto.",
    );
  });

  it("shows a refusal as an alert next to a control that is usable again", async () => {
    await mount(screen({ kind: "checkout_error", notice: "checkout_failed" }));
    const alert = container.querySelector('[role="alert"]');
    expect(alert?.textContent).toBe(FUNNEL_NOTICES.checkout_failed);
    // The control is not replaced by the error: retrying is the visitor's decision, and the server
    // reuses the attempt it stored, so a second press cannot become a second purchase.
    expect(button("Continua al pagamento")?.disabled).toBe(false);
  });

  it("offers one read of the server when the wait has gone on too long, and nothing else", async () => {
    const onRefresh = vi.fn();
    const onContinue = vi.fn();
    await mount(screen({ kind: "unlock_delayed" }, onContinue, onRefresh));

    // No control to pay again, in either the button or the link variety: the only thing left is
    // asking the server whether the notification arrived.
    expect(button("Continua al pagamento")).toBeUndefined();
    const refresh = button("Aggiorna stato");
    expect(refresh).toBeDefined();
    await click(refresh!);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(onContinue).not.toHaveBeenCalled();
  });

  it("returns the focus to the control the provider's window covered", async () => {
    const onContinue = vi.fn();
    await mount(screen({ kind: "pre_checkout" }, onContinue));
    await click(button("Continua al pagamento")!);
    await mount(screen({ kind: "loading_checkout" }, onContinue));
    await mount(screen({ kind: "checkout_open" }, onContinue));
    await mount(screen({ kind: "pre_checkout" }, onContinue));
    // The window is a frame this page cannot see into, so the focus is taken back here: a keyboard
    // user who closed the checkout lands on the control that opened it.
    expect(document.activeElement).toBe(button("Continua al pagamento"));

    // And when there is no control left — the payment went through — the focus lands on the
    // sentence that says what is happening, which is the next thing to read.
    await mount(screen({ kind: "checkout_open" }, onContinue));
    await mount(screen({ kind: "waiting_for_entitlement" }, onContinue));
    expect(document.activeElement).toBe(container.querySelector('[role="status"]'));
  });

  it("points the control at the sentence that explains it, and never at a hidden one", async () => {
    await mount(screen({ kind: "pre_checkout" }, vi.fn()));
    const control = button("Continua al pagamento");
    expect(control?.getAttribute("aria-describedby")).toBe("checkout-support");
    expect(container.querySelector("#checkout-support")?.textContent).toContain(
      "pagina esterna protetta",
    );
    // The support sentence names no provider, no origin and no address.
    expect(text()).not.toMatch(/paddle|cdn\.|https?:|\.com/i);
  });
});
