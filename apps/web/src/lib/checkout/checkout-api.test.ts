import { describe, expect, it } from "vitest";
import {
  CHECKOUT_API_VERSION,
  CHECKOUT_INTENT_ATTEMPT_SECONDS,
  ENTITLEMENT_PRODUCT_CODE,
  PADDLE_API_BASE_URLS,
} from "@site-compliance/shared";
import type {
  CheckoutIntentDraft,
  CheckoutIntentMutationResult,
  CheckoutIntentOpenResult,
} from "@site-compliance/database";
import type {
  CheckoutIntent,
  PaddleCheckoutConfig,
  ReportEntitlement,
} from "@site-compliance/shared";
import type { CheckoutLogRecord } from "./log";
import type { CheckoutStore } from "./store";
import { MAX_CHECKOUT_BODY_BYTES, createCheckoutHandlers } from "./checkout-api";
import type { PaddleCheckoutClient, PaddleCreateOutcome } from "./paddle-client";

/**
 * The checkout route, entirely offline: the gate, the store and the provider client are all
 * injected, so what is proved here is the order of its decisions — configuration, session,
 * ownership, one attempt, one provider call — and the exact bytes of every answer. The transport is
 * never reached: the client in these tests is a script, and the one test that could call the
 * provider asserts that it was called exactly once, or not at all.
 */

const PRICE_ID = `pri_${"b".repeat(26)}`;
const TRANSACTION_ID = `txn_${"a".repeat(26)}`;
const INTENT_ID = "intent_opaque_id";
const ACCOUNT_ID = "account-1";
const SCAN_ID = "scan_0123456789abcdefghijklmnop";
const CLIENT_TOKEN = `test_${"c".repeat(27)}`;

const CONFIG: PaddleCheckoutConfig = {
  provider: "paddle",
  environment: "sandbox",
  apiKey: `pdl_sdbx_apikey_${"a".repeat(40)}`,
  priceId: PRICE_ID,
  webhookSecret: `pdl_ntfset_${"d".repeat(30)}`,
  clientToken: CLIENT_TOKEN,
  baseUrl: PADDLE_API_BASE_URLS.sandbox,
};

function intent(overrides: Partial<CheckoutIntent> = {}): CheckoutIntent {
  return {
    id: INTENT_ID,
    accountId: ACCOUNT_ID,
    scanId: SCAN_ID,
    productCode: ENTITLEMENT_PRODUCT_CODE,
    provider: "paddle",
    status: "pending",
    providerTransactionId: null,
    errorCode: null,
    createdAt: "2026-10-07T09:00:00.000Z",
    updatedAt: "2026-10-07T09:00:00.000Z",
    expiresAt: "2026-10-07T09:02:00.000Z",
    ...overrides,
  };
}

function activeEntitlement(): ReportEntitlement {
  return {
    id: "entitlement-1",
    accountId: ACCOUNT_ID,
    scanId: SCAN_ID,
    productCode: ENTITLEMENT_PRODUCT_CODE,
    state: "active",
    grantedAt: "2026-10-01T09:00:00.000Z",
    expiresAt: null,
    revokedAt: null,
    provider: "paddle",
    externalReference: TRANSACTION_ID,
    createdAt: "2026-10-01T09:00:00.000Z",
    updatedAt: "2026-10-01T09:00:00.000Z",
  };
}

const UNUSED = () => Promise.reject(new Error("this method is not part of the checkout path"));

interface HarnessOptions {
  configuration?: (() => PaddleCheckoutConfig | null) | null;
  entitlement?: ReportEntitlement | null;
  open?: CheckoutIntentOpenResult;
  authorize?: CheckoutIntentMutationResult;
  ready?: CheckoutIntentMutationResult;
  fail?: CheckoutIntentMutationResult;
  outcome?: PaddleCreateOutcome;
  accountId?: string | null;
  storeAvailable?: boolean;
  resolutionThrows?: boolean;
  openThrows?: boolean;
}

