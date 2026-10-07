import { createHash, createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  CHECKOUT_SCHEMA_VERSION,
  ENTITLEMENT_PRODUCT_CODE,
  PADDLE_API_BASE_URLS,
  PADDLE_CUSTOM_DATA_INTENT_KEY,
  PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY,
  PADDLE_WEBHOOK_SIGNATURE_HEADER,
  REPORT_UNLOCKED_AVAILABILITY_DAYS,
} from "@site-compliance/shared";
import type {
  CheckoutCompletionRequest,
  CheckoutCompletionResult,
  CheckoutEvent,
  CheckoutIntentDraft,
  CheckoutIntentMutationResult,
  CheckoutIntentOpenResult,
  ScanRepository,
} from "@site-compliance/database";
import type {
  PaddleCheckoutConfig,
  PaddleWebhookResultCode,
  ReportEntitlement,
} from "@site-compliance/shared";
import type { CheckoutStore } from "./store";
import type { CheckoutLogRecord } from "./log";
import {
  PADDLE_WEBHOOK_MAX_BYTES,
  createPaddleWebhookHandlers,
  verifyPaddleSignature,
} from "./paddle-webhook";

/**
 * The notification endpoint, entirely offline: every test signs its own body and injects its own
 * store, so what is proved here is the order of the endpoint's decisions — a signature over the
 * raw bytes, then a closed envelope, then a payload-level verdict, then one atomic completion —
 * and the shape of every answer. Nothing in this file reaches a provider, a database or a clock.
 */

const SECRET = `pdl_ntfset_${"c".repeat(30)}`;
const PRICE_ID = `pri_${"b".repeat(26)}`;
const TRANSACTION_ID = `txn_${"a".repeat(26)}`;
const OTHER_TRANSACTION_ID = `txn_${"d".repeat(26)}`;
const EVENT_ID = `evt_${"e".repeat(26)}`;
const INTENT_ID = "intent_opaque_id";
const ENTITLEMENT_ID = "entitlement-internal-id";
const EMAIL = "person@example.com";
const CUSTOMER_ID = `ctm_${"f".repeat(26)}`;
const CORRELATION = "correlation-test-1";
const NOW_MS = Date.parse("2026-10-07T09:00:00.000Z");
const NOW_SECONDS = Math.floor(NOW_MS / 1000);

const CLIENT_TOKEN = `test_${"c".repeat(27)}`;

const CONFIG: PaddleCheckoutConfig = {
  provider: "paddle",
  environment: "sandbox",
  apiKey: `pdl_sdbx_apikey_${"a".repeat(40)}`,
  priceId: PRICE_ID,
  webhookSecret: SECRET,
  clientToken: CLIENT_TOKEN,
  baseUrl: PADDLE_API_BASE_URLS.sandbox,
};

/** The transaction entity as a completed one-time charge of this catalogue's product. */
function transaction(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: TRANSACTION_ID,
    status: "completed",
    currency_code: "EUR",
    custom_data: {
      [PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY]: CHECKOUT_SCHEMA_VERSION,
      [PADDLE_CUSTOM_DATA_INTENT_KEY]: INTENT_ID,
    },
    subscription_id: null,
    billing_period: null,
    customer_id: CUSTOMER_ID,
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
    details: { totals: { total: "890", currency_code: "EUR" }, tax: { amount: "0" } },
    ...overrides,
  };
}

/** One notification body. The address travels in it the way a real one carries personal data. */
function notification(
  data: Record<string, unknown> = {},
  envelope: Record<string, unknown> = {},
): string {
  return JSON.stringify({
    event_id: EVENT_ID,
    notification_id: "ntf_0123456789abcdefghijklmnop",
    event_type: "transaction.completed",
    occurred_at: "2026-10-07T08:59:59.000Z",
    data: { ...transaction(), ...data, checkout_email: EMAIL },
    ...envelope,
  });
}

/** A well-formed `Paddle-Signature` for these exact bytes, as the provider would send it. */
function signature(body: string, secret = SECRET, ts = NOW_SECONDS): string {
  const hmac = createHmac("sha256", secret)
    .update(Buffer.concat([Buffer.from(`${ts}:`, "utf8"), Buffer.from(body, "utf8")]))
    .digest("hex");
  return `ts=${ts};h1=${hmac}`;
}

