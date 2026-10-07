import { describe, expect, it, vi } from "vitest";
import { AUTH_API_VERSION, authProblemDefinitionsV1 } from "@site-compliance/shared/auth-api-v1";
import type { AuthProblemCodeV1 } from "@site-compliance/shared/auth-api-v1";
import { claimScan, readAuthSession, requestAuthCode, verifyAuthCode } from "./auth-client";
import { RESEND_COOLDOWN_FALLBACK_SECONDS } from "./funnel";

/**
 * The client half of the authentication surface: every answer the existing routes can give is
 * turned into a value the funnel branches on, and nothing else. No test here touches a network:
 * each one injects the `fetch` the module accepts, which is also the only seam it has.
 */

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers });

/**
 * An RFC 7807 problem in the published shape. It is built from the same closed definitions the
 * routes use, so a test cannot invent a problem the contract would refuse.
 */
const problem = (code: AuthProblemCodeV1, headers: Record<string, string> = {}) => {
  const definition = authProblemDefinitionsV1[code];
  return json(
    {
      apiVersion: AUTH_API_VERSION,
      type: "about:blank",
      code,
      title: definition.title,
      status: definition.status,
      detail: definition.detail,
    },
    definition.status,
    headers,
  );
};

const authCall = (fetchFn: ReturnType<typeof vi.fn>) => {
  const call = fetchFn.mock.calls[0];
  return {
    href: String(call?.[0]),
    init: call?.[1] as RequestInit,
    headers: (call?.[1] as RequestInit).headers as Record<string, string>,
  };
};

describe("reading the session", () => {
  it("distinguishes a signed-in browser, a signed-out one and a deployment without access", async () => {
    const authenticated = vi
      .fn()
      .mockResolvedValue(json({ apiVersion: AUTH_API_VERSION, status: "authenticated" }));
    expect(await readAuthSession({ fetchFn: authenticated })).toEqual({ kind: "authenticated" });
    expect(authCall(authenticated).href).toBe("/api/v1/auth/session");
    expect(authCall(authenticated).init.method).toBeUndefined();

    const anonymous = vi
      .fn()
      .mockResolvedValue(json({ apiVersion: AUTH_API_VERSION, status: "anonymous" }));
    expect(await readAuthSession({ fetchFn: anonymous })).toEqual({ kind: "anonymous" });

    // A disabled surface answers a bare 404, which is not an outage and is not anonymous either.
    const disabled = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    expect(await readAuthSession({ fetchFn: disabled })).toEqual({ kind: "disabled" });
    const outage = vi.fn().mockResolvedValue(json({ status: 503 }, 503));
    expect(await readAuthSession({ fetchFn: outage })).toEqual({ kind: "unavailable" });
  });

  it("treats a failed request and an unreadable body as the same unavailable answer", async () => {
    const offline = vi.fn().mockRejectedValue(new TypeError("network"));
    expect(await readAuthSession({ fetchFn: offline })).toEqual({ kind: "unavailable" });
    const nonsense = vi.fn().mockResolvedValue(json({ status: "maybe" }));
    expect(await readAuthSession({ fetchFn: nonsense })).toEqual({ kind: "unavailable" });
  });
});

describe("asking for a code", () => {
  it("posts the address and reads the server's own cooldown from the accepted answer", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      json({ apiVersion: AUTH_API_VERSION, disposition: "accepted" }, 202, {
        "Retry-After": "90",
      }),
    );
    expect(await requestAuthCode("person@example.com", { fetchFn })).toEqual({
      kind: "accepted",
      resendSeconds: 90,
    });
    const { href, init, headers } = authCall(fetchFn);
    expect(href).toBe("/api/v1/auth/code");
    expect(init.method).toBe("POST");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(String(init.body))).toEqual({ email: "person@example.com" });
  });

  it("falls back to the shipped default when the accepted answer states no interval", async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ disposition: "accepted" }, 202));
    expect(await requestAuthCode("person@example.com", { fetchFn })).toEqual({
      kind: "accepted",
      resendSeconds: RESEND_COOLDOWN_FALLBACK_SECONDS,
    });
  });

  it("reports the same accepted answer for a new and an existing address", async () => {
    const accepted = json({ apiVersion: AUTH_API_VERSION, disposition: "accepted" }, 202);
    const bounds = vi.fn().mockResolvedValue(accepted);
    const known = await requestAuthCode("already-known@example.com", { fetchFn: bounds });
    const fresh = await requestAuthCode("never-seen-before@example.com", { fetchFn: bounds });
    expect(known).toEqual(fresh);
    expect(known).toEqual({
      kind: "accepted",
      resendSeconds: RESEND_COOLDOWN_FALLBACK_SECONDS,
    });
  });

  it("maps every refusal to its own state and never to a different address's worth of detail", async () => {
    const cases: readonly [Response, unknown][] = [
      [
        problem("rate_limited", { "Retry-After": "120" }),
        { kind: "rate_limited", retryAfterSeconds: 120 },
      ],
      [problem("invalid_request"), { kind: "invalid_email" }],
      [new Response(null, { status: 404 }), { kind: "disabled" }],
      [problem("service_unavailable"), { kind: "problem", code: "service_unavailable" }],
      [json({ nope: true }, 500), { kind: "unavailable" }],
    ];
    for (const [response, expected] of cases) {
      const fetchFn = vi.fn().mockResolvedValue(response.clone());
      expect(await requestAuthCode("person@example.com", { fetchFn })).toEqual(expected);
    }
    const offline = vi.fn().mockRejectedValue(new TypeError("network"));
    expect(await requestAuthCode("person@example.com", { fetchFn: offline })).toEqual({
      kind: "unavailable",
    });
  });
});

