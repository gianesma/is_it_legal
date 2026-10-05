import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The layout's side-effect import of `./env` is the production gate. It has to hand the shared
 * contract every switch the contract reasons about: with a rate-limit value missing, the schema
 * used to accept a production API without quotas — not because the rule was wrong, but because
 * the rule never saw the input. These tests exercise the real module against a controlled
 * process environment, and the pool module is mocked to explode if the gate ever drags the
 * database into the module graph: importing the gate must open no pool and no connection.
 */

vi.mock("@site-compliance/database/postgres", () => {
  throw new Error("the environment gate must not load the pool module");
});

const SECRET_URL = "postgresql://scanner:sup3r-secret@db.internal:5432/prod";

/** Re-evaluates the module: the gate reads `process.env` once, at import time. */
async function importGate() {
  vi.resetModules();
  return import("./env");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("web environment gate", () => {
  it("imports with the API disabled and loads no pool module", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SCAN_API_ENABLED", "false");
    const gate = await importGate();
    expect(gate.env.SCAN_API_ENABLED).toBe(false);
    expect(gate.env.SCAN_RATE_LIMIT_ENABLED).toBe(false);
  });

  it("accepts a production configuration with the API and rate limiting enabled", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SCAN_API_ENABLED", "true");
    vi.stubEnv("SCAN_RATE_LIMIT_ENABLED", "true");
    const gate = await importGate();
    expect(gate.env.SCAN_API_ENABLED).toBe(true);
    expect(gate.env.SCAN_RATE_LIMIT_ENABLED).toBe(true);
  });

  it.each([
    ["absent", undefined],
    ["explicitly disabled", "false"],
  ])("refuses, fail-closed, a production API with rate limiting %s", async (_label, value) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SCAN_API_ENABLED", "true");
    vi.stubEnv("SCAN_RATE_LIMIT_ENABLED", value);
    await expect(importGate()).rejects.toThrow(/SCAN_RATE_LIMIT_ENABLED/);
  });

  it("still refuses an unparseable API switch instead of falling back", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SCAN_API_ENABLED", "yes");
    await expect(importGate()).rejects.toThrow(/SCAN_API_ENABLED/);
  });

  it("names only the failing fields and never echoes a value or a secret", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SCAN_API_ENABLED", "true");
    vi.stubEnv("SCAN_RATE_LIMIT_ENABLED", "false");
    vi.stubEnv("DATABASE_URL", SECRET_URL);
    vi.stubEnv("SCAN_USER_AGENT", "site-compliance-scanner/1.0 sup3r-secret-agent");
    let message = "";
    try {
      await importGate();
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    // Field names only: no value, no URL, no credential, no provider detail.
    expect(message).toMatch(/^Invalid environment fields: [A-Z_]+(, [A-Z_]+)*$/);
    for (const secret of [SECRET_URL, "sup3r-secret", "sup3r-secret-agent", "db.internal"]) {
      expect(message).not.toContain(secret);
    }
  });

  it("stays permissive outside production: the local configuration is a deliberate opt-in", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SCAN_API_ENABLED", "true");
    const gate = await importGate();
    expect(gate.env.SCAN_API_ENABLED).toBe(true);
    expect(gate.env.SCAN_RATE_LIMIT_ENABLED).toBe(false);
  });
});
