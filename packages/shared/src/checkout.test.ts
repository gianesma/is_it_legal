import { describe, expect, it } from "vitest";
import {
  CHECKOUT_SCHEMA_VERSION,
  NO_CHECKOUT_CAPABILITY,
  checkoutCapabilitySchema,
  resolveCheckoutCapability,
} from "./checkout.js";
import {
  isPaddleBrowserConfigured,
  isPaddleServerConfigured,
  parseCheckoutEnv,
  parseWebEnv,
} from "./env.js";

const SANDBOX_KEY = `pdl_sdbx_apikey_${"a".repeat(40)}`;
const LIVE_KEY = `pdl_live_apikey_${"b".repeat(40)}`;
const PRICE_ID = "pri_0123456789abcdefghijklmnop";
const WEBHOOK_SECRET = `pdl_ntfset_${"c".repeat(30)}`;
const SANDBOX_TOKEN = `test_${"d".repeat(27)}`;
const LIVE_TOKEN = `live_${"e".repeat(27)}`;

/** A complete sandbox configuration: the four variables a declared provider requires. */
const PADDLE_ENV = {
  SCAN_CHECKOUT_PROVIDER: "paddle",
  PADDLE_ENVIRONMENT: "sandbox",
  PADDLE_API_KEY: SANDBOX_KEY,
  PADDLE_PRICE_ID_FULL_REPORT: PRICE_ID,
  PADDLE_WEBHOOK_SECRET: WEBHOOK_SECRET,
} as const;

/** The same, with the publishable token the browser half needs: the only fully available state. */
const PADDLE_ENV_BROWSER = { ...PADDLE_ENV, PADDLE_CLIENT_TOKEN: SANDBOX_TOKEN } as const;

/**
 * The two halves as the page reader computes them, so the tests below exercise the real path. The
 * input is deliberately vague: the predicates take raw environment values, and one caller below
 * passes an environment the shared parser has already validated and typed, which is exactly the
 * shape a page in this repository reads.
 */
function capabilityOf(env: Record<string, unknown>) {
  return resolveCheckoutCapability(env.SCAN_CHECKOUT_PROVIDER, {
    server: isPaddleServerConfigured(env),
    browser: isPaddleBrowserConfigured(env),
  });
}

