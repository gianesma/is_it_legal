import {
  isPaddleBrowserConfigured,
  isPaddleServerConfigured,
  paddleEnvironmentSchema,
} from "@site-compliance/shared";
import type { PaddleEnvironment } from "@site-compliance/shared";

/**
 * The Content Security Policy of the one page that can open a payment, written as a pure function so
 * that the rules below are testable without a server and reviewable without running one.
 *
 * Why a policy at all, and why here: the scan page is the only surface that loads a third-party
 * script — the checkout library — and a third-party script is exactly what a policy is for. Nothing
 * else in this application loads anything from another origin, so nothing else gets a policy: the
 * homepage, the preview and every API route keep the behaviour they had, and no origin is added to
 * them. That is the "no unmotivated global widening" rule taken literally — this change cannot
 * weaken a page it does not touch.
 *
 * The policy is also environment-aware in the only sense that matters: a deployment that cannot take
 * a payment gets a policy with no payment origin in it at all, so a misconfigured deployment cannot
 * even reach the provider, and a sandbox deployment cannot reach the live hosts. The environment is
 * read from the same variables the server-side capability is resolved from, never from `NODE_ENV`.
 *
 * Every origin added, and why:
 *
 * | origin                                     | directive    | why                                        |
 * | ------------------------------------------ | ------------ | ------------------------------------------ |
 * | `https://cdn.paddle.com`                   | `script-src` | where Paddle.js is served from             |
 * | `https://cdn.paddle.com`                   | `style-src`  | the overlay's own stylesheet, live         |
 * | `https://sandbox-cdn.paddle.com`           | `style-src`  | the same stylesheet, sandbox               |
 * | `https://buy.paddle.com`                   | `frame-src`  | the checkout overlay's own frame, live     |
 * | `https://sandbox-buy.paddle.com`           | `frame-src`  | the same frame, sandbox                    |
 * | `https://api.paddle.com`                   | `connect-src`| the checkout library's own calls, live     |
 * | `https://sandbox-api.paddle.com`           | `connect-src`| the same calls, sandbox                    |
 * | `https://checkout-service.paddle.com`      | `connect-src`| the endpoint a transaction is opened on    |
 * | `https://sandbox-checkout-service.paddle.com` | `connect-src` | the same endpoint, sandbox             |
 *
 * The script host is deliberately *not* split by environment, and that is a fact of the provider
 * rather than a shortcut: the checkout library loads `https://cdn.paddle.com/paddle/v2/paddle.js`
 * in sandbox and in live alike, and switches environment at runtime by calling
 * `Paddle.Environment.set('sandbox')` before initializing. This was read out of the installed
 * module itself (`node_modules/@paddle/paddle-js`, the copy this application pins), not assumed —
 * a policy that allowed `sandbox-cdn.paddle.com` as a *script* host would have been both wrong and
 * wider than needed, and one that allowed only that would have broken every sandbox checkout.
 *
 * `public.profitwell.com` (Paddle Retain) is deliberately absent: this integration does not enable
 * Retain, and an origin nobody uses is an origin that only widens the surface. `*.paddle.com` is
 * absent for the same reason and one more: a wildcard would allow every present and future host of
 * the provider, including the ones that hold the account's own credentials.
 *
 * The remaining hosts are the provider's documented ones for the Billing checkout. They are recorded
 * as origins to allow, not as facts proven by a payment — none has been made yet — and the first
 * Sandbox run is what turns this list into a verified one. If that run is refused by an origin
 * missing here, the browser reports it by name and it is one line to add; nothing outside this file
 * has to change.
 */

/**
 * The script host, one for both environments. See the table above: the environment is a runtime
 * call, not a different URL, and a policy that believed otherwise would block every sandbox
 * checkout it was written to allow.
 */
const PADDLE_SCRIPT_ORIGIN = "https://cdn.paddle.com";

/** The overlay's stylesheet, which is environment-specific — the one host that genuinely is. */
const PADDLE_STYLE_ORIGINS: Readonly<Record<PaddleEnvironment, string>> = Object.freeze({
  sandbox: "https://sandbox-cdn.paddle.com",
  live: "https://cdn.paddle.com",
});

/** One exact origin per environment, never a wildcard and never a scheme on its own. */
const PADDLE_FRAME_ORIGINS: Readonly<Record<PaddleEnvironment, string>> = Object.freeze({
  sandbox: "https://sandbox-buy.paddle.com",
  live: "https://buy.paddle.com",
});