/** One test's whole wiring: recorded store calls, a scripted provider and a recorded sink. */
function harness(options: HarnessOptions = {}) {
  const records: CheckoutLogRecord[] = [];
  const calls: string[] = [];
  const clientCalls: { intentId: string; config: PaddleCheckoutConfig }[] = [];
  const drafts: CheckoutIntentDraft[] = [];
  let storeLoads = 0;
  const store: CheckoutStore = {
    async findEntitlement(accountId, scanId, productCode) {
      calls.push(`findEntitlement:${accountId}:${scanId}:${productCode}`);
      return options.entitlement ?? null;
    },
    async openCheckoutIntent(draft) {
      drafts.push(draft);
      calls.push(`open:${draft.id}`);
      if (options.openThrows === true) throw new Error("connection terminated unexpectedly");
      return options.open ?? { status: "reserved", intent: intent({ id: draft.id }) };
    },
    async authorizeCheckoutIntent(id) {
      calls.push(`authorize:${id}`);
      return options.authorize ?? { status: "updated", intent: intent({ id, status: "creating" }) };
    },
    async recordCheckoutIntentReady(id, providerTransactionId) {
      calls.push(`ready:${id}:${providerTransactionId}`);
      return options.ready ?? { status: "updated", intent: intent({ id, status: "ready" }) };
    },
    async failCheckoutIntent(id, code) {
      calls.push(`fail:${id}:${code}`);
      return options.fail ?? { status: "updated", intent: intent({ id, status: "failed" }) };
    },
    recordCheckoutNotification: UNUSED as CheckoutStore["recordCheckoutNotification"],
    completeCheckoutFromWebhook: UNUSED as CheckoutStore["completeCheckoutFromWebhook"],
  };
  const configuration =
    options.configuration === null ? () => null : (options.configuration ?? (() => CONFIG));
  const handlers = createCheckoutHandlers(
    {
      configuration,
      loadStore: async () => {
        storeLoads++;
        return options.storeAvailable === false ? null : store;
      },
      resolveAccountId: async () => {
        if (options.resolutionThrows === true) throw new Error("session store unreachable");
        return options.accountId === undefined ? ACCOUNT_ID : options.accountId;
      },
    },
    {
      createClient: (config): PaddleCheckoutClient => ({
        async createTransaction(intentId) {
          clientCalls.push({ intentId, config });
          return options.outcome ?? { status: "created", transactionId: TRANSACTION_ID };
        },
      }),
      mintIntentId: () => INTENT_ID,
      sink: (record) => records.push(record),
      now: () => Date.parse("2026-10-07T09:00:00.000Z"),
    },
  );
  return { handlers, records, calls, clientCalls, drafts, storeLoads: () => storeLoads };
}

type Options = HarnessOptions;

function request(
  body?: string,
  headers: Record<string, string> = { "content-type": "application/json" },
): Request {
  return new Request("https://app.example.com/api/v1/scans/x/checkout", {
    method: "POST",
    headers,
    ...(body === undefined ? {} : { body }),
  });
}

async function create(scanId: unknown = SCAN_ID, options: Options = {}, body?: string) {
  const wiring = harness(options);
  const response = await wiring.handlers.create(request(body), scanId);
  return { ...wiring, response, payload: (await response.json()) as Record<string, unknown> };
}

