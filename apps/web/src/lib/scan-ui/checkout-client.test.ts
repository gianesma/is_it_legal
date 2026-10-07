import { describe, expect, it, vi } from "vitest";
import { CHECKOUT_API_VERSION } from "@site-compliance/shared/checkout-v1";
import { startCheckout } from "./checkout-client";

/**
 * The request that starts a payment, and the only one this browser makes to start one.
 *
 * Everything asserted here is asserted where it holds: on the request that leaves (its method, its
 * path and the whole of its body), and on what the caller is handed back. The two properties that
 * matter most — that no purchase detail can travel from a page, and that nothing downstream is ever
 * handed a half-read answer — are both decided in this module, so both are checked here.
 */

const SCAN_ID = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8";
const TRANSACTION_ID = "txn_01hzy8p9q2r3s4t5u6v7w8x9y0";
const SANDBOX_TOKEN = `test_${"d".repeat(27)}`;

const ready = () =>
  Response.json({
    apiVersion: CHECKOUT_API_VERSION,
    status: "ready",
    transactionId: TRANSACTION_ID,
    environment: "sandbox",
    clientToken: SANDBOX_TOKEN,
  });

function client(answer: Response | (() => Response)) {
  const calls: { readonly href: string; readonly init: RequestInit | undefined }[] = [];
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ href: String(input), init });
    const value = typeof answer === "function" ? answer() : answer;
    return new Response(await value.text(), { status: value.status, headers: value.headers });
  });
  return { fetchFn, calls };
}

describe("starting a checkout", () => {
  it("posts the empty body the contract requires, and nothing else", async () => {
    const { fetchFn, calls } = client(ready());
    const result = await startCheckout(SCAN_ID, { fetchFn });

    expect(result).toEqual({
      kind: "ready",
      transactionId: TRANSACTION_ID,
      environment: "sandbox",
      clientToken: SANDBOX_TOKEN,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]?.href).toBe(`/api/v1/scans/${SCAN_ID}/checkout`);
    expect(calls[0]?.init?.method).toBe("POST");
    // The whole body: an empty object. No price, no currency, no product code, no price
    // identifier, no address, no account and no custom data can be sent, because there is no
    // field to send them in — and the server refuses a body with any field rather than ignoring it.
    expect(calls[0]?.init?.body).toBe("{}");
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({});
  });

  it("encodes the scan identifier instead of trusting it", async () => {
    const { fetchFn, calls } = client(ready());
    await startCheckout("../admin", { fetchFn });
    expect(calls[0]?.href).toBe("/api/v1/scans/..%2Fadmin/checkout");
  });

  it("hands back the reuse of an existing entitlement without a token", async () => {
    // The report was already unlocked when the request arrived: no transaction was created, so the
    // answer carries no transaction and no publishable token either.
    const { fetchFn } = client(() =>
      Response.json({
        apiVersion: CHECKOUT_API_VERSION,
        status: "already_unlocked",
        environment: "sandbox",
      }),
    );
    expect(await startCheckout(SCAN_ID, { fetchFn })).toEqual({ kind: "already_unlocked" });
  });

  it("reports an attempt that is still being prepared, and never retries it", async () => {
    const { fetchFn, calls } = client(
      () =>
        new Response(
          JSON.stringify({ apiVersion: CHECKOUT_API_VERSION, error: "intent_in_progress" }),
          { status: 409, headers: { "Content-Type": "application/json" } },
        ),
    );
    expect(await startCheckout(SCAN_ID, { fetchFn })).toEqual({ kind: "in_progress" });
    // One request, exactly: a conflict is answered by waiting, never by composing another body and
    // asking again — the second request is the one that could create a second transaction.
    expect(calls).toHaveLength(1);
  });

  it("answers every refusal with its status and no detail from the response", async () => {
    for (const status of [400, 401, 404, 429, 500, 503]) {
      const { fetchFn } = client(
        () => new Response("nope", { status, headers: { "Content-Type": "text/plain" } }),
      );
      expect(await startCheckout(SCAN_ID, { fetchFn })).toEqual({ kind: "unavailable", status });
    }
  });

  it("refuses a 200 that does not parse rather than handing on half of it", async () => {
    const bodies = [
      // A token of the other environment, an environment this build does not know, a missing
      // field, and one field too many: the contract is closed and each of these is refused.
      { ...JSON.parse(await ready().text()), clientToken: `live_${"e".repeat(27)}` },
      { ...JSON.parse(await ready().text()), environment: "staging" },
      { apiVersion: CHECKOUT_API_VERSION, status: "ready", transactionId: TRANSACTION_ID },
      { ...JSON.parse(await ready().text()), price: { amount: 890 } },
    ];
    for (const body of bodies) {
      const { fetchFn } = client(() => Response.json(body));
      expect(await startCheckout(SCAN_ID, { fetchFn })).toEqual({
        kind: "unavailable",
        status: 200,
      });
    }
    // A body that is not JSON at all is the same answer: unavailability, never a transaction.
    const { fetchFn } = client(() => new Response("<html>", { status: 200 }));
    expect(await startCheckout(SCAN_ID, { fetchFn })).toEqual({ kind: "unavailable", status: 200 });
  });

  it("distinguishes a cancelled request from a failed one, and a dead network from both", async () => {
    // The caller aborted — the page is going away — so there is nothing to report and nothing to
    // show: the request is not a failure and must not become a sentence.
    const controller = new AbortController();
    controller.abort();
    const aborted = vi.fn(async () => {
      throw new DOMException("Aborted", "AbortError");
    });
    expect(await startCheckout(SCAN_ID, { fetchFn: aborted, signal: controller.signal })).toEqual({
      kind: "cancelled",
    });
    // A network that never answered is a status of zero: still a refusal, and still one the page
    // turns into one sanitized sentence.
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await startCheckout(SCAN_ID, { fetchFn: offline })).toEqual({
      kind: "unavailable",
      status: 0,
    });
  });
});
