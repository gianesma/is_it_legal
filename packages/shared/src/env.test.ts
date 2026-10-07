import { describe, expect, it } from "vitest";
import {
  isPlainEmailAddress,
  parseAuthEnv,
  parseDatabaseEnv,
  parseRetentionEnv,
  parseWebEnv,
  parseWorkerEnv,
} from "./env.js";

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
      SCAN_USER_AGENT: "site-compliance-scanner/0.1.0",
      SCAN_ROBOTS_ENABLED: false,
      SCAN_ROBOTS_BYPASS: false,
      SCAN_PACING_MIN_INTERVAL_MS: 1000,
      SCAN_ORIGIN_LEASE_MS: 120000,
      SCAN_ORIGIN_COOLDOWN_MS: 60000,
      SCAN_HEARTBEAT_MS: 15000,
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
  it("validates the crawler etiquette configuration conservatively", () => {
    expect(parseWorkerEnv({}).SCAN_USER_AGENT).toBe("site-compliance-scanner/0.1.0");
    expect(parseWorkerEnv({}).SCAN_ROBOTS_ENABLED).toBe(false);
    expect(parseWorkerEnv({}).SCAN_PACING_MIN_INTERVAL_MS).toBe(1000);
    expect(
      parseWorkerEnv({ SCAN_USER_AGENT: "crawler-x/1.0 (+https://example.com/info)" })
        .SCAN_USER_AGENT,
    ).toBe("crawler-x/1.0 (+https://example.com/info)");
    for (const invalid of [
      { SCAN_USER_AGENT: "Mozilla/5.0" },
      { SCAN_USER_AGENT: "curl/8.1" },
      { SCAN_USER_AGENT: "chrome/120" },
      { SCAN_USER_AGENT: "tool/1.0 (+http://example.com)" },
      { SCAN_USER_AGENT: "tool/1.0 (contatto: qualcuno@example.com)" },
      { SCAN_PACING_MIN_INTERVAL_MS: "60001" },
    ])
      expect(() => parseWorkerEnv(invalid)).toThrow();
    expect(() => parseWorkerEnv({ NODE_ENV: "production", SCAN_NETWORK_ENABLED: "true" })).toThrow(
      "SCAN_USER_AGENT",
    );
    expect(
      parseWorkerEnv({
        NODE_ENV: "production",
        SCAN_NETWORK_ENABLED: "true",
        SCAN_ROBOTS_ENABLED: "true",
        SCAN_REPOSITORY: "postgresql",
        DATABASE_URL: "postgresql://localhost/dev",
        SCAN_USER_AGENT: "crawler-x/1.0 (+https://example.com/info)",
      }).SCAN_USER_AGENT,
    ).toBe("crawler-x/1.0 (+https://example.com/info)");
  });
  it("fails closed in production when robots or pacing are missing for network scanning", () => {
    const production = {
      NODE_ENV: "production",
      SCAN_NETWORK_ENABLED: "true",
      SCAN_USER_AGENT: "crawler-x/1.0 (+https://example.com/info)",
      SCAN_REPOSITORY: "postgresql",
      DATABASE_URL: "postgresql://localhost/dev",
    };
    // Robots mandatory with network scanning: the rejection happens in configuration
    // parsing, before any pool, DNS, socket or health readiness.
    expect(() => parseWorkerEnv({ ...production, SCAN_ROBOTS_ENABLED: "false" })).toThrow(
      "SCAN_ROBOTS_ENABLED",
    );
    expect(() =>
      parseWorkerEnv({
        ...production,
        SCAN_ROBOTS_ENABLED: "true",
        SCAN_PACING_MIN_INTERVAL_MS: "0",
      }),
    ).toThrow("SCAN_PACING_MIN_INTERVAL_MS");
    expect(() => parseWorkerEnv({ ...production, SCAN_ROBOTS_BYPASS: "true" })).toThrow(
      "SCAN_ROBOTS_BYPASS",
    );
    expect(parseWorkerEnv({ ...production, SCAN_ROBOTS_ENABLED: "true" }).SCAN_ROBOTS_ENABLED).toBe(
      true,
    );
    // Without the daemon or network scanning the gate stays open.
    expect(
      parseWorkerEnv({
        NODE_ENV: "production",
        SCAN_ROBOTS_ENABLED: "false",
        SCAN_USER_AGENT: "crawler-x/1.0 (+https://example.com/info)",
      }).SCAN_ROBOTS_ENABLED,
    ).toBe(false);
    // The bypass is explicit and local/test-only.
    expect(
      parseWorkerEnv({ NODE_ENV: "test", SCAN_ROBOTS_BYPASS: "true", SCAN_ROBOTS_ENABLED: "true" })
        .SCAN_ROBOTS_BYPASS,
    ).toBe(true);
  });
  it("requires distributed per-origin coordination in production network scanning", () => {
    const production = {
      NODE_ENV: "production",
      SCAN_NETWORK_ENABLED: "true",
      SCAN_USER_AGENT: "crawler-x/1.0 (+https://example.com/info)",
      SCAN_ROBOTS_ENABLED: "true",
      SCAN_PACING_MIN_INTERVAL_MS: "1000",
      DATABASE_URL: "postgresql://localhost/dev",
    };
    // No in-memory fallback: the PostgreSQL repository is mandatory.
    expect(() => parseWorkerEnv({ ...production })).toThrow("SCAN_REPOSITORY");
    // The heartbeat must renew both leases strictly before expiry.
    expect(() =>
      parseWorkerEnv({
        ...production,
        SCAN_REPOSITORY: "postgresql",
        SCAN_HEARTBEAT_MS: "120000",
      }),
    ).toThrow("SCAN_HEARTBEAT_MS");
    expect(() =>
      parseWorkerEnv({
        ...production,
        SCAN_REPOSITORY: "postgresql",
        SCAN_ORIGIN_LEASE_MS: "10000",
        SCAN_HEARTBEAT_MS: "15000",
      }),
    ).toThrow("SCAN_HEARTBEAT_MS");
    // Coherent and conservative defaults pass the gate.
    expect(
      parseWorkerEnv({ ...production, SCAN_REPOSITORY: "postgresql" }).SCAN_ORIGIN_COOLDOWN_MS,
    ).toBe(60000);
    // Without network scanning the coordination gate stays open.
    expect(
      parseWorkerEnv({
        NODE_ENV: "production",
        SCAN_USER_AGENT: "crawler-x/1.0 (+https://example.com/info)",
      }).SCAN_REPOSITORY,
    ).toBe("memory");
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
      SCAN_RETENTION_UNPAID_REPORT_DAYS: 7,
      SCAN_RETENTION_FAILED_DAYS: 7,
      SCAN_RETENTION_ENTITLEMENT_DAYS: 365,
      SCAN_RETENTION_QUOTA_WINDOW_SECONDS: 3600,
      SCAN_RETENTION_QUOTA_MARGIN_SECONDS: 3600,
      SCAN_RETENTION_BATCH_SIZE: 100,
      SCAN_RETENTION_MAX_BATCHES: 10,
    });
    for (const invalid of [
      {
        DATABASE_URL: "postgresql://localhost:5432/scanner",
        SCAN_RETENTION_UNPAID_REPORT_DAYS: "0",
      },
      { DATABASE_URL: "postgresql://localhost:5432/scanner", SCAN_RETENTION_FAILED_DAYS: "3651" },
      { DATABASE_URL: "postgresql://localhost:5432/scanner", SCAN_RETENTION_BATCH_SIZE: "1001" },
      { DATABASE_URL: "postgresql://localhost:5432/scanner", SCAN_RETENTION_MAX_BATCHES: "101" },
      { SCAN_RETENTION_ENABLED: "true" },
    ])
      expect(() => parseRetentionEnv(invalid)).toThrow();
  });
  it("locks the 7-day free window and never reads the superseded 30-day variable", () => {
    // The commercial policy sets the free window to exactly 7 days. A stale
    // SCAN_RETENTION_COMPLETED_DAYS must not be able to restore the old 30: the name is no
    // longer part of the schema, so it is stripped instead of parsed and there is no second
    // setting that could contradict SCAN_RETENTION_UNPAID_REPORT_DAYS.
    const retention = parseRetentionEnv({
      DATABASE_URL: "postgresql://localhost:5432/scanner",
      SCAN_RETENTION_COMPLETED_DAYS: "30",
    });
    expect(retention).not.toHaveProperty("SCAN_RETENTION_COMPLETED_DAYS");
    expect(retention.SCAN_RETENTION_UNPAID_REPORT_DAYS).toBe(7);
  });
});

