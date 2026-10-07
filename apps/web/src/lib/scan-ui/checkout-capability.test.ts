import { describe, expect, it } from "vitest";
import { NO_CHECKOUT_CAPABILITY, checkoutCapabilitySchema } from "@site-compliance/shared";
import { readCheckoutCapability } from "./checkout-capability";

/**
 * The one server-side answer the interface renders: whether this deployment can take a payment
 * today. It is proved here to be total (it always answers, and never throws), to fail closed on
 * anything incomplete, and to carry nothing but the three fields of its contract — a capability is
 * a value a client component receives, so nothing else may ever be in it.
 *
 * A payment needs two halves, and they are configured separately: the server half this process
 * needs to create a transaction and recognize the notification that grants access, and the browser
 * half without which no page can open a checkout for it. The four states the contract distinguishes
 * are exactly the four cases below, and only the one where both halves are present and coherent
 * with the same environment lights up the control.
 */

const SANDBOX_KEY = `pdl_sdbx_apikey_${"a".repeat(40)}`;
const LIVE_KEY = `pdl_live_apikey_${"b".repeat(40)}`;
const PRICE_ID = "pri_0123456789abcdefghijklmnop";
const WEBHOOK_SECRET = `pdl_ntfset_${"c".repeat(30)}`;
const SANDBOX_TOKEN = `test_${"d".repeat(27)}`;
const LIVE_TOKEN = `live_${"e".repeat(27)}`;

/** The server half alone: everything this process needs to create a transaction. */
const PADDLE = {
  SCAN_CHECKOUT_PROVIDER: "paddle",
  PADDLE_ENVIRONMENT: "sandbox",
  PADDLE_API_KEY: SANDBOX_KEY,
  PADDLE_PRICE_ID_FULL_REPORT: PRICE_ID,
  PADDLE_WEBHOOK_SECRET: WEBHOOK_SECRET,
};

/** Both halves, which is the only configuration that may start a payment. */
const PADDLE_BROWSER = { ...PADDLE, PADDLE_CLIENT_TOKEN: SANDBOX_TOKEN };

/** Only these three fields exist, and the contract refuses anything else added to them. */
function expectClosedShape(capability: unknown): void {
  expect(checkoutCapabilitySchema.safeParse(capability).success).toBe(true);
  expect(Object.keys(capability as object).sort()).toEqual(["provider", "schemaVersion", "status"]);
}

