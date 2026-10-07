import { describe, expect, it } from "vitest";
import { NO_CHECKOUT_CAPABILITY, checkoutCapabilitySchema } from "@site-compliance/shared";
import { readCheckoutCapability } from "./checkout-capability";

/**
 * The one server-side answer the interface renders: whether this deployment can take a payment
 * today. It is proved here to be total (it always answers, and never throws), to fail closed on
 * anything incomplete, and to carry nothing but the three fields of its contract — a capability is
 * a value a client component receives, so nothing else may ever be in it.
 *
 * A disabled deployment is the case the surface cares about most: the control is inert because the
 * deployment said so, not because a component asked.
 */

const SANDBOX_KEY = `pdl_sdbx_apikey_${"a".repeat(40)}`;
const LIVE_KEY = `pdl_live_apikey_${"b".repeat(40)}`;
const PRICE_ID = "pri_0123456789abcdefghijklmnop";
const WEBHOOK_SECRET = `pdl_ntfset_${"c".repeat(30)}`;

const PADDLE = {
  SCAN_CHECKOUT_PROVIDER: "paddle",
  PADDLE_ENVIRONMENT: "sandbox",
  PADDLE_API_KEY: SANDBOX_KEY,
  PADDLE_PRICE_ID_FULL_REPORT: PRICE_ID,
  PADDLE_WEBHOOK_SECRET: WEBHOOK_SECRET,
};

/** Only these three fields exist, and the contract refuses anything else added to them. */
function expectClosedShape(capability: unknown): void {
  expect(checkoutCapabilitySchema.safeParse(capability).success).toBe(true);
  expect(Object.keys(capability as object).sort()).toEqual(["provider", "schemaVersion", "status"]);
}

describe("the checkout capability", () => {
  it("declares the payment unavailable for a deployment with no provider", () => {
    for (const env of [
      {},
      { SCAN_CHECKOUT_PROVIDER: "none" },
      { SCAN_CHECKOUT_PROVIDER: "none", PADDLE_API_KEY: SANDBOX_KEY },
    ]) {
      const capability = readCheckoutCapability(env);
      expect(capability).toEqual(NO_CHECKOUT_CAPABILITY);
      expectClosedShape(capability);
      // Nothing about the provider is carried to the browser: no key, no price, no host, no secret.
      const serialized = JSON.stringify(capability);
      for (const secret of [SANDBOX_KEY, PRICE_ID, WEBHOOK_SECRET, "paddle.com", "pdl_"])
        expect(serialized).not.toContain(secret);
    }
  });

  it("fails closed on an incomplete, incoherent or unknown declaration", () => {
    const incomplete = [
      // A declared provider whose configuration is missing one piece.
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
      expect(capability.status, JSON.stringify(env)).toBe("unavailable");
      expectClosedShape(capability);
    }
  });

  it("answers available only for a complete, environment-coherent configuration", () => {
    expect(readCheckoutCapability(PADDLE)).toEqual({
      schemaVersion: "1.0.0",
      provider: "paddle",
      status: "available",
    });
    expect(
      readCheckoutCapability({ ...PADDLE, PADDLE_ENVIRONMENT: "live", PADDLE_API_KEY: LIVE_KEY }),
    ).toEqual({
      schemaVersion: "1.0.0",
      provider: "paddle",
      status: "available",
    });
    expectClosedShape(readCheckoutCapability(PADDLE));
  });

  it("never reads the node environment, and never reads a variable of another subsystem", () => {
    // The same configuration answers the same way wherever it runs, and a variable belonging to
    // another subsystem cannot disable or enable a payment.
    for (const env of [
      { ...PADDLE, NODE_ENV: "production" },
      { ...PADDLE, NODE_ENV: "development" },
      {
        ...PADDLE,
        AUTH_ENABLED: "true",
        DATABASE_URL: "postgres://example/db",
        SCAN_API_ENABLED: "true",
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