function entitled(): ReportEntitlement {
  return {
    id: ENTITLEMENT_ID,
    accountId: "account-1",
    scanId: "scan-1",
    productCode: ENTITLEMENT_PRODUCT_CODE,
    state: "active",
    grantedAt: new Date(NOW_MS).toISOString(),
    expiresAt: null,
    revokedAt: null,
    provider: "paddle",
    externalReference: TRANSACTION_ID,
    createdAt: new Date(NOW_MS).toISOString(),
    updatedAt: new Date(NOW_MS).toISOString(),
  };
}

const UNUSED = () => Promise.reject(new Error("this method is not part of the webhook path"));

/** One test's whole wiring: a store that records what it was asked, and a sink that records lines. */
function harness(
  options: {
    configuration?: (() => PaddleCheckoutConfig | null) | null;
    completion?: CheckoutCompletionResult | (() => Promise<CheckoutCompletionResult>);
    notification?:
      { status: "recorded" | "duplicate" } | (() => Promise<{ status: "recorded" | "duplicate" }>);
    storeAvailable?: boolean;
  } = {},
) {
  const records: CheckoutLogRecord[] = [];
  const completions: CheckoutCompletionRequest[] = [];
  const notifications: { event: CheckoutEvent; code: PaddleWebhookResultCode }[] = [];
  let storeLoads = 0;
  const store: CheckoutStore = {
    findEntitlement: UNUSED as ScanRepository["findEntitlement"],
    openCheckoutIntent: UNUSED as (draft: CheckoutIntentDraft) => Promise<CheckoutIntentOpenResult>,
    authorizeCheckoutIntent: UNUSED as (
      id: string,
      attemptSeconds: number,
    ) => Promise<CheckoutIntentMutationResult>,
    recordCheckoutIntentReady: UNUSED as (
      id: string,
      providerTransactionId: string,
    ) => Promise<CheckoutIntentMutationResult>,
    failCheckoutIntent: UNUSED as (
      id: string,
      code: "provider_rejected" | "ambiguous_creation",
    ) => Promise<CheckoutIntentMutationResult>,
    async recordCheckoutNotification(event, code) {
      notifications.push({ event, code });
      return typeof options.notification === "function"
        ? options.notification()
        : (options.notification ?? { status: "recorded" });
    },
    async completeCheckoutFromWebhook(request) {
      completions.push(request);
      if (typeof options.completion === "function") return options.completion();
      return options.completion ?? { status: "granted", entitlement: entitled() };
    },
  };
  const configuration =
    options.configuration === null ? () => null : (options.configuration ?? (() => CONFIG));
  const handlers = createPaddleWebhookHandlers(
    {
      configuration,
      loadStore: async () => {
        storeLoads++;
        return options.storeAvailable === false ? null : store;
      },
      resolveAccountId: async () => null,
    },
    {
      sink: (record) => records.push(record),
      now: () => NOW_MS,
      mintEntitlementId: () => ENTITLEMENT_ID,
    },
  );
  return { handlers, records, completions, notifications, storeLoads: () => storeLoads };
}

function post(
  body: string,
  headers: Record<string, string> = { [PADDLE_WEBHOOK_SIGNATURE_HEADER]: signature(body) },
): Request {
  return new Request("https://app.example.com/api/v1/webhooks/paddle", {
    method: "POST",
    headers: { "content-type": "application/json", "x-correlation-id": CORRELATION, ...headers },
    body,
  });
}

async function receive(
  body: string,
  options: Parameters<typeof harness>[0] = {},
  headers?: Record<string, string>,
) {
  const wiring = harness(options);
  const response = await wiring.handlers.receive(post(body, headers));
  return { ...wiring, response, payload: (await response.json()) as Record<string, unknown> };
}

