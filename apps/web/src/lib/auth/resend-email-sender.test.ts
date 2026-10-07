import { afterEach, describe, expect, it, vi } from "vitest";
import { AuthenticationEmailError } from "./email-sender";
import type { AuthenticationEmail, AuthenticationEmailFailure } from "./email-sender";
import {
  AUTH_EMAIL_ENDPOINT,
  AUTH_EMAIL_TIMEOUT_MS,
  createResendEmailSender,
} from "./resend-email-sender";

/** A credential shaped like the provider's, and never a real one: nothing here leaves the process. */
const API_KEY = "re_1f8c0d5b7a2e49386fb1c07d5a2e4";
const FROM = "no-reply@example.com";
const NOW = Date.parse("2026-10-07T09:00:00.000Z");
const RECIPIENT = "person@example.com";
const CODE = "123456";

/** A digest, as the composition produces it: 64 hexadecimal characters, and nothing reversible. */
const KEY = "9f2c7a41d6b03e58a7c14f9d2b60e83a7c14f9d2b60e83a5c1d2e3f4a5b6c7d8";

const message: AuthenticationEmail = {
  recipient: RECIPIENT,
  code: CODE,
  expiresAt: new Date(NOW + 600_000).toISOString(),
  idempotencyKey: KEY,
};

interface Call {
  readonly url: string;
  readonly init: RequestInit;
}

/**
 * A transport double that records what it was handed and answers with a fresh response per call:
 * a body can be read once, so a shared object would make the second call behave differently from
 * the first.
 */
function recordingTransport(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const transport = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return answer(call);
  }) as typeof fetch;
  return { calls, transport };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function senderWith(transport: typeof fetch, timeoutMs = AUTH_EMAIL_TIMEOUT_MS) {
  return createResendEmailSender({
    apiKey: API_KEY,
    from: FROM,
    transport,
    timeoutMs,
    now: () => NOW,
  });
}

/** The failure code of a call, or a readable message when it unexpectedly succeeded. */
async function failureOf(send: () => Promise<void>): Promise<string> {
  try {
    await send();
  } catch (error) {
    expect(error).toBeInstanceOf(AuthenticationEmailError);
    return (error as AuthenticationEmailError).code;
  }
  throw new Error("Expected the delivery to fail");
}