describe("verifying a code", () => {
  it("opens the session and answers with no account, no address and no token", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(json({ apiVersion: AUTH_API_VERSION, status: "authenticated" }));
    const result = await verifyAuthCode("person@example.com", "123456", { fetchFn });
    expect(result.kind).toBe("authenticated");
    expect(JSON.stringify(result)).not.toMatch(/person@example\.com|123456|token/i);
    const { href, init } = authCall(fetchFn);
    expect(href).toBe("/api/v1/auth/session");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      email: "person@example.com",
      code: "123456",
    });
  });

  it("answers one refusal for a wrong, an expired and an already used code", async () => {
    // The contract states those three as one value, and this client keeps them as one: there is
    // no branch below that could tell them apart, because the server never does.
    const fetchFn = vi.fn().mockImplementation(() => Promise.resolve(problem("invalid_code")));
    for (const code of ["000000", "123456", "999999"])
      expect(await verifyAuthCode("person@example.com", code, { fetchFn })).toEqual({
        kind: "invalid_code",
      });
  });

  it("maps a throttled attempt, a switched-off surface and an outage apart", async () => {
    const throttled = vi.fn().mockResolvedValue(problem("rate_limited", { "Retry-After": "30" }));
    expect(await verifyAuthCode("person@example.com", "123456", { fetchFn: throttled })).toEqual({
      kind: "rate_limited",
      retryAfterSeconds: 30,
    });
    const disabled = vi.fn().mockResolvedValue(new Response(null, { status: 404 }));
    expect(await verifyAuthCode("person@example.com", "123456", { fetchFn: disabled })).toEqual({
      kind: "disabled",
    });
    const offline = vi.fn().mockRejectedValue(new TypeError("network"));
    expect(await verifyAuthCode("person@example.com", "123456", { fetchFn: offline })).toEqual({
      kind: "unavailable",
    });
  });
});

describe("claiming the scan", () => {
  it("sends an empty body: the account comes from the session and the proof from the cookie", async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ status: "claimed" }));
    expect(await claimScan("scan-id", { fetchFn })).toEqual({ kind: "claimed" });
    const { href, init } = authCall(fetchFn);
    expect(href).toBe("/api/v1/scans/scan-id/claim");
    expect(init.method).toBe("POST");
    expect(String(init.body)).toBe("{}");
    expect(String(init.body)).not.toMatch(/account|email|token|scope/i);
  });

  it("keeps a missing session, a missing proof and another account's scan apart — and closed", async () => {
    const cases: readonly [number, unknown][] = [
      [401, { kind: "unauthenticated" }],
      // A scan of another account, a scan that does not exist and a refused proof are one answer.
      [404, { kind: "not_found" }],
      [500, { kind: "unavailable" }],
    ];
    for (const [status, expected] of cases) {
      const fetchFn = vi.fn().mockResolvedValue(new Response(null, { status }));
      expect(await claimScan("scan-id", { fetchFn })).toEqual(expected);
    }
    const offline = vi.fn().mockRejectedValue(new TypeError("network"));
    expect(await claimScan("scan-id", { fetchFn: offline })).toEqual({ kind: "unavailable" });
  });

  it("escapes the identifier instead of pasting it into the path", async () => {
    const fetchFn = vi.fn().mockResolvedValue(json({ status: "claimed" }));
    await claimScan("a b/c", { fetchFn });
    expect(authCall(fetchFn).href).toBe("/api/v1/scans/a%20b%2Fc/claim");
  });
});
