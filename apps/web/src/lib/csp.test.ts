import { describe, expect, it } from "vitest";
import { checkoutCspEnvironment, contentSecurityPolicy } from "./csp";

/**
 * The policy, checked as a value.
 *
 * Everything here is asserted on the header this application would send, without a server and
 * without a browser: the bans the review asked for (no wildcard, no `unsafe-eval` in production),
 * the environment's own origins and no others', and the fact that a deployment which cannot take a
 * payment names no payment host at all. The policy is the only place a third-party origin is
 * allowed into this application, so it is the place where the allowed set can be read at a glance.
 */

const NONCE = "T3N0aW5hdG8=";
const READY = Object.freeze({
  SCAN_CHECKOUT_PROVIDER: "paddle",
  PADDLE_ENVIRONMENT: "sandbox",
  PADDLE_API_KEY: `pdl_sdbx_apikey_${"a".repeat(32)}`,
  PADDLE_PRICE_ID_FULL_REPORT: `pri_${"b".repeat(26)}`,
  PADDLE_WEBHOOK_SECRET: `pdl_ntfset_${"c".repeat(32)}`,
  PADDLE_CLIENT_TOKEN: `test_${"d".repeat(27)}`,
});
const LIVE = Object.freeze({
  ...READY,
  PADDLE_ENVIRONMENT: "live",
  PADDLE_API_KEY: `pdl_live_apikey_${"a".repeat(32)}`,
  PADDLE_CLIENT_TOKEN: `live_${"d".repeat(27)}`,
});

const policy = (checkout: "sandbox" | "live" | null, development = false) =>
  contentSecurityPolicy({ nonce: NONCE, development, checkout });

/** The value of one directive, so a rule can be asserted without matching the whole header. */
function directive(header: string, name: string): string {
  const found = header.split("; ").find((part) => part === name || part.startsWith(`${name} `));
  return found ?? "";
}

describe("the content security policy of the scan page", () => {
  it("is a closed policy: no wildcard, no scheme source, no bare host", () => {
    for (const checkout of ["sandbox", "live", null] as const) {
      for (const development of [false, true]) {
        const header = policy(checkout, development);
        expect(header).not.toContain("*");
        expect(header).not.toMatch(/(^|[\s;])(https?:|wss?:)([\s;]|$)/);
        // Every origin is absolute and pinned to a host, and the ones present are the four the
        // table documents — never a `paddle.com` wildcard, never another third party.
        for (const origin of header.match(/https:\/\/[^\s;]+/g) ?? []) {
          expect(origin).toMatch(
            /^https:\/\/(sandbox-)?(cdn|buy|api|checkout-service)\.paddle\.com$/,
          );
        }
      }
    }
  });

  it("never allows eval in production, and allows it in development for one documented reason", () => {
    for (const checkout of ["sandbox", "live", null] as const) {
      expect(policy(checkout, false)).not.toContain("unsafe-eval");
      // React's development instrumentation evaluates code to rebuild server stacks in the browser;
      // this is `next dev` and nothing else, and a production build never carries it.
      expect(directive(policy(checkout, true), "script-src")).toContain("'unsafe-eval'");
    }
  });

  it("bases every script on a fresh nonce and on what that script loads", () => {
    const header = policy("sandbox");
    const script = directive(header, "script-src");
    expect(script).toContain(`'nonce-${NONCE}'`);
    expect(script).toContain("'strict-dynamic'");
    expect(script).toContain("'self'");
    // The script host is the same in both environments — the environment is a runtime call inside
    // the library, not a different URL — so a sandbox deployment allows the one CDN host.
    expect(script).toContain("https://cdn.paddle.com");
    expect(script).not.toContain("sandbox-cdn");
    // The other directives that decide what a document may become.
    expect(header).toContain("default-src 'self'");
    expect(header).toContain("object-src 'none'");
    expect(header).toContain("base-uri 'self'");
    expect(header).toContain("form-action 'self'");
    expect(header).toContain("frame-ancestors 'none'");
    expect(header).toContain("upgrade-insecure-requests");
    expect(policy("sandbox", true)).not.toContain("upgrade-insecure-requests");
  });

  it("keeps the two environments apart, and never names the other one's hosts", () => {
    const sandbox = policy("sandbox");
    expect(directive(sandbox, "frame-src")).toBe("frame-src https://sandbox-buy.paddle.com");
    expect(directive(sandbox, "connect-src")).toBe(
      "connect-src 'self' https://sandbox-api.paddle.com https://sandbox-checkout-service.paddle.com",
    );
    expect(directive(sandbox, "style-src")).toBe(
      "style-src 'self' https://sandbox-cdn.paddle.com 'unsafe-inline'",
    );
    expect(sandbox).not.toMatch(/https:\/\/(buy|api|checkout-service)\.paddle\.com/);

    const live = policy("live");
    expect(directive(live, "frame-src")).toBe("frame-src https://buy.paddle.com");
    expect(directive(live, "connect-src")).toBe(
      "connect-src 'self' https://api.paddle.com https://checkout-service.paddle.com",
    );
    // Live loads script and stylesheet from one host; the sandbox stylesheet host is absent.
    expect(directive(live, "style-src")).toBe(
      "style-src 'self' https://cdn.paddle.com 'unsafe-inline'",
    );
    expect(live).not.toContain("sandbox-");
  });

  it("names no provider origin at all when this deployment cannot take a payment", () => {
    const header = policy(null);
    expect(header).not.toMatch(/paddle/i);
    // Nothing may be framed, and nothing outside this origin may be reached: a deployment with no
    // provider has no payment surface, and its policy says so rather than allowing one it cannot use.
    expect(directive(header, "frame-src")).toBe("frame-src 'none'");
    expect(directive(header, "connect-src")).toBe("connect-src 'self'");
    expect(directive(header, "script-src")).toBe(
      "script-src 'self' 'nonce-T3N0aW5hdG8=' 'strict-dynamic'",
    );
  });

  it("reads the environment from the capability's own variables, and fails closed", () => {
    expect(checkoutCspEnvironment(READY)).toBe("sandbox");
    expect(checkoutCspEnvironment(LIVE)).toBe("live");
    // A declared provider is not enough: a deployment missing any half of the configuration gets no
    // payment origin, which is the same answer its page receives.
    expect(checkoutCspEnvironment({})).toBeNull();
    expect(checkoutCspEnvironment({ ...READY, SCAN_CHECKOUT_PROVIDER: "none" })).toBeNull();
    expect(checkoutCspEnvironment({ ...READY, SCAN_CHECKOUT_PROVIDER: undefined })).toBeNull();
    expect(checkoutCspEnvironment({ ...READY, PADDLE_CLIENT_TOKEN: undefined })).toBeNull();
    expect(checkoutCspEnvironment({ ...READY, PADDLE_WEBHOOK_SECRET: undefined })).toBeNull();
    expect(checkoutCspEnvironment({ ...READY, PADDLE_ENVIRONMENT: undefined })).toBeNull();
    expect(checkoutCspEnvironment({ ...READY, PADDLE_ENVIRONMENT: "staging" })).toBeNull();
    // A token of the other environment is not this environment's token, and it opens no host here.
    expect(
      checkoutCspEnvironment({ ...READY, PADDLE_CLIENT_TOKEN: `live_${"d".repeat(27)}` }),
    ).toBe(null);
    expect(
      checkoutCspEnvironment({ ...READY, PADDLE_API_KEY: `pdl_live_apikey_${"a".repeat(32)}` }),
    ).toBe(null);
  });
});