function headersOf(call: Call): Headers {
  return new Headers(call.init.headers);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the transactional provider adapter", () => {
  it("posts one message to one recipient, at the fixed provider endpoint", async () => {
    const { calls, transport } = recordingTransport(() => jsonResponse(200, { id: "msg_1" }));
    await senderWith(transport).sendAuthenticationCode(message);
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe(AUTH_EMAIL_ENDPOINT);
    expect(new URL(call.url).origin).toBe("https://api.resend.com");
    expect(call.init.method).toBe("POST");
    // The endpoint is a constant of the module, so nothing an operator can set moves it.
    expect(AUTH_EMAIL_ENDPOINT).toBe("https://api.resend.com/emails");
    const body = JSON.parse(String(call.init.body)) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["from", "html", "subject", "text", "to"]);
    expect(body.from).toBe(FROM);
    expect(body.to).toEqual([RECIPIENT]);
    expect(body.subject).toBe("Il tuo codice di accesso");
    expect(String(body.text)).toContain(CODE);
    expect(String(body.html)).toContain(CODE);
  });

  it("carries the credential in the header and never in the body or the URL", async () => {
    const { calls, transport } = recordingTransport(() => jsonResponse(200, { id: "msg_1" }));
    await senderWith(transport).sendAuthenticationCode(message);
    const call = calls[0]!;
    expect(headersOf(call).get("authorization")).toBe(`Bearer ${API_KEY}`);
    expect(headersOf(call).get("content-type")).toBe("application/json");
    expect(String(call.init.body)).not.toContain(API_KEY);
    expect(call.url).not.toContain(API_KEY);
  });

  it("passes the port's idempotency key through unchanged", async () => {
    const { calls, transport } = recordingTransport(() => jsonResponse(200, { id: "msg_1" }));
    await senderWith(transport).sendAuthenticationCode(message);
    expect(headersOf(calls[0]!).get("idempotency-key")).toBe(KEY);
  });

  it("sends the same key and the same body when the same issuance is delivered again", async () => {
    const first = recordingTransport(() => jsonResponse(200, { id: "msg_1" }));
    const second = recordingTransport(() => jsonResponse(200, { id: "msg_2" }));
    await senderWith(first.transport).sendAuthenticationCode(message);
    await senderWith(second.transport).sendAuthenticationCode(message);
    expect(headersOf(second.calls[0]!).get("idempotency-key")).toBe(
      headersOf(first.calls[0]!).get("idempotency-key"),
    );
    expect(String(second.calls[0]!.init.body)).toBe(String(first.calls[0]!.init.body));
  });

  it("changes the key when the code changes, and carries neither address nor code in it", async () => {
    const { calls, transport } = recordingTransport(() => jsonResponse(200, { id: "msg_1" }));
    const send = senderWith(transport);
    await send.sendAuthenticationCode(message);
    await send.sendAuthenticationCode({
      ...message,
      code: "654321",
      idempotencyKey: "b".repeat(64),
    });
    const keys = calls.map((call) => headersOf(call).get("idempotency-key"));
    expect(keys[0]).not.toBe(keys[1]);
    for (const key of keys) {
      expect(key).not.toContain(RECIPIENT);
      expect(key).not.toContain(CODE);
      expect(key).not.toContain("person");
      // The provider documents a length limit; a digest of 64 characters stays well inside it.
      expect(key!.length).toBeLessThanOrEqual(256);
    }
  });

  it("bounds every call with an abort signal and a short application timeout", async () => {
    const { calls, transport } = recordingTransport(() => jsonResponse(200, { id: "msg_1" }));
    await senderWith(transport).sendAuthenticationCode(message);
    expect(calls[0]!.init.signal).toBeInstanceOf(AbortSignal);
    expect(AUTH_EMAIL_TIMEOUT_MS).toBeLessThanOrEqual(10_000);
    expect(AUTH_EMAIL_TIMEOUT_MS).toBeGreaterThan(0);
  });

  it("reports a timeout as its own class of failure", async () => {
    const transport = ((_input: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("The operation was aborted", "AbortError")),
        );
      })) as typeof fetch;
    const code = await failureOf(() => senderWith(transport, 5).sendAuthenticationCode(message));
    expect(code).toBe("timeout");
  });

  it("reports an unreachable endpoint without a retry", async () => {
    const { calls, transport } = recordingTransport(() => {
      throw new TypeError("fetch failed");
    });
    const code = await failureOf(() => senderWith(transport).sendAuthenticationCode(message));
    expect(code).toBe("network_error");
    expect(calls).toHaveLength(1);
  });

  it.each<[number, AuthenticationEmailFailure]>([
    [400, "invalid_payload"],
    [401, "auth_rejected"],
    [403, "sender_rejected"],
    [409, "conflict"],
    [422, "invalid_payload"],
    [429, "rate_limited"],
    [500, "unavailable"],
    [503, "unavailable"],
  ])("classifies a %i answer as %s, once", async (status, expected) => {
    const { calls, transport } = recordingTransport(() =>
      jsonResponse(status, { message: "refused", detail: RECIPIENT }),
    );
    const code = await failureOf(() => senderWith(transport).sendAuthenticationCode(message));
    expect(code).toBe(expected);
    // No provider status, no provider body and no second attempt: one request, one code.
    expect(calls).toHaveLength(1);
  });

  it.each([
    ["a body that is not JSON", "not json at all"],
    ["an empty object", "{}"],
    ["an identifier of the wrong type", '{"id":42}'],
    ["an empty identifier", '{"id":""}'],
  ])("refuses %s with its own code", async (_label, raw) => {
    const { transport } = recordingTransport(
      () => new Response(raw, { status: 200, headers: { "content-type": "application/json" } }),
    );
    expect(await failureOf(() => senderWith(transport).sendAuthenticationCode(message))).toBe(
      "malformed_reply",
    );
  });

  it("stops reading an answer that never ends, at its own cap", async () => {
    let pulls = 0;
    let cancelled = false;
    const chunk = new Uint8Array(4_096).fill(120);
    const response = new Response(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          pulls++;
          controller.enqueue(chunk);
        },
        cancel() {
          cancelled = true;
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
    const { transport } = recordingTransport(() => response);
    expect(await failureOf(() => senderWith(transport).sendAuthenticationCode(message))).toBe(
      "malformed_reply",
    );
    // Two chunks already pass the cap, so the answer is abandoned there instead of being held.
    expect(cancelled).toBe(true);
    expect(pulls).toBeLessThanOrEqual(4);
  });

  it("accepts an answer that carries an identifier, and keeps none of it", async () => {
    const { transport } = recordingTransport(() =>
      jsonResponse(200, { id: "9f2c7a41-d6b0-3e58-a7c1-4f9d2b60e83a" }),
    );
    // The port returns nothing, so no caller can print or store what the provider answered.
    await expect(senderWith(transport).sendAuthenticationCode(message)).resolves.toBeUndefined();
  });

  it("refuses an unusable recipient or an unusable expiry without opening a connection", async () => {
    const { calls, transport } = recordingTransport(() => jsonResponse(200, { id: "msg_1" }));
    const send = senderWith(transport);
    expect(
      await failureOf(() => send.sendAuthenticationCode({ ...message, recipient: "nobody" })),
    ).toBe("invalid_payload");
    expect(
      await failureOf(() => send.sendAuthenticationCode({ ...message, recipient: "a@b" })),
    ).toBe("invalid_payload");
    expect(
      await failureOf(() =>
        send.sendAuthenticationCode({ ...message, recipient: `x\r\nbcc@example.com` }),
      ),
    ).toBe("invalid_payload");
    expect(
      await failureOf(() => send.sendAuthenticationCode({ ...message, expiresAt: "soon" })),
    ).toBe("invalid_payload");
    expect(await failureOf(() => send.sendAuthenticationCode({ ...message, code: "12" }))).toBe(
      "invalid_payload",
    );
    expect(calls).toHaveLength(0);
  });

  it("never lets a value out through the error it throws", async () => {
    const { transport } = recordingTransport(() =>
      jsonResponse(500, { message: `down for ${RECIPIENT}`, key: API_KEY }),
    );
    try {
      await senderWith(transport).sendAuthenticationCode(message);
      throw new Error("Expected the delivery to fail");
    } catch (error) {
      const rendered = `${String(error)} ${JSON.stringify(error)}`;
      expect(rendered).not.toContain(API_KEY);
      expect(rendered).not.toContain(RECIPIENT);
      expect(rendered).not.toContain(CODE);
      expect(rendered).not.toContain(KEY);
      expect(rendered).not.toContain("down for");
    }
  });

  it("writes nothing to the console on either path", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const accepted = recordingTransport(() => jsonResponse(200, { id: "msg_1" }));
    const refused = recordingTransport(() => jsonResponse(429, {}));
    await senderWith(accepted.transport).sendAuthenticationCode(message);
    await failureOf(() => senderWith(refused.transport).sendAuthenticationCode(message));
    expect(info).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });
});