describe("checkout capability", () => {
  it("declares the payment impossible for a deployment with no provider", () => {
    const capability = resolveCheckoutCapability("none", { server: true, browser: true });
    expect(capability).toEqual({
      schemaVersion: CHECKOUT_SCHEMA_VERSION,
      provider: "none",
      status: "disabled",
    });
    expect(checkoutCapabilitySchema.safeParse(capability).success).toBe(true);
  });

  it("fails closed on a malformed, unknown or absent declaration", () => {
    for (const value of [undefined, null, "", "stripe", 42, { provider: "none" }])
      expect(resolveCheckoutCapability(value, { server: true, browser: true })).toEqual(
        NO_CHECKOUT_CAPABILITY,
      );
  });

  it("separates the two halves a payment needs and lights up only when both are complete", () => {
    expect(resolveCheckoutCapability("paddle", { server: true, browser: true })).toEqual({
      schemaVersion: CHECKOUT_SCHEMA_VERSION,
      provider: "paddle",
      status: "available",
    });
    // A declaration is not a promise and an absence is not a capability: a provider whose server
    // configuration was never validated stays down even with a token present, and one whose token
    // is missing is reported as exactly that rather than as a working checkout.
    expect(resolveCheckoutCapability("paddle", { server: true, browser: false }).status).toBe(
      "server_only",
    );
    expect(resolveCheckoutCapability("paddle", { server: false, browser: true }).status).toBe(
      "browser_only",
    );
    expect(resolveCheckoutCapability("paddle", { server: false, browser: false }).status).toBe(
      "disabled",
    );
    expect(resolveCheckoutCapability("none", { server: true, browser: true }).status).toBe(
      "disabled",
    );
  });

  it("is not derived from the node environment", () => {
    // The same declaration answers the same way in every environment: a preview deployment and a
    // production one with the same provider cannot disagree about whether a payment is possible.
    for (const nodeEnv of ["development", "test", "production"]) {
      const env = parseWebEnv({
        NODE_ENV: nodeEnv,
        SCAN_API_ENABLED: "true",
        SCAN_RATE_LIMIT_ENABLED: "true",
      });
      expect(capabilityOf(env).status).toBe("disabled");
    }
  });

  it("reports a declared provider with only its server half as server-only, never as available", () => {
    // The four variables the server half needs are all here; only the publishable token is absent.
    expect(capabilityOf({ ...PADDLE_ENV })).toEqual({
      schemaVersion: CHECKOUT_SCHEMA_VERSION,
      provider: "paddle",
      status: "server_only",
    });
    expect(capabilityOf({ ...PADDLE_ENV_BROWSER }).status).toBe("available");
  });

  it("defaults to no provider, and refuses a declared one until all four variables are present", () => {
    expect(parseWebEnv({}).SCAN_CHECKOUT_PROVIDER).toBe("none");
    // A declared provider with an incomplete configuration is refused before anything reads it,
    // and the refusal names every missing piece.
    expect(() => parseWebEnv({ SCAN_CHECKOUT_PROVIDER: "paddle" })).toThrow(
      /Invalid environment fields: PADDLE_API_KEY, PADDLE_PRICE_ID_FULL_REPORT, PADDLE_WEBHOOK_SECRET/,
    );
    // A deployment that takes no payment reads none of them: a leftover value is not a failure and
    // is never validated, resolved or sent anywhere.
    expect(parseCheckoutEnv({ SCAN_CHECKOUT_PROVIDER: "none", PADDLE_API_KEY: "junk" })).toBeNull();
  });

  it("refuses a credential belonging to the other environment", () => {
    const live = { ...PADDLE_ENV, PADDLE_ENVIRONMENT: "live", PADDLE_API_KEY: LIVE_KEY };
    expect(parseWebEnv(live).PADDLE_ENVIRONMENT).toBe("live");
    // The two Paddle environments are separate: neither a live key under the sandbox default nor a
    // sandbox key on the live host is a valid configuration, because that pairing moves real money.
    expect(() => parseWebEnv({ ...live, PADDLE_API_KEY: SANDBOX_KEY })).toThrow(
      /Invalid environment fields: PADDLE_API_KEY/,
    );
    expect(() => parseWebEnv({ ...PADDLE_ENV, PADDLE_ENVIRONMENT: "live" })).toThrow(
      /Invalid environment fields: PADDLE_API_KEY/,
    );
  });

  it("resolves a complete configuration to the one host of its environment", () => {
    expect(parseCheckoutEnv(PADDLE_ENV)).toMatchObject({
      provider: "paddle",
      environment: "sandbox",
      priceId: PRICE_ID,
      baseUrl: "https://sandbox-api.paddle.com",
    });
    // The environment is the only input to the host: no variable can point a credential elsewhere.
    expect(
      parseCheckoutEnv({ ...PADDLE_ENV, PADDLE_ENVIRONMENT: "live", PADDLE_API_KEY: LIVE_KEY })
        ?.baseUrl,
    ).toBe("https://api.paddle.com");
    expect(isPaddleServerConfigured(PADDLE_ENV)).toBe(true);
    // The predicate behind the capability reads the same five variables and fails closed on any
    // of them being wrong, without throwing and without reading anything else.
    expect(isPaddleServerConfigured({ ...PADDLE_ENV, PADDLE_PRICE_ID_FULL_REPORT: "8.90" })).toBe(
      false,
    );
    expect(isPaddleServerConfigured({ ...PADDLE_ENV, SCAN_CHECKOUT_PROVIDER: "none" })).toBe(false);
    expect(isPaddleServerConfigured("not an environment")).toBe(false);
    expect(isPaddleServerConfigured(undefined)).toBe(false);
  });

  it("keeps the publishable token out of the server half, and reads it as the browser half", () => {
    // The server predicate deliberately ignores the token: a process that can create transactions
    // is configured whether or not a page can open them, and the capability says which is which.
    expect(isPaddleServerConfigured({ ...PADDLE_ENV, PADDLE_CLIENT_TOKEN: "" })).toBe(true);
    expect(isPaddleServerConfigured({ ...PADDLE_ENV, PADDLE_CLIENT_TOKEN: "junk" })).toBe(true);
    expect(isPaddleBrowserConfigured({ ...PADDLE_ENV, PADDLE_CLIENT_TOKEN: "junk" })).toBe(false);
    expect(isPaddleBrowserConfigured({ ...PADDLE_ENV, PADDLE_CLIENT_TOKEN: "" })).toBe(false);
    expect(isPaddleBrowserConfigured(PADDLE_ENV)).toBe(false);
    // The token the other environment issued is not a token: the pairing is what moves real money.
    expect(isPaddleBrowserConfigured({ ...PADDLE_ENV, PADDLE_CLIENT_TOKEN: LIVE_TOKEN })).toBe(
      false,
    );
    expect(isPaddleBrowserConfigured(PADDLE_ENV_BROWSER)).toBe(true);
    expect(isPaddleBrowserConfigured("not an environment")).toBe(false);
    expect(isPaddleBrowserConfigured(undefined)).toBe(false);
  });

  it("hands the token to the checkout configuration, and only when it matches its environment", () => {
    expect(parseCheckoutEnv(PADDLE_ENV)?.clientToken).toBeNull();
    expect(parseCheckoutEnv(PADDLE_ENV_BROWSER)?.clientToken).toBe(SANDBOX_TOKEN);
    expect(
      parseCheckoutEnv({ ...PADDLE_ENV, PADDLE_ENVIRONMENT: "live", PADDLE_API_KEY: LIVE_KEY })
        ?.clientToken,
    ).toBeNull();
    expect(
      parseCheckoutEnv({
        ...PADDLE_ENV_BROWSER,
        PADDLE_ENVIRONMENT: "live",
        PADDLE_API_KEY: LIVE_KEY,
        PADDLE_CLIENT_TOKEN: LIVE_TOKEN,
      })?.clientToken,
    ).toBe(LIVE_TOKEN);
    // The token is never carried by a deployment that takes no payment.
    expect(
      parseCheckoutEnv({ SCAN_CHECKOUT_PROVIDER: "none", PADDLE_CLIENT_TOKEN: SANDBOX_TOKEN }),
    ).toBeNull();
  });

  it("refuses a token issued by the other environment instead of starting up with it", () => {
    // An absent token is a deployment with only its server half, which the capability reports as
    // such. A *wrong* token is a mistake that would only surface when a visitor pressed the
    // button, so it is refused where every other credential is refused: at start-up.
    expect(() => parseWebEnv({ ...PADDLE_ENV, PADDLE_CLIENT_TOKEN: LIVE_TOKEN })).toThrow(
      /Invalid environment fields: PADDLE_CLIENT_TOKEN/,
    );
    expect(() =>
      parseWebEnv({
        ...PADDLE_ENV,
        PADDLE_ENVIRONMENT: "live",
        PADDLE_API_KEY: LIVE_KEY,
        PADDLE_CLIENT_TOKEN: SANDBOX_TOKEN,
      }),
    ).toThrow(/Invalid environment fields: PADDLE_CLIENT_TOKEN/);
    expect(() => parseWebEnv({ ...PADDLE_ENV, PADDLE_CLIENT_TOKEN: "not-a-token" })).toThrow(
      /Invalid environment fields: PADDLE_CLIENT_TOKEN/,
    );
    // A deployment that takes no payment never reads it: a leftover value is not a failure.
    expect(
      parseWebEnv({ SCAN_CHECKOUT_PROVIDER: "none", PADDLE_CLIENT_TOKEN: LIVE_TOKEN })
        .PADDLE_CLIENT_TOKEN,
    ).toBe(LIVE_TOKEN);
  });
});
