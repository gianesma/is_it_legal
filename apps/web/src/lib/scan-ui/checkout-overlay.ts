import type { InitializePaddleOptions, Paddle } from "@paddle/paddle-js";
import type { CheckoutEnvironment } from "@site-compliance/shared/checkout-v1";

/**
 * The payment provider's browser library, behind one seam.
 *
 * This is the only module in the application that names the provider on the client side, and it is
 * written so that the naming cannot leak anywhere else:
 *
 * - the library is not imported, it is *loaded*, once, by a dynamic import evaluated inside `open`
 *   — which runs only after the visitor has pressed the payment control. Nothing about the provider
 *   is fetched while the page is open, during a scan, or while the preview is being read, and a
 *   page whose report is already unlocked never loads it at all;
 * - nothing here touches `window` at module scope, so importing this file during rendering, in a
 *   build, or on the server does nothing;
 * - the provider's events are narrowed to a closed set of four facts this interface can act on.
 *   Their payloads are not forwarded, not stored, not displayed and not logged: an event is a
 *   hint that something happened in a window this code does not control, and the only thing it
 *   may cause is a read of this application's own server.
 *
 * **The client token is publishable and the transaction is not a purchase.** The token lets this
 * page open the checkout the server prepared; it holds no privilege on the account and it is the
 * only provider value the browser ever receives. Access to a report is never decided here: it comes
 * from a signed notification the server verified, and from nothing else.
 */

/** What the interface is told, and all it is told. No payload, no identifier of a payment method. */
export type CheckoutOverlayEvent =
  | { readonly kind: "completed"; readonly transactionId: string | null }
  | { readonly kind: "closed" }
  | { readonly kind: "failed" }
  | { readonly kind: "warning" };

export type CheckoutOverlayOutcome = { readonly kind: "opened" } | { readonly kind: "unavailable" };

export interface CheckoutOverlay {
  /** Opens the checkout the server prepared for this transaction. Never creates anything. */
  open(transactionId: string): Promise<CheckoutOverlayOutcome>;
}

/**
 * The provider's module, narrowed to the one member this seam calls and typed with the package's
 * own declarations through a type-only import: `import type` is erased at compile time, so this
 * line ships no dependency, is evaluated by no runtime, and cannot cause the library to load.
 */
interface CheckoutModule {
  initializePaddle(options?: InitializePaddleOptions): Promise<Paddle | undefined>;
}

type CheckoutInstance = Paddle | undefined;

/**
 * Italian is an officially supported checkout locale, so it is always the one requested. The
 * browser's own language is never consulted: a checkout that switched language with the visitor's
 * system settings would disagree with the page that opened it.
 */
const CHECKOUT_LOCALE = "it";

/**
 * The display contract, in one place, used both when the library is initialized and when the
 * overlay is opened: an overlay (never a navigation, never a new tab), the one-page variant, the
 * light theme the approved surface was designed against.
 *
 * Nothing else is set. There is no `successUrl` — a redirect that returned to this page would
 * imply the page could acknowledge a payment, and it cannot — no `items`, no customer, no custom
 * data, and no setting that would hide, restyle or remove the provider's own footer, terms or
 * privacy notice: the provider is the merchant of record, and its checkout says so.
 */
const CHECKOUT_SETTINGS = {
  displayMode: "overlay",
  variant: "one-page",
  theme: "light",
  locale: CHECKOUT_LOCALE,
} as const;

/**
 * The one holder of the initialized instance, and it lives on `globalThis` on purpose: a module
 * binding is discarded and re-evaluated by Fast Refresh, which would initialize the library again
 * on every edit, while this survives it. The key is the token and the environment the instance was
 * initialized with, so an instance is only ever used for the configuration it was created for.
 */
const INSTANCE_SCOPE_KEY = "__siteComplianceCheckoutOverlay__";

interface InitializedOverlay {
  readonly key: string;
  readonly instance: Promise<CheckoutInstance>;
}

type OverlayScope = { [INSTANCE_SCOPE_KEY]?: InitializedOverlay };

function scope(): OverlayScope {
  return globalThis as unknown as OverlayScope;
}

function forgetInstance(): void {
  delete scope()[INSTANCE_SCOPE_KEY];
}