describe("the checkout capability", () => {
  it("declares the payment disabled for a deployment with no provider", () => {
    for (const env of [
      {},
      { SCAN_CHECKOUT_PROVIDER: "none" },
      { SCAN_CHECKOUT_PROVIDER: "none", PADDLE_API_KEY: SANDBOX_KEY },
      // A leftover token configures nothing either: with no provider declared, nothing reads it.
      { SCAN_CHECKOUT_PROVIDER: "none", PADDLE_CLIENT_TOKEN: SANDBOX_TOKEN },
    ]) {
      const capability = readCheckoutCapability(env);
      expect(capability).toEqual(NO_CHECKOUT_CAPABILITY);
      expectClosedShape(capability);
    }
  });

  it("keeps every value of the configuration out of the capability it carries to the browser", () => {
    // Nothing about the provider is carried to the browser: no key, no price, no host, no secret,
    // and not the publishable token either — the page prop says whether a payment is possible and
    // never what it would be made with.
    for (const capability of [
      readCheckoutCapability(PADDLE),
      readCheckoutCapability(PADDLE_BROWSER),
      readCheckoutCapability({}),
    ]) {
      expectClosedShape(capability);
      const serialized = JSON.stringify(capability);
      for (const value of [
        SANDBOX_KEY,
        LIVE_KEY,
        PRICE_ID,
        WEBHOOK_SECRET,
        SANDBOX_TOKEN,
        "paddle.com",
        "pdl_",
        "test_",
        "live_",
      ])
        expect(serialized).not.toContain(value);
    }
  });

  it("fails closed on an incomplete, incoherent or unknown declaration", () => {
    const incomplete = [
      // A declared provider whose server half is missing one piece. None of these has a token, so
      // every one of them is "nothing configured at all" rather than "one half configured".
      { ...PADDLE, PADDLE_API_KEY: undefined },
      { ...PADDLE, PADDLE_PRICE_ID_FULL_REPORT: undefined },
      { ...PADDLE, PADDLE_WEBHOOK_SECRET: undefined },
      { ...PADDLE, PADDLE_ENVIRONMENT: undefined },
      { ...PADDLE, PADDLE_API_KEY: "" },
      { ...PADDLE, PADDLE_PRICE_ID_FULL_REPORT: "8.90" },
      { ...PADDLE, PADDLE_PRICE_ID_FULL_REPORT: `pri_${"z".repeat(25)}` },
      { ...PADDLE, PADDLE_WEBHOOK_SECRET: "short" },
      // A credential that belongs to the other environment, in either direction: the sandbox
      // default with a live key, and the live host with a sandbox key.
      { ...PADDLE, PADDLE_API_KEY: LIVE_KEY },
      { ...PADDLE, PADDLE_ENVIRONMENT: "live", PADDLE_API_KEY: SANDBOX_KEY },
      { ...PADDLE, PADDLE_ENVIRONMENT: "production" },
      // A declaration this build does not know at all.
      { ...PADDLE, SCAN_CHECKOUT_PROVIDER: "stripe" },
    ];
    for (const env of incomplete) {
      const capability = readCheckoutCapability(env as Record<string, string | undefined>);
      expect(capability.status, JSON.stringify(env)).toBe("disabled");
      expectClosedShape(capability);
    }
  });

  it("reports a complete server half without the publishable token as server-only", () => {
    // This deployment could create a real transaction — and a visitor could never complete one,
    // because no page has a token to initialize Paddle.js with. The capability says so instead of
    // lighting up a control whose press would lead nowhere.
    expect(readCheckoutCapability(PADDLE)).toEqual({
      schemaVersion: "1.0.0",
      provider: "paddle",
      status: "server_only",
    });
    // A token that is present but belongs to the other environment is not a browser half either;
    // the client-token field is refused at start-up, and until that is fixed the page stays here.
    expect(readCheckoutCapability({ ...PADDLE, PADDLE_CLIENT_TOKEN: LIVE_TOKEN }).status).toBe(
      "server_only",
    );
    expect(readCheckoutCapability({ ...PADDLE, PADDLE_CLIENT_TOKEN: "not-a-token" }).status).toBe(
      "server_only",
    );
  });

  it("reports the publishable token alone, with an incomplete server half, as browser-only", () => {
    // The mirror case: a page that could load Paddle.js and no transaction it could ever open.
    const browserOnly = [
      {
        SCAN_CHECKOUT_PROVIDER: "paddle",
        PADDLE_ENVIRONMENT: "sandbox",
        PADDLE_CLIENT_TOKEN: SANDBOX_TOKEN,
      },
      { ...PADDLE, PADDLE_API_KEY: undefined, PADDLE_CLIENT_TOKEN: SANDBOX_TOKEN },
      { ...PADDLE, PADDLE_WEBHOOK_SECRET: "short", PADDLE_CLIENT_TOKEN: SANDBOX_TOKEN },
    ];
    for (const env of browserOnly) {
      const capability = readCheckoutCapability(env as Record<string, string | undefined>);
      expect(capability, JSON.stringify(env)).toEqual({
        schemaVersion: "1.0.0",
        provider: "paddle",
        status: "browser_only",
      });
      expectClosedShape(capability);
    }
  });

  it("does not attribute a token to a deployment that declares no environment", () => {
    // The environment is set explicitly before the library is initialized and is never inferred
    // from the shape of the token, so a deployment that declares a provider and a token but no
    // environment has no browser half at all — and, having no server half either, no capability.
    // There is no configuration in which the two halves could disagree about the environment: the
    // one value is what both of them are read with.
    expect(
      readCheckoutCapability({
        SCAN_CHECKOUT_PROVIDER: "paddle",
        PADDLE_CLIENT_TOKEN: SANDBOX_TOKEN,
      }).status,
    ).toBe("disabled");
  });

  it("answers available only when both halves are complete and of the same environment", () => {
    expect(readCheckoutCapability(PADDLE_BROWSER)).toEqual({
      schemaVersion: "1.0.0",
      provider: "paddle",
      status: "available",
    });
    expect(
      readCheckoutCapability({
        ...PADDLE_BROWSER,
        PADDLE_ENVIRONMENT: "live",
        PADDLE_API_KEY: LIVE_KEY,
        PADDLE_CLIENT_TOKEN: LIVE_TOKEN,
      }),
    ).toEqual({
      schemaVersion: "1.0.0",
      provider: "paddle",
      status: "available",
    });
    expectClosedShape(readCheckoutCapability(PADDLE_BROWSER));
  });

  it("never reads the node environment, and never reads a variable of another subsystem", () => {
    // The same configuration answers the same way wherever it runs, and a variable belonging to
    // another subsystem cannot disable or enable a payment.
    for (const env of [
      { ...PADDLE_BROWSER, NODE_ENV: "production" },
      { ...PADDLE_BROWSER, NODE_ENV: "development" },
      {
        ...PADDLE_BROWSER,
        AUTH_ENABLED: "true",
        DATABASE_URL: "postgres://example/db",
        SCAN_API_ENABLED: "true",
        RESEND_API_KEY: "re_0123456789",
      },
    ])
      expect(readCheckoutCapability(env).status).toBe("available");
    // A value that is not the declaration this build understands is answered like an absent one,
    // without throwing: a page must render even when the environment holds something unexpected.
    for (const env of [42, "paddle", { SCAN_CHECKOUT_PROVIDER: 7 }, { SCAN_CHECKOUT_PROVIDER: {} }])
      expect(readCheckoutCapability(env as unknown as Record<string, string | undefined>)).toEqual(
        NO_CHECKOUT_CAPABILITY,
      );
  });
});
