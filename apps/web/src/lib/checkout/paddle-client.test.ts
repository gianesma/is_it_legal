import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CHECKOUT_SCHEMA_VERSION,
  PADDLE_API_BASE_URLS,
  PADDLE_API_VERSION,
  PADDLE_API_VERSION_HEADER,
  PADDLE_CUSTOM_DATA_INTENT_KEY,
  PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY,
} from "@site-compliance/shared";
import type { PaddleCheckoutConfig } from "@site-compliance/shared";
import {
  PADDLE_MAX_RESPONSE_BYTES,
  PADDLE_REQUEST_TIMEOUT_MS,
  createPaddleCheckoutClient,
} from "./paddle-client";
import type { PaddleTransportRequest, PaddleTransportResponse } from "./paddle-client";

/**
 * The adapter, entirely offline: every test injects its own transport, so the suite proves what
 * this code does with an answer without ever opening a socket. The one test that touches the
 * shipped transport replaces `fetch` itself, so the policy it is written with — no redirect, one
 * deadline — is asserted without a request leaving the process.
 */

const PRICE_ID = `pri_${"b".repeat(26)}`;
const TRANSACTION_ID = `txn_${"a".repeat(26)}`;
const INTENT_ID = "intent_opaque_id";
const SANDBOX_KEY = `pdl_sdbx_apikey_${"a".repeat(40)}`;
const CLIENT_TOKEN = `test_${"c".repeat(27)}`;

const SANDBOX: PaddleCheckoutConfig = {
  provider: "paddle",
  environment: "sandbox",
  apiKey: SANDBOX_KEY,
  priceId: PRICE_ID,
  webhookSecret: `pdl_ntfset_${"c".repeat(30)}`,
  clientToken: CLIENT_TOKEN,
  baseUrl: PADDLE_API_BASE_URLS.sandbox,
};
const LIVE: PaddleCheckoutConfig = {
  ...SANDBOX,
  environment: "live",
  apiKey: `pdl_live_apikey_${"b".repeat(40)}`,
  baseUrl: PADDLE_API_BASE_URLS.live,
};

/** The entity the provider returns, exactly as this build reads it. */
function transaction(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: TRANSACTION_ID,
    status: "ready",
    currency_code: "EUR",
    custom_data: {
      [PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY]: CHECKOUT_SCHEMA_VERSION,
      [PADDLE_CUSTOM_DATA_INTENT_KEY]: INTENT_ID,
    },
    subscription_id: null,
    billing_period: null,
    items: [
      {
        price_id: PRICE_ID,
        quantity: 1,
        price: {
          id: PRICE_ID,
          billing_cycle: null,
          unit_price: { amount: "890", currency_code: "EUR" },
        },
      },
    ],
    ...overrides,
  };
}

function answer(data: unknown, status = 200, truncated = false): PaddleTransportResponse {
  return { status, text: JSON.stringify({ data }), truncated };
}

/** A transport that records every request and answers the same way to all of them. */
function stubTransport(
  response: PaddleTransportResponse | (() => Promise<PaddleTransportResponse>),
) {
  const calls: PaddleTransportRequest[] = [];
  return {
    calls,
    transport: async (request: PaddleTransportRequest) => {
      calls.push(request);
      return typeof response === "function" ? response() : response;
    },
  };
}

/** Runs one creation against a scripted answer and reports both the outcome and the call count. */
async function create(
  response: PaddleTransportResponse | (() => Promise<PaddleTransportResponse>),
  config: PaddleCheckoutConfig = SANDBOX,
) {
  const { calls, transport } = stubTransport(response);
  const outcome = await createPaddleCheckoutClient(config, transport).createTransaction(INTENT_ID);
  return { outcome, calls };
}

