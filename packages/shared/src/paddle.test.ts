import { describe, expect, it } from "vitest";
import {
  PADDLE_API_BASE_URLS,
  PADDLE_API_VERSION,
  PADDLE_CAPTURED_TRANSACTION_STATUSES,
  PADDLE_CUSTOM_DATA_INTENT_KEY,
  PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY,
  PADDLE_HANDLED_EVENT_TYPE,
  PADDLE_SIGNATURE_TOLERANCE_SECONDS,
  isPaddleApiKeyForEnvironment,
  isPaddleSignatureFresh,
  paddleCreateTransactionRequestSchema,
  paddleEventIdSchema,
  paddlePriceIdSchema,
  paddleStoredEventSchema,
  paddleTransactionEnvelopeSchema,
  paddleTransactionIdSchema,
  parsePaddleSignatureHeader,
} from "./paddle.js";

const PRICE_ID = `pri_${"b".repeat(26)}`;
const TRANSACTION_ID = `txn_${"a".repeat(26)}`;
const EVENT_ID = `evt_${"c".repeat(26)}`;
const DIGEST_A = "a".repeat(64);
const DIGEST_B = "b".repeat(64);

describe("the Paddle protocol", () => {
  it("pins the two hosts, and derives them from the environment alone", () => {
    expect(Object.keys(PADDLE_API_BASE_URLS).sort()).toEqual(["live", "sandbox"]);
    expect(PADDLE_API_BASE_URLS.sandbox).toBe("https://sandbox-api.paddle.com");
    expect(PADDLE_API_BASE_URLS.live).toBe("https://api.paddle.com");
    // No trailing slash, no path and no query: a base URL and nothing else.
    for (const url of Object.values(PADDLE_API_BASE_URLS))
      expect(url).toMatch(/^https:\/\/[a-z.-]+$/);
    // The version this build speaks, sent explicitly rather than left to the account default.
    expect(PADDLE_API_VERSION).toBe("1");
  });

  it("only accepts a credential that provably belongs to the environment it would be sent to", () => {
    const sandbox = `pdl_sdbx_apikey_${"a".repeat(40)}`;
    const live = `pdl_live_apikey_${"b".repeat(40)}`;
    expect(isPaddleApiKeyForEnvironment(sandbox, "sandbox")).toBe(true);
    expect(isPaddleApiKeyForEnvironment(live, "live")).toBe(true);
    expect(isPaddleApiKeyForEnvironment(sandbox, "live")).toBe(false);
    expect(isPaddleApiKeyForEnvironment(live, "sandbox")).toBe(false);
    expect(isPaddleApiKeyForEnvironment("pdl_sdbx_apikey_", "sandbox")).toBe(true);
    // Anything non-printable, empty or of the wrong shape is not a credential this build sends.
    expect(isPaddleApiKeyForEnvironment("", "sandbox")).toBe(false);
    expect(isPaddleApiKeyForEnvironment("pdl_sdbx_apikey_a b", "sandbox")).toBe(false);
    expect(isPaddleApiKeyForEnvironment(`pdl_sdbx_apikey_${"a".repeat(40)}\n`, "sandbox")).toBe(
      false,
    );
  });

  it("validates every identifier the provider mints before it becomes a stored reference", () => {
    expect(paddlePriceIdSchema.safeParse(PRICE_ID).success).toBe(true);
    expect(paddleTransactionIdSchema.safeParse(TRANSACTION_ID).success).toBe(true);
    expect(paddleEventIdSchema.safeParse(EVENT_ID).success).toBe(true);
    for (const value of [
      PRICE_ID.toUpperCase(),
      `pri_${"b".repeat(25)}`,
      `pri_${"b".repeat(27)}`,
      `txn_${"b".repeat(26)}`,
      "pri_",
      "",
    ])
      expect(paddlePriceIdSchema.safeParse(value).success).toBe(false);
  });

  it("accepts only the transaction states in which the money is captured", () => {
    expect([...PADDLE_CAPTURED_TRANSACTION_STATUSES]).toEqual(["paid", "completed"]);
    for (const status of ["draft", "ready", "billed", "canceled", "past_due"])
      expect(PADDLE_CAPTURED_TRANSACTION_STATUSES).not.toContain(status);
  });

  it("reads a minor-unit amount from either serialization, and refuses a fractional one", () => {
    const parseTotal = (amount: unknown) =>
      paddleTransactionEnvelopeSchema.safeParse({
        data: {
          id: TRANSACTION_ID,
          status: "completed",
          currency_code: "EUR",
          items: [
            { quantity: 1, price: { id: PRICE_ID, unit_price: { amount, currency_code: "EUR" } } },
          ],
          details: { totals: { total: amount, currency_code: "EUR" } },
        },
      });
    for (const [input, expected] of [
      ["890", 890],
      [890, 890],
      [0, 0],
    ] as const) {
      const parsed = parseTotal(input);
      expect(parsed.success).toBe(true);
      if (!parsed.success) continue;
      expect(parsed.data.data.details?.totals?.total).toBe(expected);
      expect(parsed.data.data.items[0]?.price?.unit_price?.amount).toBe(expected);
    }
    // A minor unit is an integer by definition, and an amount is never trusted as a float.
    for (const bad of ["890.5", "8,90", "-1", 8.9, null, "1e3", ""])
      expect(parseTotal(bad).success).toBe(false);
  });

  it("reads the transaction entity and ignores whatever the provider adds to it", () => {
    const parsed = paddleTransactionEnvelopeSchema.safeParse({
      data: {
        id: TRANSACTION_ID,
        status: "completed",
        currency_code: "EUR",
        // Fields this build never reads, including one the provider invents tomorrow.
        customer_id: "ctm_0123456789abcdefghijklmnop",
        some_future_field: { nested: true },
        items: [
          {
            price_id: PRICE_ID,
            quantity: 1,
            price: {
              id: PRICE_ID,
              billing_cycle: null,
              unit_price: { amount: "890", currency_code: "EUR" },
            },
            extra: "ignored",
          },
        ],
      },
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.data.id).toBe(TRANSACTION_ID);
    // A payload without the envelope, or with an identifier of the wrong shape, is not an answer.
    expect(paddleTransactionEnvelopeSchema.safeParse({ id: TRANSACTION_ID }).success).toBe(false);
    expect(
      paddleTransactionEnvelopeSchema.safeParse({
        data: { id: "not-a-transaction", status: "completed", currency_code: "EUR", items: [] },
      }).success,
    ).toBe(false);
  });

  it("builds exactly one chargeable shape: one item, quantity one, no recurrence", () => {
    const request = {
      items: [{ price_id: PRICE_ID, quantity: 1 }],
      custom_data: {
        [PADDLE_CUSTOM_DATA_SCHEMA_VERSION_KEY]: "1.0.0",
        [PADDLE_CUSTOM_DATA_INTENT_KEY]: "intent_opaque_id",
      },
      collection_mode: "automatic",
    };
    expect(paddleCreateTransactionRequestSchema.safeParse(request).success).toBe(true);
    const withItems = (items: unknown) =>
      paddleCreateTransactionRequestSchema.safeParse({ ...request, items });
    // A second item, a second unit, or an item field this build did not write is a different
    // purchase than the one the price in the configuration stands for.
    expect(withItems([...request.items, request.items[0]])).toMatchObject({ success: false });
    expect(withItems([{ price_id: PRICE_ID, quantity: 2 }]).success).toBe(false);
    expect(withItems([{ price_id: PRICE_ID, quantity: 1, billing_cycle: {} }]).success).toBe(false);
    expect(withItems([]).success).toBe(false);
    const withCustomData = (custom_data: unknown) =>
      paddleCreateTransactionRequestSchema.safeParse({ ...request, custom_data });
    // The two keys are read, and anything else the provider echoes back is dropped rather than
    // carried: the entity is the provider's, and it may add to it at any time.
    expect(
      withCustomData({ ...request.custom_data, echoed_extra: "person@example.com", success: true }),
    ).toMatchObject({
      success: true,
      data: { custom_data: request.custom_data },
    });
    expect(withCustomData({ [PADDLE_CUSTOM_DATA_INTENT_KEY]: "intent_opaque_id" }).success).toBe(
      false,
    );
    expect(withCustomData({}).success).toBe(false);
    expect(
      withCustomData({ ...request.custom_data, [PADDLE_CUSTOM_DATA_INTENT_KEY]: "has spaces" })
        .success,
    ).toBe(false);
    const withCollectionMode = (collection_mode: unknown) =>
      paddleCreateTransactionRequestSchema.safeParse({ ...request, collection_mode });
    expect(withCollectionMode("manual").success).toBe(false);
  });

  it("stores an event as an allowlisted trace with no room for anything else", () => {
    const event = {
      provider: "paddle",
      eventId: EVENT_ID,
      eventType: PADDLE_HANDLED_EVENT_TYPE,
      occurredAt: "2026-10-07T09:00:00.000Z",
      payloadSha256: DIGEST_A,
    };
    expect(paddleStoredEventSchema.safeParse(event).success).toBe(true);
    // Strict: a body, an address, a customer, a payment detail or a provider error has nowhere to go.
    for (const extra of [
      { rawBody: "{}" },
      { data: {} },
      { email: "person@example.com" },
      { customerId: "ctm_0123456789abcdefghijklmnop" },
      { amount: "890" },
    ])
      expect(paddleStoredEventSchema.safeParse({ ...event, ...extra }).success).toBe(false);
    expect(paddleStoredEventSchema.safeParse({ ...event, payloadSha256: "abc" }).success).toBe(
      false,
    );
    expect(
      paddleStoredEventSchema.safeParse({ ...event, eventType: "Transaction.Completed" }).success,
    ).toBe(false);
  });
});

describe("the Paddle signature header", () => {
  it("parses the timestamp and every signature of a well-formed header", () => {
    const parsed = parsePaddleSignatureHeader(`ts=1759827600;h1=${DIGEST_A}`);
    expect(parsed).toEqual({ timestamp: 1759827600, signatures: [DIGEST_A] });
    // During rotation the provider signs with both secrets and sends both values: the deployment
    // holds one of them, so dropping any would refuse a legitimate notification.
    expect(parsePaddleSignatureHeader(`ts=1759827600;h1=${DIGEST_A};h1=${DIGEST_B}`)).toEqual({
      timestamp: 1759827600,
      signatures: [DIGEST_A, DIGEST_B],
    });
    // Order and spacing are the provider's, not this build's: only the values matter.
    expect(parsePaddleSignatureHeader(`h1=${DIGEST_B}; ts=1 ; h1=${DIGEST_A}`)).toEqual({
      timestamp: 1,
      signatures: [DIGEST_B, DIGEST_A],
    });
  });

  it("refuses anything but a complete, well-formed header", () => {
    for (const header of [
      null,
      "",
      `ts=1759827600`,
      `h1=${DIGEST_A}`,
      `ts=;h1=${DIGEST_A}`,
      `ts=not-a-number;h1=${DIGEST_A}`,
      `ts=1759827600;h1=`,
      `ts=1759827600;h1=${DIGEST_A.toUpperCase()}`,
      `ts=1759827600;h1=${DIGEST_A.slice(0, 63)}`,
      `ts=1759827600;h1=${DIGEST_A};h1=broken`,
      `ts=9999999999999999;h1=${DIGEST_A}`,
      `ts=1759827600;h1=${DIGEST_A};${"x".repeat(600)}`,
      "ts=1759827600",
    ])
      expect(parsePaddleSignatureHeader(header)).toBeNull();
    // A malformed part is never skipped in favour of a well-formed one.
    expect(parsePaddleSignatureHeader(`ts=1759827600;h1=broken;h1=${DIGEST_A}`)).toBeNull();
  });

  it("applies the documented five-second window in both directions", () => {
    const now = 1_759_827_600;
    expect(PADDLE_SIGNATURE_TOLERANCE_SECONDS).toBe(5);
    expect(isPaddleSignatureFresh(now, now)).toBe(true);
    expect(isPaddleSignatureFresh(now - 5, now)).toBe(true);
    expect(isPaddleSignatureFresh(now + 5, now)).toBe(true);
    // Older than the window is a replay; newer than the window is a clock this build refuses to
    // trust. The tolerance is not a knob to widen: a skewed deployment fixes its clock.
    expect(isPaddleSignatureFresh(now - 6, now)).toBe(false);
    expect(isPaddleSignatureFresh(now + 6, now)).toBe(false);
    expect(isPaddleSignatureFresh(now - 3600, now)).toBe(false);
    expect(isPaddleSignatureFresh(now + 3600, now)).toBe(false);
  });
});