const AUTH_SECRET = "1f8c0d5b7a2e49386fb1c07d5a2e49386fb1c07d";
const AUTH_BASE = {
  AUTH_ENABLED: "true",
  AUTH_SECRET,
  AUTH_PUBLIC_URL: "https://app.example.com",
  AUTH_EMAIL_PROVIDER: "none",
} as const;

describe("authentication email configuration", () => {
  it("accepts exactly two providers and refuses every other name", () => {
    expect(parseAuthEnv({ ...AUTH_BASE, AUTH_EMAIL_PROVIDER: "none" }).AUTH_EMAIL_PROVIDER).toBe(
      "none",
    );
    // `capture` was the name of the test-only adapter; it is no longer a value this schema knows,
    // so no environment can select it — not in production and not anywhere else.
    for (const provider of ["capture", "smtp", "console", "RESEND", ""]) {
      expect(() => parseAuthEnv({ ...AUTH_BASE, AUTH_EMAIL_PROVIDER: provider })).toThrow(
        /^Invalid environment fields: AUTH_EMAIL_PROVIDER$/,
      );
    }
  });

  it("requires the credential and the sender of the provider that sends", () => {
    const sending = { ...AUTH_BASE, AUTH_EMAIL_PROVIDER: "resend" };
    expect(() => parseAuthEnv(sending)).toThrow(
      /^Invalid environment fields: RESEND_API_KEY, AUTH_EMAIL_FROM$/,
    );
    expect(() =>
      parseAuthEnv({ ...sending, RESEND_API_KEY: "re_1f8c0d5b7a2e49386fb1c07d5a2e4" }),
    ).toThrow(/^Invalid environment fields: AUTH_EMAIL_FROM$/);
    const parsed = parseAuthEnv({
      ...sending,
      RESEND_API_KEY: "re_1f8c0d5b7a2e49386fb1c07d5a2e4",
      AUTH_EMAIL_FROM: "no-reply@example.com",
    });
    expect(parsed.RESEND_API_KEY).toBe("re_1f8c0d5b7a2e49386fb1c07d5a2e4");
    expect(parsed.AUTH_EMAIL_FROM).toBe("no-reply@example.com");
  });

  it("validates a sender that is present and never lets one carry a header of its own", () => {
    for (const sender of [
      "no-reply",
      "no-reply@localhost",
      "@example.com",
      "no-reply@",
      "no-reply@example.com\r\nBcc: other@example.com",
      "no-reply@example.com\n",
      "Name <no-reply@example.com>",
      "no reply@example.com",
      "a@b@c.example.com",
    ])
      expect(() => parseAuthEnv({ ...AUTH_BASE, AUTH_EMAIL_FROM: sender })).toThrow(
        /^Invalid environment fields: AUTH_EMAIL_FROM$/,
      );
    expect(isPlainEmailAddress("no-reply@example.com")).toBe(true);
    expect(isPlainEmailAddress("no.reply+tag@mail.example.co.uk")).toBe(true);
    expect(isPlainEmailAddress("no-reply@example.com ")).toBe(false);
  });

  it("refuses a credential that could not travel in an authorization header", () => {
    const sending = { ...AUTH_BASE, AUTH_EMAIL_PROVIDER: "resend", AUTH_EMAIL_FROM: "a@b.example" };
    for (const key of [
      "",
      "short",
      "re_key with spaces",
      "re_key\r\nX-Injected: 1",
      "a".repeat(513),
    ])
      expect(() => parseAuthEnv({ ...sending, RESEND_API_KEY: key })).toThrow(
        /^Invalid environment fields: RESEND_API_KEY$/,
      );
  });

  it("reads none of it while authentication is off, and refuses a production that delivers nothing", () => {
    // A leftover credential is not validated, and cannot fail the start-up of a deployment that
    // does not authenticate: the whole delivery configuration is only reached once the flag is on.
    const off = parseAuthEnv({
      AUTH_ENABLED: "false",
      AUTH_EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "not a key at all",
      AUTH_EMAIL_FROM: "not an address",
    });
    expect(off.AUTH_ENABLED).toBe(false);
    // A production that cannot deliver a single code is refused, and one that can is accepted.
    expect(() =>
      parseAuthEnv({ ...AUTH_BASE, NODE_ENV: "production", AUTH_EMAIL_PROVIDER: "none" }),
    ).toThrow(/^Invalid environment fields: AUTH_EMAIL_PROVIDER$/);
    expect(
      parseAuthEnv({
        ...AUTH_BASE,
        NODE_ENV: "production",
        AUTH_EMAIL_PROVIDER: "resend",
        RESEND_API_KEY: "re_1f8c0d5b7a2e49386fb1c07d5a2e4",
        AUTH_EMAIL_FROM: "no-reply@example.com",
      }).AUTH_EMAIL_PROVIDER,
    ).toBe("resend");
  });
});