describe("the Paddle notification endpoint", () => {
  it("grants from a signed, completed, matching notification and nothing else", async () => {
    const body = notification();
    const { response, payload, completions } = await receive(body);
    expect(response.status).toBe(200);
    expect(payload).toEqual({ outcome: "granted" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("X-Correlation-Id")).toBe(CORRELATION);
    // The account and the scan are not in this request at all: the completion carries the attempt
    // and the transaction, and the repository reads the rest back from the stored row.
    expect(completions).toHaveLength(1);
    expect(completions[0]).toEqual({
      event: {
        provider: "paddle",
        eventId: EVENT_ID,
        eventType: "transaction.completed",
        occurredAt: "2026-10-07T08:59:59.000Z",
        payloadSha256: createHash("sha256").update(body, "utf8").digest("hex"),
      },
      transactionId: TRANSACTION_ID,
      intentId: INTENT_ID,
      productCode: ENTITLEMENT_PRODUCT_CODE,
      verdict: { status: "grantable" },
      entitlementId: ENTITLEMENT_ID,
      expiresAt: new Date(
        NOW_MS + REPORT_UNLOCKED_AVAILABILITY_DAYS * 24 * 60 * 60 * 1000,
      ).toISOString(),
    });
  });

  it("refuses a missing, malformed, expired or wrong signature before anything else", async () => {
    const body = notification();
    const cases: (Record<string, string> | undefined)[] = [
      {},
      { [PADDLE_WEBHOOK_SIGNATURE_HEADER]: "" },
      { [PADDLE_WEBHOOK_SIGNATURE_HEADER]: "ts=;h1=" },
      { [PADDLE_WEBHOOK_SIGNATURE_HEADER]: `h1=${"0".repeat(64)}` },
      { [PADDLE_WEBHOOK_SIGNATURE_HEADER]: signature(body, "another-secret") },
      // Signed correctly, but past the five-second window and beyond it in the future as well.
      { [PADDLE_WEBHOOK_SIGNATURE_HEADER]: signature(body, SECRET, NOW_SECONDS - 6) },
      { [PADDLE_WEBHOOK_SIGNATURE_HEADER]: signature(body, SECRET, NOW_SECONDS + 6) },
      { [PADDLE_WEBHOOK_SIGNATURE_HEADER]: `ts=${NOW_SECONDS};h1=${"0".repeat(64)}` },
    ];
    for (const headers of cases) {
      const { response, payload, completions, storeLoads } = await receive(body, {}, headers);
      expect(response.status, JSON.stringify(headers)).toBe(401);
      expect(payload).toEqual({ error: "invalid_signature" });
      expect(completions).toHaveLength(0);
      // An unverified request never reaches the database: no pool is opened for it.
      expect(storeLoads()).toBe(0);
    }
  });

  it("verifies the bytes it was given, not a re-serialization of them", async () => {
    const body = notification();
    const tampered = body.replace('"quantity":1', '"quantity":2');
    expect(tampered).not.toBe(body);
    // A valid signature over the original body, carried next to a modified one.
    const { response } = await receive(
      tampered,
      {},
      {
        [PADDLE_WEBHOOK_SIGNATURE_HEADER]: signature(body),
      },
    );
    expect(response.status).toBe(401);
    // And the other way round: signed after the change, so it is accepted as what it is.
    const { response: accepted } = await receive(
      tampered,
      {},
      {
        [PADDLE_WEBHOOK_SIGNATURE_HEADER]: signature(tampered),
      },
    );
    expect(accepted.status).toBe(200);
  });

  it("accepts any signature of a rotating secret, and only a real one", async () => {
    const body = notification();
    const outgoing = "outgoing-secret";
    const rotate = (values: string[]) =>
      receive(
        body,
        {
          configuration: () => ({ ...CONFIG, webhookSecret: SECRET }),
          completion: { status: "granted", entitlement: entitled() },
        },
        { [PADDLE_WEBHOOK_SIGNATURE_HEADER]: `ts=${NOW_SECONDS};${values.join(";")}` },
      );
    // During a rotation the provider signs with both secrets; the deployment holds one of them, and
    // the value it does not hold must not make the notification fail.
    const rotated = await rotate([
      `h1=${createHmac("sha256", outgoing).update(`${NOW_SECONDS}:${body}`).digest("hex")}`,
      `h1=${createHmac("sha256", SECRET).update(`${NOW_SECONDS}:${body}`).digest("hex")}`,
    ]);
    expect(rotated.response.status).toBe(200);
    const neither = await rotate([
      `h1=${createHmac("sha256", outgoing).update(`${NOW_SECONDS}:${body}`).digest("hex")}`,
      `h1=${"0".repeat(64)}`,
    ]);
    expect(neither.response.status).toBe(401);
  });

  it("answers a replay without granting anything twice", async () => {
    for (const completion of [
      { status: "duplicate", code: "granted" } as const,
      { status: "already_granted", entitlement: entitled() } as const,
    ]) {
      const { response, payload } = await receive(notification(), { completion });
      expect(response.status).toBe(200);
      expect(payload).toEqual({
        outcome: completion.status === "duplicate" ? "duplicate" : "already_granted",
      });
    }
  });

  it("defers a completion that arrives before the attempt stored its transaction", async () => {
    const { response, payload, completions } = await receive(notification(), {
      completion: () => Promise.resolve({ status: "deferred", code: "unknown_transaction" }),
    });
    // The provider must send it again: answering 200 here would lose a payment.
    expect(response.status).toBe(503);
    expect(payload).toEqual({ error: "deferred" });
    expect(completions).toHaveLength(1);
  });

  it("records every valid but unactionable notification and grants nothing", async () => {
    const cases: {
      data?: Record<string, unknown>;
      envelope?: Record<string, unknown>;
      code: PaddleWebhookResultCode;
      completion: CheckoutCompletionResult;
      /** Which of the two writing paths answers: the inbox, or the atomic completion. */
      channel: "inbox" | "completion";
    }[] = [
      // A lifecycle event this build deliberately does not act on.
      {
        envelope: { event_type: "transaction.created" },
        code: "ignored_type",
        completion: { status: "ignored", code: "ignored_type" },
        channel: "inbox",
      },
      // Custom data that names another attempt, or none at all: the notification cannot be matched
      // to an attempt, so it never becomes an attempt to grant from.
      {
        data: { custom_data: null },
        code: "intent_conflict",
        completion: { status: "ignored", code: "intent_conflict" },
        channel: "inbox",
      },
      // A completed transaction this deployment never stored.
      {
        data: { id: OTHER_TRANSACTION_ID },
        code: "unknown_transaction",
        completion: { status: "ignored", code: "unknown_transaction" },
        channel: "completion",
      },
      // An attempt that never stored a transaction: access is never granted from a guess.
      {
        code: "intent_not_grantable",
        completion: { status: "ignored", code: "intent_not_grantable" },
        channel: "completion",
      },
      // The scan's owner or the product no longer matches the attempt.
      {
        code: "product_mismatch",
        completion: { status: "ignored", code: "product_mismatch" },
        channel: "completion",
      },
    ];
    for (const testCase of cases) {
      const { response, payload, notifications, completions, storeLoads } = await receive(
        notification(testCase.data, testCase.envelope),
        { completion: testCase.completion },
      );
      expect(response.status).toBe(200);
      expect(payload).toEqual({ outcome: "ignored" });
      if (testCase.channel === "inbox") {
        expect(notifications).toEqual([
          { event: expect.objectContaining({ eventId: EVENT_ID }), code: testCase.code },
        ]);
        expect(completions).toHaveLength(0);
      } else {
        expect(notifications).toHaveLength(0);
        expect(completions).toHaveLength(1);
      }
      expect(storeLoads()).toBe(1);
    }
  });

  it("ignores an event type this build does not recognise, without writing anything", async () => {
    const { response, payload, notifications, completions } = await receive(
      notification({}, { event_type: "subscription.imported" }),
    );
    expect(response.status).toBe(200);
    expect(payload).toEqual({ outcome: "ignored" });
    // Not even the inbox holds it: an unknown type is not a notification this deployment keeps.
    expect(notifications).toHaveLength(0);
    expect(completions).toHaveLength(0);
  });

  it("refuses a payload-level mismatch, whichever attempt it names", async () => {
    const items = transaction().items as unknown[];
    const rejected: Record<string, unknown>[] = [
      // Not the configured price, through either identifier the payload may name it by.
      { items: [{ price_id: `pri_${"c".repeat(26)}`, quantity: 1 }] },
      { items: [{ price_id: null, quantity: 1, price: { id: `pri_${"c".repeat(26)}` } }] },
      { items: [{ quantity: 1, price: { id: `pri_${"c".repeat(26)}` } }] },
      // Not one unit, not one item.
      { items: [{ price_id: PRICE_ID, quantity: 2 }] },
      { items: [...items, ...items] },
      { items: [] },
      // Not this catalogue's currency, in the item or in the provider's totals.
      { currency_code: "USD" },
      {
        items: [
          {
            price_id: PRICE_ID,
            quantity: 1,
            price: { id: PRICE_ID, unit_price: { amount: "890", currency_code: "USD" } },
          },
        ],
      },
      { details: { totals: { total: "890", currency_code: "USD" } } },
      // Not 890 minor units.
      {
        items: [
          {
            price_id: PRICE_ID,
            quantity: 1,
            price: { id: PRICE_ID, unit_price: { amount: "790", currency_code: "EUR" } },
          },
        ],
      },
      // A recurring purchase is a different product.
      { subscription_id: `sub_${"a".repeat(26)}` },
      { billing_period: { interval: "month" } },
      {
        items: [
          {
            price_id: PRICE_ID,
            quantity: 1,
            price: { id: PRICE_ID, billing_cycle: { interval: "month" } },
          },
        ],
      },
      // The money was never captured.
      { status: "draft" },
      { status: "ready" },
      { status: "canceled" },
      { status: "past_due" },
    ];
    for (const overrides of rejected) {
      const { response, completions } = await receive(notification(overrides), {
        completion: { status: "ignored", code: "amount_mismatch" },
      });
      expect(response.status).toBe(200);
      // The verdict is decided before any row is read, and it is never `grantable`.
      expect(completions[0]?.verdict).toEqual({ status: "rejected", code: "amount_mismatch" });
    }
    // The accepted reading, for contrast: the same shape, unreduced.
    const { completions } = await receive(notification(), {
      completion: { status: "ignored", code: "amount_mismatch" },
    });
    expect(completions[0]?.verdict).toEqual({ status: "grantable" });
  });

  it("refuses a body it cannot read as a notification, after the signature verified", async () => {
    const cases = [
      "{",
      "",
      JSON.stringify({ event_id: EVENT_ID }),
      JSON.stringify({
        event_id: "not-an-event",
        event_type: "transaction.completed",
        occurred_at: "2026-10-07T08:59:59.000Z",
        data: {},
      }),
      JSON.stringify({
        event_id: EVENT_ID,
        event_type: "transaction.completed",
        occurred_at: "yesterday",
        data: {},
      }),
      // A completed transaction whose entity is not the one this build reads.
      notification({ status: "an-unknown-state" }),
      notification({ items: "not a list" }),
      notification({ id: "txn_short" as unknown as string }),
    ];
    for (const body of cases) {
      const { response, payload, completions } = await receive(body);
      expect([400, 200]).toContain(response.status);
      if (response.status === 400) expect(payload).toEqual({ error: "invalid_payload" });
      // A transaction that cannot be read is settled as an amount mismatch, never as a grant.
      else expect(payload).toEqual({ outcome: "ignored" });
      // Whatever the path, none of them ever reached a grantable verdict.
      expect(completions.filter((entry) => entry.verdict.status === "grantable")).toEqual([]);
    }
  });

  it("bounds the raw body before it parses anything", async () => {
    const oversized = JSON.stringify({ pad: "x".repeat(PADDLE_WEBHOOK_MAX_BYTES) });
    const byLength = await receive(oversized);
    expect(byLength.response.status).toBe(413);
    expect(byLength.payload).toEqual({ error: "payload_too_large" });
    expect(byLength.storeLoads()).toBe(0);
    // The same body without a length header: the reader stops at its cap and the request dies
    // there, rather than being read into memory and then refused.
    const request = new Request("https://app.example.com/api/v1/webhooks/paddle", {
      method: "POST",
      body: oversized,
    });
    request.headers.delete("content-length");
    const wiring = harness();
    const response = await wiring.handlers.receive(request);
    expect(response.status).toBe(413);
    expect(wiring.storeLoads()).toBe(0);
  });

  it("answers a deployment with no provider, or no database, without granting anything", async () => {
    const disabled = harness({ configuration: null });
    const disabledResponse = await disabled.handlers.receive(post(notification()));
    expect(disabledResponse.status).toBe(404);
    // Indistinguishable from an endpoint that does not exist: no body at all.
    expect(await disabledResponse.text()).toBe("");
    expect(disabled.storeLoads()).toBe(0);

    const broken = await receive(notification(), { storeAvailable: false });
    expect(broken.response.status).toBe(503);
    expect(broken.payload).toEqual({ error: "unavailable" });

    // A configuration that cannot even be read is answered exactly like an absent one.
    const incoherent = harness({
      configuration: () => {
        throw new Error("Invalid environment fields: PADDLE_API_KEY");
      },
    });
    expect((await incoherent.handlers.receive(post(notification()))).status).toBe(404);
    expect(incoherent.storeLoads()).toBe(0);
  });

  it("answers a storage failure with a 5xx, so the provider sends the notification again", async () => {
    const failing = await receive(notification(), {
      completion: () => Promise.reject(new Error("connection terminated")),
    });
    expect(failing.response.status).toBe(503);
    expect(failing.payload).toEqual({ error: "unavailable" });

    const inboxFailing = await receive(notification({}, { event_type: "transaction.created" }), {
      notification: () => Promise.reject(new Error("connection terminated")),
    });
    expect(inboxFailing.response.status).toBe(503);
    expect(inboxFailing.payload).toEqual({ error: "unavailable" });
  });

  it("keeps no raw payload, no personal data and no secret, in storage or in a log line", async () => {
    const body = notification();
    const { records, completions, notifications } = await receive(body);
    // What storage is given is an allowlist: an event id, a type, an instant and a digest.
    const stored = JSON.stringify([...completions.map((entry) => entry.event), ...notifications]);
    for (const secret of [
      SECRET,
      EMAIL,
      CUSTOMER_ID,
      TRANSACTION_ID,
      INTENT_ID,
      "checkout_email",
    ]) {
      expect(stored).not.toContain(secret);
    }
    const written = JSON.stringify(completions);
    expect(written).not.toContain(EMAIL);
    expect(written).not.toContain(CUSTOMER_ID);
    expect(written).not.toContain(body);

    // Every line is the closed shape, and no field of it can carry anything else.
    expect(records.length).toBeGreaterThan(0);
    for (const record of records) {
      expect(record.message).toMatch(
        /^checkout\.(intent|webhook) outcome:[a-z_]+ code:[a-z_]+ env:(sandbox|live|none) duration:\d+\.\d{3}s correlation:[A-Za-z0-9_-]+$/,
      );
      for (const secret of [
        SECRET,
        EMAIL,
        CUSTOMER_ID,
        TRANSACTION_ID,
        INTENT_ID,
        body,
        `ts=${NOW_SECONDS}`,
        CONFIG.apiKey,
        "890",
      ])
        expect(record.message).not.toContain(secret);
    }
    expect(records.at(-1)?.message).toContain(
      "checkout.webhook outcome:granted code:granted env:sandbox",
    );
  });
});

describe("the signature verifier on its own", () => {
  const body = Buffer.from(notification(), "utf8");

  it("accepts only a signature over these exact bytes and this exact secret", () => {
    const header = signature(body.toString());
    expect(verifyPaddleSignature({ header, body, secret: SECRET, nowSeconds: NOW_SECONDS })).toBe(
      true,
    );
    expect(
      verifyPaddleSignature({
        header,
        body: Buffer.concat([body, Buffer.from(" ")]),
        secret: SECRET,
        nowSeconds: NOW_SECONDS,
      }),
    ).toBe(false);
    expect(
      verifyPaddleSignature({ header, body, secret: `${SECRET}x`, nowSeconds: NOW_SECONDS }),
    ).toBe(false);
    expect(
      verifyPaddleSignature({ header, body, secret: SECRET, nowSeconds: NOW_SECONDS + 6 }),
    ).toBe(false);
    expect(
      verifyPaddleSignature({ header: null, body, secret: SECRET, nowSeconds: NOW_SECONDS }),
    ).toBe(false);
    // A signature of the right length that is simply wrong, including one differing in a single
    // byte: the comparison is over the whole value.
    const wrong = signature(body.toString()).replace(/h1=./, "h1=0");
    expect(
      verifyPaddleSignature({ header: wrong, body, secret: SECRET, nowSeconds: NOW_SECONDS }),
    ).toBe(false);
  });
});