describe("the Paddle checkout client", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls the one host of its environment, with the documented version header", async () => {
    const sandbox = await create(answer(transaction()));
    const live = await create(answer(transaction()), LIVE);

    expect(sandbox.calls[0]?.url).toBe("https://sandbox-api.paddle.com/transactions");
    expect(live.calls[0]?.url).toBe("https://api.paddle.com/transactions");
    // The host is a function of the validated environment and of nothing else, and the path is a
    // constant: no request field, no configuration value and no provider answer moves it.
    for (const call of [...sandbox.calls, ...live.calls]) expect(call.method).toBe("POST");
    expect(live.calls[0]?.headers.Authorization).toBe(`Bearer ${LIVE.apiKey}`);
    for (const call of [...sandbox.calls, ...live.calls]) {
      expect(call.headers[PADDLE_API_VERSION_HEADER]).toBe(PADDLE_API_VERSION);
      expect(call.headers.Authorization).toMatch(/^Bearer pdl_/);
      expect(call.timeoutMs).toBe(PADDLE_REQUEST_TIMEOUT_MS);
    }
  });

  it("sends exactly one one-time item and the two custom data keys, and nothing else", async () => {
    const { calls } = await create(answer(transaction()));
    const body = JSON.parse(calls[0]?.body ?? "{}") as Record<string, unknown>;
    // Deep equality on purpose: this is the whole body, so no account, scan, report, address or
    // URL can be added to it without failing here.
    expect(body).toEqual({
      items: [{ price_id: PRICE_ID, quantity: 1 }],
      custom_data: {
        [PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY]: CHECKOUT_SCHEMA_VERSION,
        [PADDLE_CUSTOM_DATA_INTENT_KEY]: INTENT_ID,
      },
      collection_mode: "automatic",
    });
  });

  it("returns only the identifier of a transaction this build validated completely", async () => {
    const { outcome } = await create(answer(transaction()));
    expect(outcome).toEqual({ status: "created", transactionId: TRANSACTION_ID });
    // Nothing else crosses this boundary: not the entity, not the amount, not the provider's words.
    expect(Object.keys(outcome).sort()).toEqual(["status", "transactionId"]);
  });

  it("accepts the price through either identifier the provider may fill in", async () => {
    // The item may name the price directly or only through the entity it embeds; both are the
    // configured price, and a payload that names neither is refused elsewhere.
    for (const item of [
      { price_id: PRICE_ID, quantity: 1 },
      { quantity: 1, price: { id: PRICE_ID } },
    ]) {
      const { outcome } = await create(answer(transaction({ items: [item] })));
      expect(outcome).toEqual({ status: "created", transactionId: TRANSACTION_ID });
    }
  });

  it("refuses to adopt an answer that is not this attempt's transaction", async () => {
    const items = transaction().items;
    for (const data of [
      // Not the price this deployment sells.
      transaction({ items: [{ price_id: `pri_${"c".repeat(26)}`, quantity: 1 }] }),
      // Two units, two items, or a recurring price.
      transaction({ items: [{ price_id: PRICE_ID, quantity: 2 }] }),
      transaction({ items: [...(items as unknown[]), ...(items as unknown[])] }),
      transaction({
        items: [{ price_id: PRICE_ID, quantity: 1, price: { id: PRICE_ID, billing_cycle: {} } }],
      }),
      // A subscription, a currency this catalogue does not sell, or a state that is not chargeable.
      transaction({ subscription_id: "sub_0123456789abcdefghijklmnop" }),
      transaction({ billing_period: { interval: "month" } }),
      transaction({ currency_code: "USD" }),
      transaction({ status: "draft" }),
      transaction({ status: "completed" }),
      // Another attempt's transaction: the custom data does not name this one.
      transaction({
        custom_data: {
          [PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY]: CHECKOUT_SCHEMA_VERSION,
          [PADDLE_CUSTOM_DATA_INTENT_KEY]: "another_intent",
        },
      }),
      // No custom data at all, or one of an older schema.
      transaction({ custom_data: null }),
      transaction({
        custom_data: {
          [PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY]: "0.0.1",
          [PADDLE_CUSTOM_DATA_INTENT_KEY]: INTENT_ID,
        },
      }),
      // An identifier of the wrong shape is not an identifier this build stores.
      transaction({ id: "txn_short" }),
    ]) {
      expect((await create(answer(data))).outcome).toEqual({ status: "ambiguous" });
    }
  });

  it("treats an unreadable, oversized or malformed answer as ambiguous, and never guesses", async () => {
    const cases: PaddleTransportResponse[] = [
      { status: 200, text: "not json", truncated: false },
      { status: 200, text: JSON.stringify({ id: TRANSACTION_ID }), truncated: false },
      { status: 200, text: JSON.stringify({ data: { id: TRANSACTION_ID } }), truncated: false },
      { status: 200, text: "{}", truncated: true },
      { status: 200, text: "x".repeat(PADDLE_MAX_RESPONSE_BYTES + 1), truncated: false },
      { status: 500, text: "", truncated: false },
      { status: 302, text: "", truncated: false },
      { status: 200, text: "", truncated: false },
    ];
    for (const response of cases) {
      const { outcome, calls } = await create(response);
      expect(outcome).toEqual({ status: "ambiguous" });
      // One attempt, one request: an unknown outcome is never resolved by trying again.
      expect(calls).toHaveLength(1);
    }
  });

  it("classifies a refused request as rejected, and a broken connection as ambiguous", async () => {
    for (const status of [400, 401, 403, 404, 409, 422, 429]) {
      const { outcome, calls } = await create({ status, text: "", truncated: false });
      expect(outcome).toEqual({ status: "rejected" });
      expect(calls).toHaveLength(1);
    }
    // A timeout, a refused connection, a DNS failure or a refused redirect: the request may have
    // been executed before the failure, so the outcome is unknown and nothing is retried.
    const { outcome, calls } = await create(() => Promise.reject(new Error("timeout")));
    expect(outcome).toEqual({ status: "ambiguous" });
    expect(calls).toHaveLength(1);
  });

  it("carries the credential only in the header, and never in an answer", async () => {
    const rejected = await create({ status: 401, text: "invalid api key", truncated: false });
    expect(JSON.stringify(rejected.outcome)).not.toContain(SANDBOX.apiKey);
    const ambiguous = await create(() => Promise.reject(new Error(`401 for ${SANDBOX.apiKey}`)));
    // An error thrown by the transport is discarded, not propagated: its message could hold a
    // credential or a provider address, and nothing here reads it.
    expect(JSON.stringify(ambiguous.outcome)).not.toContain(SANDBOX.apiKey);
    expect(ambiguous.outcome).toEqual({ status: "ambiguous" });
  });

  it("is inert until a transaction is created, and never follows a redirect", async () => {
    // Typed like the real one, so the recorded call keeps the arguments the adapter sent rather
    // than an empty tuple: what is asserted below is the shape of the request it built.
    const fetchStub = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ data: transaction() })),
    );
    vi.stubGlobal("fetch", fetchStub);
    const client = createPaddleCheckoutClient(SANDBOX);
    // Building the client performs no network call at all: the provider is reached only by a
    // request that is actually about to create a transaction.
    expect(fetchStub).not.toHaveBeenCalled();
    await client.createTransaction(INTENT_ID);
    expect(fetchStub).toHaveBeenCalledTimes(1);
    const init = fetchStub.mock.calls[0]?.[1];
    // A redirect is refused rather than followed, because following one would carry the credential
    // to a host this code never chose, and the deadline is the adapter's own short one.
    expect(init?.redirect).toBe("error");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(init?.method).toBe("POST");
  });
});
