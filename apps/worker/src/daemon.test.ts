import { describe, expect, it } from "vitest";
import { parseWorkerEnv } from "@site-compliance/shared";
import { resolveWorkerExecutorMode } from "./daemon.js";

describe("resolveWorkerExecutorMode", () => {
  it("allows the fixture executor only outside production", () => {
    expect(resolveWorkerExecutorMode(parseWorkerEnv({ WORKER_FIXTURE_EXECUTOR: "true" }))).toBe(
      "fixture",
    );
    expect(
      resolveWorkerExecutorMode(
        parseWorkerEnv({ WORKER_FIXTURE_EXECUTOR: "true", NODE_ENV: "test" }),
      ),
    ).toBe("fixture");
    expect(() =>
      resolveWorkerExecutorMode(
        parseWorkerEnv({
          WORKER_FIXTURE_EXECUTOR: "true",
          NODE_ENV: "production",
          SCAN_USER_AGENT: "crawler-x/1.0 (+https://example.com/info)",
        }),
      ),
    ).toThrow("not allowed in production");
  });

  it("keeps the real executor gated by the network opt-in", () => {
    expect(() => resolveWorkerExecutorMode(parseWorkerEnv({}))).toThrow("SCAN_NETWORK_ENABLED");
    expect(resolveWorkerExecutorMode(parseWorkerEnv({ SCAN_NETWORK_ENABLED: "true" }))).toBe(
      "network",
    );
  });

  it("prefers the fixture mode without touching the network opt-in", () => {
    expect(
      resolveWorkerExecutorMode(
        parseWorkerEnv({ WORKER_FIXTURE_EXECUTOR: "true", SCAN_NETWORK_ENABLED: "false" }),
      ),
    ).toBe("fixture");
  });
});