describe("the checkout route", () => {
  it("starts one attempt and returns only the browser's half of it", async () => {
    const { response, payload, calls, clientCalls, drafts, storeLoads } = await create();
    expect(response.status).toBe(200);
    // The whole answer: a version, a status, a transaction, an environment and the publishable
    // token Paddle.js is initialized with. No price, no credential, no custom data, no provider
    // response and no URL of the provider's.
    expect(payload).toEqual({
      apiVersion: CHECKOUT_API_VERSION,
      status: "ready",
      transactionId: TRANSACTION_ID,
      environment: "sandbox",
      clientToken: CLIENT_TOKEN,
    });
    expect(Object.keys(payload).sort()).toEqual([
      "apiVersion",
      "clientToken",
      "environment",
      "status",
      "transactionId",
    ]);
    // The token is the only Paddle value in the answer and the only one a browser may hold: the
    // API key and the notification secret never leave this process, whatever the client sends.
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain(CONFIG.apiKey);
    expect(serialized).not.toContain(CONFIG.webhookSecret);
    expect(serialized).not.toContain(CONFIG.priceId);
    expect(serialized).not.toContain(CONFIG.baseUrl);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    // The account and the scan come from the session and the path — never from the body, which is
    // empty and refused when it is not.
    expect(drafts).toEqual([
      {
        id: INTENT_ID,
        accountId: ACCOUNT_ID,
        scanId: SCAN_ID,
        productCode: ENTITLEMENT_PRODUCT_CODE,
        provider: "paddle",
        attemptSeconds: CHECKOUT_INTENT_ATTEMPT_SECONDS,
      },
    ]);
    // Order is the contract: the attempt is authorized — committed as `creating` — before the
    // provider is called, so a crash can never hide whether a transaction could exist.
    expect(calls).toEqual([
      `findEntitlement:${ACCOUNT_ID}:${SCAN_ID}:${ENTITLEMENT_PRODUCT_CODE}`,
      `open:${INTENT_ID}`,
      `authorize:${INTENT_ID}`,
      `ready:${INTENT_ID}:${TRANSACTION_ID}`,
    ]);
    expect(clientCalls).toEqual([{ intentId: INTENT_ID, config: CONFIG }]);
    expect(storeLoads()).toBe(1);
    expect(JSON.stringify(payload)).not.toContain(CONFIG.apiKey);
    expect(JSON.stringify(payload)).not.toContain(PRICE_ID);
    expect(JSON.stringify(payload)).not.toContain(CONFIG.webhookSecret);
  });

  it("refuses any body at all, because the request carries nothing", async () => {
    for (const body of [
      JSON.stringify({ price: "1", currency: "EUR" }),
      JSON.stringify({ productCode: "anything" }),
      JSON.stringify({ accountId: ACCOUNT_ID }),
      JSON.stringify({ priceId: PRICE_ID }),
      JSON.stringify({ transactionId: TRANSACTION_ID }),
      JSON.stringify({ email: "person@example.com" }),
      JSON.stringify({ scanId: SCAN_ID }),
      JSON.stringify([]),
      JSON.stringify("x"),
      "{",
      "   ",
    ]) {
      const { response, payload, calls, storeLoads } = await create(SCAN_ID, {}, body);
      // A whitespace body is the empty body and is accepted; everything else is a request this
      // build refuses instead of ignoring, because no key of it is ever read.
      const rejected = body.trim().length > 0;
      expect(response.status, body).toBe(rejected ? 400 : 200);
      if (rejected) {
        expect(payload).toEqual({ apiVersion: CHECKOUT_API_VERSION, error: "invalid_request" });
        expect(storeLoads()).toBe(0);
      }
      expect(calls.some((call) => call.startsWith("open:"))).toBe(!rejected);
    }
  });

  it("accepts the empty body and the empty object, which are the same request", async () => {
    for (const body of [undefined, "", "  ", "{}"]) {
      const { response, payload, drafts } = await create(SCAN_ID, {}, body);
      expect(response.status, JSON.stringify(body)).toBe(200);
      expect(payload).toEqual(expect.objectContaining({ status: "ready" }));
      expect(drafts).toHaveLength(1);
    }
  });

  it("refuses a body larger than the contract's own limit before reading it", async () => {
    const { response, payload, storeLoads, clientCalls } = await create(
      SCAN_ID,
      {},
      JSON.stringify({ pad: "x".repeat(MAX_CHECKOUT_BODY_BYTES) }),
    );
    expect(response.status).toBe(400);
    expect(payload).toEqual({ apiVersion: CHECKOUT_API_VERSION, error: "invalid_request" });
    expect(storeLoads()).toBe(0);
    expect(clientCalls).toHaveLength(0);
  });

  it("requires a verified session, and answers a broken one like an absent one", async () => {
    for (const options of [{ accountId: null }, { resolutionThrows: true }] as Options[]) {
      const { response, payload, storeLoads, clientCalls } = await create(SCAN_ID, options);
      expect(response.status).toBe(401);
      expect(payload).toEqual({
        apiVersion: CHECKOUT_API_VERSION,
        error: "authentication_required",
      });
      // Nothing about the scan is read, so its existence is not enumerable to an anonymous caller.
      expect(storeLoads()).toBe(0);
      expect(clientCalls).toHaveLength(0);
    }
  });

  it("answers another account's scan exactly like one that does not exist", async () => {
    const { response, payload, clientCalls } = await create(SCAN_ID, {
      open: { status: "not_found" },
    });
    expect(response.status).toBe(404);
    expect(payload).toEqual({ apiVersion: CHECKOUT_API_VERSION, error: "not_found" });
    expect(clientCalls).toHaveLength(0);
    // A malformed or absent identifier is the same answer, decided before any query is sent.
    for (const value of ["scan id with spaces", "x".repeat(200), "", null, {}, 42]) {
      const malformed = await create(value, { open: { status: "reserved", intent: intent() } });
      expect(malformed.response.status, JSON.stringify(value)).toBe(404);
      expect(malformed.payload).toEqual({ apiVersion: CHECKOUT_API_VERSION, error: "not_found" });
      expect(malformed.storeLoads()).toBe(0);
      expect(malformed.clientCalls).toHaveLength(0);
    }
  });

  it("refuses a scan that has no finished report, or whose provider is unreachable", async () => {
    const notSellable = await create(SCAN_ID, { open: { status: "not_sellable" } });
    expect(notSellable.response.status).toBe(503);
    expect(notSellable.payload).toEqual({
      apiVersion: CHECKOUT_API_VERSION,
      error: "checkout_unavailable",
    });
    expect(notSellable.clientCalls).toHaveLength(0);

    const noStore = await create(SCAN_ID, { storeAvailable: false });
    expect(noStore.response.status).toBe(503);
    expect(noStore.payload).toEqual({
      apiVersion: CHECKOUT_API_VERSION,
      error: "checkout_unavailable",
    });
    expect(noStore.clientCalls).toHaveLength(0);
  });

  it("refuses to sell a report that is already unlocked, without calling anybody", async () => {
    const { response, payload, calls, clientCalls } = await create(SCAN_ID, {
      entitlement: activeEntitlement(),
    });
    expect(response.status).toBe(200);
    expect(payload).toEqual({
      apiVersion: CHECKOUT_API_VERSION,
      status: "already_unlocked",
      environment: "sandbox",
    });
    // No attempt is opened and no transaction is created: the same report is never sold twice.
    expect(calls).toEqual([`findEntitlement:${ACCOUNT_ID}:${SCAN_ID}:${ENTITLEMENT_PRODUCT_CODE}`]);
    expect(clientCalls).toHaveLength(0);
    // An entitlement that is not active unlocks nothing, so the attempt proceeds.
    const expired = await create(SCAN_ID, {
      entitlement: { ...activeEntitlement(), state: "expired" },
    });
    expect(expired.payload.status).toBe("ready");
  });

  it("answers a second click with the transaction that already exists, and never a second one", async () => {
    // The stored attempt already holds a provider transaction: it is returned as it is.
    const reusable = await create(SCAN_ID, {
      open: {
        status: "reusable",
        intent: intent({ status: "ready", providerTransactionId: TRANSACTION_ID }),
      },
    });
    expect(reusable.payload).toEqual({
      apiVersion: CHECKOUT_API_VERSION,
      status: "ready",
      transactionId: TRANSACTION_ID,
      environment: "sandbox",
      clientToken: CLIENT_TOKEN,
    });
    expect(reusable.clientCalls).toHaveLength(0);
    expect(reusable.calls).toEqual([
      `findEntitlement:${ACCOUNT_ID}:${SCAN_ID}:${ENTITLEMENT_PRODUCT_CODE}`,
      `open:${INTENT_ID}`,
    ]);

    // The first click is still inside its window: nothing is created, nothing is retried.
    const inFlight = await create(SCAN_ID, { open: { status: "in_progress" } });
    expect(inFlight.response.status).toBe(409);
    expect(inFlight.payload).toEqual({
      apiVersion: CHECKOUT_API_VERSION,
      error: "intent_in_progress",
    });
    expect(inFlight.clientCalls).toHaveLength(0);
    expect(inFlight.storeLoads()).toBe(1);
  });

  it("never retries an attempt whose outcome is unknown, and never hands it over", async () => {
    // The provider refused the request itself: nothing was created, so the attempt is closed as
    // reusable by a later one and no transaction is created here.
    const rejected = await create(SCAN_ID, { outcome: { status: "rejected" } });
    expect(rejected.response.status).toBe(503);
    expect(rejected.clientCalls).toHaveLength(1);
    expect(rejected.calls.at(-1)).toBe(`fail:${INTENT_ID}:provider_rejected`);

    // The answer never arrived: a transaction may exist, so the attempt is closed as ambiguous and
    // nothing is retried — not now, and not by the next request either.
    const ambiguous = await create(SCAN_ID, { outcome: { status: "ambiguous" } });
    expect(ambiguous.response.status).toBe(503);
    expect(ambiguous.payload).toEqual({
      apiVersion: CHECKOUT_API_VERSION,
      error: "checkout_unavailable",
    });
    expect(ambiguous.clientCalls).toHaveLength(1);
    expect(ambiguous.calls.at(-1)).toBe(`fail:${INTENT_ID}:ambiguous_creation`);

    // A later request finds that same attempt: it is answered without calling the provider again,
    // and it stays that way until an operator has reconciled it.
    const later = await create(SCAN_ID, {
      open: {
        status: "ambiguous",
        intent: intent({ status: "failed", errorCode: "ambiguous_creation" }),
      },
    });
    expect(later.response.status).toBe(503);
    expect(later.payload).toEqual({
      apiVersion: CHECKOUT_API_VERSION,
      error: "checkout_unavailable",
    });
    expect(later.clientCalls).toHaveLength(0);
    expect(later.calls).toEqual([
      `findEntitlement:${ACCOUNT_ID}:${SCAN_ID}:${ENTITLEMENT_PRODUCT_CODE}`,
      `open:${INTENT_ID}`,
    ]);

    // A transaction that exists but could not be stored is not handed to a browser either,
    // because nothing could match it back to an attempt, and it is not tried again.
    const unstorable = await create(SCAN_ID, {
      ready: { status: "not_found" },
    });
    expect(unstorable.response.status).toBe(503);
    expect(unstorable.payload).toEqual({
      apiVersion: CHECKOUT_API_VERSION,
      error: "checkout_unavailable",
    });
    expect(unstorable.clientCalls).toHaveLength(1);

    // A stored attempt whose transaction is missing, or already completed, is never re-created.
    for (const stored of [
      intent({ status: "ready", providerTransactionId: null }),
      intent({ status: "completed", providerTransactionId: TRANSACTION_ID }),
      intent({ status: "failed", errorCode: "ambiguous_creation", providerTransactionId: null }),
    ]) {
      const refused = await create(SCAN_ID, { open: { status: "reusable", intent: stored } });
      expect(refused.response.status).toBe(503);
      expect(refused.payload).toEqual({
        apiVersion: CHECKOUT_API_VERSION,
        error: "checkout_unavailable",
      });
      expect(refused.clientCalls).toHaveLength(0);
    }
  });

  it("refuses to start a checkout whose configuration it cannot read", async () => {
    for (const options of [
      { configuration: null },
      {
        configuration: () => {
          throw new Error("Invalid environment fields: PADDLE_API_KEY");
        },
      },
    ] as Options[]) {
      const { response, payload, storeLoads, clientCalls } = await create(SCAN_ID, options);
      expect(response.status).toBe(503);
      expect(payload).toEqual({
        apiVersion: CHECKOUT_API_VERSION,
        error: "checkout_not_configured",
      });
      expect(storeLoads()).toBe(0);
      expect(clientCalls).toHaveLength(0);
    }
  });

  it("creates no transaction for a deployment whose browser half has no publishable token", async () => {
    // Without a token no page can open a checkout for anything this route would create: the
    // transaction would be a chargeable object nobody could complete, so it is never created. The
    // capability reports this deployment as `server_only`, and a client that presses anyway — or
    // one that simply has a stale page — gets the same sanitized refusal as an unconfigured one.
    const { response, payload, storeLoads, clientCalls, records } = await create(SCAN_ID, {
      configuration: () => ({ ...CONFIG, clientToken: null }),
    });
    expect(response.status).toBe(503);
    expect(payload).toEqual({
      apiVersion: CHECKOUT_API_VERSION,
      error: "checkout_not_configured",
    });
    expect(storeLoads()).toBe(0);
    expect(clientCalls).toHaveLength(0);
    // The refusal is logged as a configuration outcome, and the line names the environment it was
    // read from: nothing is retried, and nothing about the missing value is written down.
    expect(records).toHaveLength(1);
    expect(records[0]?.message).toMatch(/outcome:not_configured code:none env:sandbox /);
  });

  it("refuses a state the repository would not move, without calling the provider", async () => {
    const notAuthorized = await create(SCAN_ID, { authorize: { status: "invalid_state" } });
    expect(notAuthorized.response.status).toBe(503);
    expect(notAuthorized.clientCalls).toHaveLength(0);

    const notFound = await create(SCAN_ID, { authorize: { status: "not_found" } });
    expect(notFound.response.status).toBe(503);
    expect(notFound.clientCalls).toHaveLength(0);
  });

  it("answers a storage failure with a sanitized unavailability, and logs only closed values", async () => {
    const { response, payload, records, clientCalls } = await create(SCAN_ID, { openThrows: true });
    expect(response.status).toBe(503);
    expect(payload).toEqual({ apiVersion: CHECKOUT_API_VERSION, error: "checkout_unavailable" });
    // The provider is never called for an attempt that was not stored.
    expect(clientCalls).toHaveLength(0);
    expect(records).toHaveLength(1);
    // Every line is the closed shape, and no credential, price, identifier or provider message is
    // in it: the line carries what this layer decided, never what the database said.
    for (const record of records) {
      expect(record.message).toMatch(
        /^checkout\.intent outcome:[a-z_]+ code:(none|provider_rejected|ambiguous_creation|[a-z_]+) env:(sandbox|live|none) duration:\d+\.\d{3}s correlation:[A-Za-z0-9_-]+$/,
      );
      for (const secret of [
        CONFIG.apiKey,
        PRICE_ID,
        CONFIG.webhookSecret,
        INTENT_ID,
        ACCOUNT_ID,
        SCAN_ID,
        "connection terminated",
      ])
        expect(record.message).not.toContain(secret);
    }
  });
});
