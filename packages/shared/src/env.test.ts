import { describe, expect, it } from "vitest";
import { parseDatabaseEnv, parseRetentionEnv, parseWebEnv, parseWorkerEnv } from "./env.js";

describe("environment boundaries", () => {
  it("runs without secrets or database", () => {
    expect(parseWorkerEnv({})).toEqual({
      NODE_ENV: "development",
      DATABASE_SSL: "disable",
      SCAN_REPOSITORY: "memory",
      SCAN_LEASE_MS: 120000,
      WORKER_CONCURRENCY: 2,
      SCAN_REQUESTS_PER_MINUTE: 10,
      WORKER_RUN_DAEMON: false,
      SCAN_NETWORK_ENABLED: false,
      WORKER_FIXTURE_EXECUTOR: false,
      WORKER_HEALTH_ENABLED: false,
      WORKER_HEALTH_HOST: "127.0.0.1",
      WORKER_HEALTH_PORT: 0,
    });
    expect(parseDatabaseEnv({ DATABASE_URL: "" }).DATABASE_URL).toBeUndefined();
  });
  it("keeps the worker health server disabled by default and loopback-only", () => {
    expect(parseWorkerEnv({}).WORKER_HEALTH_ENABLED).toBe(false);
    expect(parseWorkerEnv({}).WORKER_HEALTH_HOST).toBe("127.0.0.1");
    expect(
      parseWorkerEnv({ WORKER_HEALTH_ENABLED: "true", WORKER_HEALTH_HOST: "::1" })
        .WORKER_HEALTH_HOST,
    ).toBe("::1");
    expect(parseWorkerEnv({ WORKER_HEALTH_PORT: "43123" }).WORKER_HEALTH_PORT).toBe(43123);
    expect(() => parseWorkerEnv({ WORKER_HEALTH_HOST: "0.0.0.0" })).toThrow("WORKER_HEALTH_HOST");
    expect(() => parseWorkerEnv({ WORKER_HEALTH_PORT: "70000" })).toThrow("WORKER_HEALTH_PORT");
  });
  it("requires an explicit repository selection and a URL for PostgreSQL", () => {
    expect(parseWorkerEnv({ DATABASE_URL: "postgresql://localhost/dev" }).SCAN_REPOSITORY).toBe(
      "memory",
    );
    expect(() => parseWorkerEnv({ SCAN_REPOSITORY: "postgresql" })).toThrow("DATABASE_URL");
    expect(() => parseWorkerEnv({ SCAN_REPOSITORY: "unknown" })).toThrow("SCAN_REPOSITORY");
  });
  it.each(["0", "-1", "5", "1.2", "", "many"])("rejects unsafe concurrency %s", (value) => {
    expect(() => parseWorkerEnv({ WORKER_CONCURRENCY: value })).toThrow("WORKER_CONCURRENCY");
  });
  it("parses bounded numeric configuration", () =>
    expect(parseWorkerEnv({ WORKER_CONCURRENCY: "3" }).WORKER_CONCURRENCY).toBe(3));
  it("requires explicit opt-ins for the worker daemon and network collection", () => {
    expect(parseWorkerEnv({}).WORKER_RUN_DAEMON).toBe(false);
    expect(parseWorkerEnv({}).SCAN_NETWORK_ENABLED).toBe(false);
    expect(parseWorkerEnv({}).WORKER_FIXTURE_EXECUTOR).toBe(false);
    expect(parseWorkerEnv({ WORKER_RUN_DAEMON: "true" }).WORKER_RUN_DAEMON).toBe(true);
    expect(parseWorkerEnv({ SCAN_NETWORK_ENABLED: "true" }).SCAN_NETWORK_ENABLED).toBe(true);
    expect(() => parseWorkerEnv({ WORKER_RUN_DAEMON: "yes" })).toThrow("WORKER_RUN_DAEMON");
  });
  it("does not leak secrets in validation errors", () => {
    expect(() => parseWorkerEnv({ DATABASE_URL: "https://user:secret@db.example.com" })).toThrow(
      /^Invalid environment fields: DATABASE_URL$/,
    );
  });
  it("excludes database credentials from web configuration", () => {
    const web = parseWebEnv({ DATABASE_URL: "postgresql://user:secret@db.example.com/app" });
    expect(web.NODE_ENV).toBe("development");
    expect(web.SCAN_API_ENABLED).toBe(false);
    expect(JSON.stringify(web)).not.toContain("secret");
  });
  it("requires an explicit opt-in for HTTP scan routes", () => {
    expect(parseWebEnv({}).SCAN_API_ENABLED).toBe(false);
    expect(parseWebEnv({ SCAN_API_ENABLED: "true" }).SCAN_API_ENABLED).toBe(true);
    expect(() => parseWebEnv({ SCAN_API_ENABLED: "yes" })).toThrow("SCAN_API_ENABLED");
  });
  it("defaults rate limiting to disabled with conservative validated limits", () => {
    const web = parseWebEnv({});
    expect(web.SCAN_RATE_LIMIT_ENABLED).toBe(false);
    expect(web.SCAN_RATE_LIMIT_BYPASS).toBe(false);
    expect(web).toMatchObject({
      SCAN_RATE_LIMIT_WINDOW_SECONDS: 3600,
      SCAN_RATE_LIMIT_CLIENT_PER_WINDOW: 5,
      SCAN_RATE_LIMIT_ORIGIN_PER_WINDOW: 20,
      SCAN_RATE_LIMIT_GLOBAL_ACTIVE: 100,
      SCAN_RATE_LIMIT_RETRY_AFTER_SECONDS: 60,
    });
    expect(() => parseWebEnv({ SCAN_RATE_LIMIT_WINDOW_SECONDS: "59" })).toThrow(
      "SCAN_RATE_LIMIT_WINDOW_SECONDS",
    );
    expect(() => parseWebEnv({ SCAN_RATE_LIMIT_CLIENT_PER_WINDOW: "1001" })).toThrow(
      "SCAN_RATE_LIMIT_CLIENT_PER_WINDOW",
    );
  });
  it("fails closed in production when the API is enabled without rate limiting", () => {
    expect(() =>
      parseWebEnv({
        NODE_ENV: "production",
        SCAN_API_ENABLED: "true",
        SCAN_RATE_LIMIT_ENABLED: "false",
      }),
    ).toThrow("SCAN_RATE_LIMIT_ENABLED");
    expect(
      parseWebEnv({
        NODE_ENV: "production",
        SCAN_API_ENABLED: "true",
        SCAN_RATE_LIMIT_ENABLED: "true",
      }).SCAN_RATE_LIMIT_ENABLED,
    ).toBe(true);
    expect(
      parseWebEnv({ NODE_ENV: "production", SCAN_API_ENABLED: "false" }).SCAN_API_ENABLED,
    ).toBe(false);
  });
  it("keeps the rate-limit bypass local/test-only and rejects it in production", () => {
    expect(
      parseWebEnv({ NODE_ENV: "test", SCAN_RATE_LIMIT_BYPASS: "true" }).SCAN_RATE_LIMIT_BYPASS,
    ).toBe(true);
    expect(() => parseWebEnv({ NODE_ENV: "production", SCAN_RATE_LIMIT_BYPASS: "true" })).toThrow(
      "SCAN_RATE_LIMIT_BYPASS",
    );
  });
  it("accepts PostgreSQL configuration without opening a connection", () => {
    expect(
      parseDatabaseEnv({ DATABASE_URL: "postgresql://localhost:5432/scanner" }).DATABASE_URL,
    ).toContain("postgresql:");
  });
  it("keeps retention disabled by default with validated conservative limits", () => {
    const retention = parseRetentionEnv({
      DATABASE_URL: "postgresql://localhost:5432/scanner",
    });
    expect(retention.SCAN_RETENTION_ENABLED).toBe(false);
    expect(retention.SCAN_RETENTION_DRY_RUN).toBe(false);
    expect(retention).toMatchObject({
      SCAN_RETENTION_COMPLETED_DAYS: 30,
      SCAN_RETENTION_FAILED_DAYS: 7,
      SCAN_RETENTION_QUOTA_WINDOW_SECONDS: 3600,
      SCAN_RETENTION_QUOTA_MARGIN_SECONDS: 3600,
      SCAN_RETENTION_BATCH_SIZE: 100,
      SCAN_RETENTION_MAX_BATCHES: 10,
    });
    for (const invalid of [
      { DATABASE_URL: "postgresql://localhost:5432/scanner", SCAN_RETENTION_COMPLETED_DAYS: "0" },
      { DATABASE_URL: "postgresql://localhost:5432/scanner", SCAN_RETENTION_BATCH_SIZE: "1001" },
      { DATABASE_URL: "postgresql://localhost:5432/scanner", SCAN_RETENTION_MAX_BATCHES: "101" },
      { SCAN_RETENTION_ENABLED: "true" },
    ])
      expect(() => parseRetentionEnv(invalid)).toThrow();
  });
});