const PADDLE_CONNECT_ORIGINS: Readonly<Record<PaddleEnvironment, readonly string[]>> =
  Object.freeze({
    sandbox: Object.freeze([
      "https://sandbox-api.paddle.com",
      "https://sandbox-checkout-service.paddle.com",
    ]),
    live: Object.freeze(["https://api.paddle.com", "https://checkout-service.paddle.com"]),
  });

export interface CspOptions {
  /** A fresh, unpredictable value per request. Required: a policy without one would allow inline. */
  readonly nonce: string;
  /** Development relaxations, and only the two the framework's own tooling requires. */
  readonly development: boolean;
  /**
   * The environment whose origins the page may reach, or `null` when this deployment cannot open a
   * checkout at all — in which case the policy carries no provider origin whatsoever.
   */
  readonly checkout: PaddleEnvironment | null;
}

/** The one directive that differs between "a payment is possible here" and "it is not". */
function frameSources(checkout: PaddleEnvironment | null): string {
  return checkout === null ? "'none'" : PADDLE_FRAME_ORIGINS[checkout];
}

function styleSources(options: CspOptions): string {
  const sources = ["'self'"];
  if (options.checkout !== null) sources.push(PADDLE_STYLE_ORIGINS[options.checkout]);
  // The attribute form of an inline style — the progress bar's own width — cannot be covered by a
  // nonce, and `style-src` has no equivalent of `strict-dynamic`. Everything else is same-origin.
  sources.push("'unsafe-inline'");
  return sources.join(" ");
}

function scriptSources(options: CspOptions): string {
  const sources = [
    "'self'",
    `'nonce-${options.nonce}'`,
    // The nonce and this keyword together are what make the policy strict: every script the page
    // loads must descend from a script this policy already trusted, which is how the checkout
    // library injects its own script tag. Without it the injected script would need its host here
    // and a compromised third party could inject anything from that host.
    "'strict-dynamic'",
  ];
  // Browsers that do not implement `strict-dynamic` ignore it and fall back to this host, which is
  // why the provider's CDN stays in the list even though a modern browser never consults it.
  if (options.checkout !== null) sources.push(PADDLE_SCRIPT_ORIGIN);
  // React's development instrumentation evaluates code to rebuild server stacks in the browser.
  // This is a property of `next dev`, it is absent from a production build, and it is the only
  // relaxation of this directive in either environment.
  if (options.development) sources.push("'unsafe-eval'");
  return sources.join(" ");
}

function connectSources(options: CspOptions): string {
  const sources = ["'self'"];
  if (options.checkout !== null) sources.push(...PADDLE_CONNECT_ORIGINS[options.checkout]);
  return sources.join(" ");
}

export function contentSecurityPolicy(options: CspOptions): string {
  const directives = [
    "default-src 'self'",
    // `default-src` would allow any same-origin frame; the payment frame is the only frame this
    // application ever has, and a deployment without a provider has none.
    `frame-src ${frameSources(options.checkout)}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `script-src ${scriptSources(options)}`,
    `style-src ${styleSources(options)}`,
    "font-src 'self'",
    "img-src 'self' data: blob:",
    `connect-src ${connectSources(options)}`,
    // The application is served over TLS in production, and a request that is not is a mistake this
    // policy is entitled to correct. In development it would rewrite the local server's own URL.
    ...(options.development ? [] : ["upgrade-insecure-requests"]),
  ];
  return directives.join("; ");
}

/**
 * The environment whose origins the policy must allow, or `null` when there is nothing to allow.
 *
 * It answers "could this deployment open a checkout at all" — both halves, exactly like the
 * capability the page receives — and it answers it from the variables themselves rather than from
 * `NODE_ENV`, so a deployment cannot reach the provider's hosts by looking like production. An
 * environment that is absent, unknown or of the other prefix configures nothing and gets a policy
 * without a single payment origin in it.
 */
export function checkoutCspEnvironment(
  env: Record<string, string | undefined>,
): PaddleEnvironment | null {
  if (!isPaddleServerConfigured(env)) return null;
  if (!isPaddleBrowserConfigured(env)) return null;
  const environment = paddleEnvironmentSchema.safeParse(env.PADDLE_ENVIRONMENT);
  return environment.success ? environment.data : null;
}
