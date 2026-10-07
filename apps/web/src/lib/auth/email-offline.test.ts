import { afterEach, describe, expect, it, vi } from "vitest";
import type { AuthenticationEmail, AuthenticationEmailError } from "./email-sender";

/**
 * The delivery layer, with the network taken away. Every test here replaces the global `fetch`
 * with a function that records the attempt and throws, so a connection made by accident is both
 * impossible and recorded: importing the graph, composing the runtime and refusing a delivery all
 * have to happen without one.
 */

const SECRET = "9f2c7a41d6b03e58a7c14f9d2b60e83a7c14f9d2b60e83a5";
const API_KEY = "re_1f8c0d5b7a2e49386fb1c07d5a2e4";
const FROM = "no-reply@example.com";
const NOW = Date.parse("2026-10-07T09:00:00.000Z");

const message: AuthenticationEmail = {
  recipient: "person@example.com",
  code: "123456",
  expiresAt: new Date(NOW + 600_000).toISOString(),
  idempotencyKey: "9f2c7a41d6b03e58a7c14f9d2b60e83a7c14f9d2b60e83a5c1d2e3f4a5b6c7d8",
};

/** Authentication on, delivering through the provider: every credential is present. */
function sendingEnv(overrides: Record<string, string> = {}): Record<string, string> {
  return {
    AUTH_ENABLED: "true",
    AUTH_SECRET: SECRET,
    AUTH_PUBLIC_URL: "https://app.example.com",
    AUTH_EMAIL_PROVIDER: "resend",
    RESEND_API_KEY: API_KEY,
    AUTH_EMAIL_FROM: FROM,
    ...overrides,
  };
}

/** A global `fetch` that can only ever fail, and remembers that it was asked. */
function poisonFetch() {
  const attempts: string[] = [];
  const poisoned = vi.fn((input: RequestInfo | URL) => {
    attempts.push(String(input));
    throw new Error("Network access is not allowed here");
  });
  vi.stubGlobal("fetch", poisoned);
  return { attempts, poisoned };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("the delivery layer without a network", () => {
  it("opens no connection while its modules are imported", async () => {
    const { poisoned } = poisonFetch();
    // A fresh registry, so the imports below really evaluate the modules instead of reusing the
    // copies the other suites already loaded.
    vi.resetModules();
    const modules = await Promise.all([
      import("./email-sender"),
      import("./email-template"),
      import("./resend-email-sender"),
      import("./composition"),
      import("./config"),
    ]);
    expect(modules).toHaveLength(5);
    expect(poisoned).not.toHaveBeenCalled();
  });

  it("opens no connection while the runtime is composed, even over an unavailable entry", async () => {
    const { poisoned } = poisonFetch();
    vi.resetModules();
    const { createAuthGate } = await import("./composition");
    // The entry is unavailable, so the runtime is never returned — but the delivery adapter the
    // configuration names is built on the way, which is exactly the step that must stay inert.
    const gate = createAuthGate({
      env: () => sendingEnv(),
      loadSharedEntry: async () => null,
    });
    expect(gate.isEnabled()).toBe(true);
    expect(await gate.loadRuntime()).toBeNull();
    await gate.dispose();
    expect(poisoned).not.toHaveBeenCalled();
  });

  it("opens no connection while a delivery is refused", async () => {
    const { poisoned } = poisonFetch();
    vi.resetModules();
    // Read from the same fresh registry as the adapter: `resetModules` gives the error class a
    // second identity here, and only this copy is the one the adapter throws.
    const [{ createResendEmailSender }, { AuthenticationEmailError: Failure }] = await Promise.all([
      import("./resend-email-sender"),
      import("./email-sender"),
    ]);
    const sender = createResendEmailSender({ apiKey: API_KEY, from: FROM, now: () => NOW });
    // The recipient cannot be rendered, so the refusal happens before any transport is consulted.
    await expect(
      sender.sendAuthenticationCode({ ...message, recipient: "not-an-address" }),
    ).rejects.toBeInstanceOf(Failure);
    expect(poisoned).not.toHaveBeenCalled();
  });

  it("attempts the network exactly once, through the poisoned transport, and reports it", async () => {
    const { attempts, poisoned } = poisonFetch();
    vi.resetModules();
    const [{ createResendEmailSender }, emailSender] = await Promise.all([
      import("./resend-email-sender"),
      import("./email-sender"),
    ]);
    const sender = createResendEmailSender({ apiKey: API_KEY, from: FROM, now: () => NOW });
    try {
      await sender.sendAuthenticationCode(message);
      throw new Error("Expected the delivery to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(emailSender.AuthenticationEmailError);
      // No retry and no second path to the network: one attempt, one closed classification.
      expect((error as AuthenticationEmailError).code).toBe("network_error");
    }
    expect(poisoned).toHaveBeenCalledTimes(1);
    // Whatever it was handed, it was the fixed endpoint and nothing else.
    expect(attempts).toEqual(["https://api.resend.com/emails"]);
  });

  it("keeps the capturing adapter out of reach of every configuration value", async () => {
    const { poisoned } = poisonFetch();
    vi.resetModules();
    const { authConfigFromEnv } = await import("./config");
    const { createUnavailableEmailSender } = await import("./email-sender");
    for (const provider of ["capture", "memory", "test", "console", "smtp", "resend "]) {
      expect(() => authConfigFromEnv(sendingEnv({ AUTH_EMAIL_PROVIDER: provider }))).toThrow(
        /^Invalid environment fields: AUTH_EMAIL_PROVIDER$/,
      );
    }
    // The only adapter reachable without a provider refuses every message instead of capturing it.
    const empty = createUnavailableEmailSender();
    await expect(empty.sendAuthenticationCode(message)).rejects.toMatchObject({
      code: "no_provider",
    });
    expect(poisoned).not.toHaveBeenCalled();
  });
});
