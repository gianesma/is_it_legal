import { describe, expect, it } from "vitest";
import {
  CHECKOUT_SCHEMA_VERSION,
  NO_CHECKOUT_CAPABILITY,
  checkoutCapabilitySchema,
  resolveCheckoutCapability,
} from "./checkout.js";
import { isPaddleCheckoutConfigured, parseCheckoutEnv, parseWebEnv } from "./env.js";

const SANDBOX_KEY = `pdl_sdbx_apikey_${"a".repeat(40)}`;
const LIVE_KEY = `pdl_live_apikey_${"b".repeat(40)}`;
const PRICE_ID = "pri_0123456789abcdefghijklmnop";
const WEBHOOK_SECRET = `pdl_ntfset_${"c".repeat(30)}`;

/** A complete sandbox configuration: the four variables a declared provider requires. */
const PADDLE_ENV = {
  SCAN_CHECKOUT_PROVIDER: "paddle",
  PADDLE_ENVIRONMENT: "sandbox",
  PADDLE_API_KEY: SANDBOX_KEY,
  PADDLE_PRICE_ID_FULL_REPORT: PRICE_ID,
  PADDLE_WEBHOOK_SECRET: WEBHOOK_SECRET,
} as const;

describe("checkout capability", () => {
  it("declares the payment impossible for every value this build understands", () => {
    const capability = resolveCheckoutCapability("none");
    expect(capability).toEqual({
      schemaVersion: CHECKOUT_SCHEMA_VERSION,
      provider: "none",
      status: "unavailable",
    });
    expect(checkoutCapabilitySchema.safeParse(capability).success).toBe(true);
  });

  it("fails closed on a malformed, unknown or absent declaration", () => {
    for (const value of [undefined, null, "", "stripe", 42, { provider: "none" }])
      expect(resolveCheckoutCapability(value)).toEqual(NO_CHECKOUT_CAPABILITY);
  });

  it("declares a provider this build can start available only with a validated configuration", () => {
    expect(resolveCheckoutCapability("paddle")).toEqual({
      schemaVersion: CHECKOUT_SCHEMA_VERSION,
      provider: "paddle",
      status: "available",
    });
    // A declaration is not a promise and an absence is not a capability: a provider whose own
    // configuration was never validated stays unavailable, and "no provider" never lights up.
    expect(resolveCheckoutCapability("paddle", { configured: false }).status).toBe("unavailable");
    expect(resolveCheckoutCapability("none", { configured: true }).status).toBe("unavailable");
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
      expect(resolveCheckoutCapability(env.SCAN_CHECKOUT_PROVIDER).status).toBe("unavailable");
    }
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
    expect(isPaddleCheckoutConfigured(PADDLE_ENV)).toBe(true);
    // The predicate behind the capability reads the same five variables and fails closed on any
    // of them being wrong, without throwing and without reading anything else.
    expect(isPaddleCheckoutConfigured({ ...PADDLE_ENV, PADDLE_PRICE_ID_FULL_REPORT: "8.90" })).toBe(
      false,
    );
    expect(isPaddleCheckoutConfigured({ ...PADDLE_ENV, SCAN_CHECKOUT_PROVIDER: "none" })).toBe(
      false,
    );
    expect(isPaddleCheckoutConfigured("not an environment")).toBe(false);
    expect(isPaddleCheckoutConfigured(undefined)).toBe(false);
  });
});