/** The provider's names as they arrive. Anything else is ignored rather than guessed at. */
const COMPLETED_EVENT = "checkout.completed";
const CLOSED_EVENT = "checkout.closed";
const FAILED_EVENTS: readonly string[] = Object.freeze([
  "checkout.error",
  "checkout.failed",
  "checkout.payment.failed",
  "checkout.payment.error",
]);
const WARNING_EVENT = "checkout.warning";

export interface CheckoutOverlayOptions {
  /** From the server's validated configuration, never from a build-time constant. */
  readonly environment: CheckoutEnvironment;
  /** The publishable token, from the answer to the checkout request. */
  readonly clientToken: string;
  readonly onEvent: (event: CheckoutOverlayEvent) => void;
  /** The dynamic import. Injected by the tests, so no test can reach the provider's CDN. */
  readonly load?: () => Promise<CheckoutModule>;
}

/**
 * Translates one provider event into the closed set above. The `name` is read as a plain string
 * rather than compared against the package's enum: the enum shipped with this version does not list
 * every name the library actually emits, and an event that is not recognised must be ignored, not
 * misread as one that is.
 */
function toOverlayEvent(event: { name?: unknown; data?: unknown }): CheckoutOverlayEvent | null {
  const name = typeof event.name === "string" ? event.name : "";
  if (name === COMPLETED_EVENT) {
    const data = event.data;
    const transactionId =
      typeof data === "object" && data !== null && "transaction_id" in data
        ? (data as { transaction_id?: unknown }).transaction_id
        : undefined;
    return {
      kind: "completed",
      transactionId: typeof transactionId === "string" ? transactionId : null,
    };
  }
  if (name === CLOSED_EVENT) return { kind: "closed" };
  if (FAILED_EVENTS.includes(name)) return { kind: "failed" };
  if (name === WARNING_EVENT) return { kind: "warning" };
  return null;
}

function transport(): () => Promise<CheckoutModule> {
  // The specifier is written once, here, inside a function body: it is never evaluated while the
  // module is imported, and the import happens the first time somebody opens a checkout.
  return () => import("@paddle/paddle-js");
}

export function createCheckoutOverlay(options: CheckoutOverlayOptions): CheckoutOverlay {
  const load = options.load ?? transport();
  const key = `${options.environment}:${options.clientToken}`;

  /**
   * The initialized instance, created at most once per page for one configuration. A failed
   * initialization is not cached: the token could not be used, and the next press may legitimately
   * try again.
   */
  function instanceOf(module: CheckoutModule): Promise<CheckoutInstance> {
    const cached = scope()[INSTANCE_SCOPE_KEY];
    if (cached !== undefined && cached.key === key) return cached.instance;
    const instance = module
      .initializePaddle({
        token: options.clientToken,
        // Set explicitly before the first call, and never inferred from the token's shape here:
        // the server has already refused a token that belongs to the other environment.
        environment: options.environment === "sandbox" ? "sandbox" : "production",
        checkout: { settings: CHECKOUT_SETTINGS },
        eventCallback: (event) => {
          const translated = toOverlayEvent(event);
          if (translated !== null) options.onEvent(translated);
        },
      })
      .catch((error: unknown) => {
        forgetInstance();
        throw error;
      });
    scope()[INSTANCE_SCOPE_KEY] = { key, instance };
    return instance;
  }

  return {
    async open(transactionId: string): Promise<CheckoutOverlayOutcome> {
      if (typeof window === "undefined") return { kind: "unavailable" };
      try {
        const instance = await instanceOf(await load());
        if (instance === undefined) return { kind: "unavailable" };
        // The transaction was created by this application's server, for this scan and this account.
        // This call only puts it on screen: no items, no price, no customer, no custom data, and no
        // address — nothing the browser could use to describe a purchase of its own.
        instance.Checkout.open({ transactionId, settings: CHECKOUT_SETTINGS });
        return { kind: "opened" };
      } catch {
        // A library that did not load, a token that was refused, a provider outage: one answer.
        // The reason is not shown and not logged — it is the provider's own text about a failure
        // this page cannot repair — and the visitor keeps a control that can be pressed again.
        return { kind: "unavailable" };
      }
    },
  };
}
