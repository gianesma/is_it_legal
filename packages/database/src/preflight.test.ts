import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MIGRATION_EXPECTATIONS } from "@site-compliance/shared";
import { describe, expect, it } from "vitest";
import {
  checkMigrationExpectations,
  exampleKnownKeys,
  runEnvironmentPreflight,
  runExamplesPreflight,
  runFilesystemPreflight,
} from "./preflight.js";
import type { PreflightArea } from "./preflight.js";
import type { Migration } from "./migrations.js";

const VALID_DATABASE_URL = "postgresql://user:password@localhost:5432/site_compliance_scanner";
/** Three levels up from packages/database/src is the repository root. */
const REPO_ROOT = new URL("../../../", import.meta.url);

function statusMap(areas: readonly PreflightArea[]): Map<string, string> {
  return new Map(areas.map((item) => [item.area, item.status]));
}

function details(areas: readonly PreflightArea[], areaName: string): string {
  return (areas.find((item) => item.area === areaName)?.details ?? []).join("; ");
}

function allDetails(areas: readonly PreflightArea[]): string {
  return areas.map((item) => item.details.join("; ")).join("\n");
}

const productionWorkerBase = {
  NODE_ENV: "production",
  DATABASE_URL: VALID_DATABASE_URL,
  DATABASE_SSL: "verify-full",
  SCAN_REPOSITORY: "postgresql",
  WORKER_RUN_DAEMON: "true",
  SCAN_NETWORK_ENABLED: "true",
  SCAN_ROBOTS_ENABLED: "true",
  SCAN_USER_AGENT: "site-compliance-scanner/0.1.0 (+https://example.com/scanner)",
  SCAN_PACING_MIN_INTERVAL_MS: "1000",
  SCAN_ORIGIN_LEASE_MS: "120000",
  SCAN_ORIGIN_COOLDOWN_MS: "60000",
  SCAN_HEARTBEAT_MS: "15000",
} as const;

describe("environment preflight", () => {
  it("accepts the shared defaults for web and worker, without touching the network", () => {
    const areas = runEnvironmentPreflight({});
    expect(statusMap(areas).get("web")).toBe("ok");
    expect(statusMap(areas).get("worker")).toBe("ok");
    expect(statusMap(areas).get("database")).toBe("fail"); // DATABASE_URL is genuinely required
    expect(statusMap(areas).get("smoke")).toBe("warn");
    expect(statusMap(areas).get("one-shot")).toBe("ok");
  });

  it("requires rate limiting and a valid database URL for the production scan API", () => {
    const apiOnly = runEnvironmentPreflight({
      NODE_ENV: "production",
      SCAN_API_ENABLED: "true",
    });
    expect(statusMap(apiOnly).get("web")).toBe("fail");
    expect(details(apiOnly, "web")).toContain("SCAN_RATE_LIMIT_ENABLED");

    const completeInput = {
      ...productionWorkerBase,
      SCAN_API_ENABLED: "true",
      SCAN_RATE_LIMIT_ENABLED: "true",
      SCAN_NETWORK_ENABLED: "false",
      WORKER_RUN_DAEMON: "false",
    };
    const complete = runEnvironmentPreflight(completeInput);
    expect(statusMap(complete).get("web")).toBe("ok");

    const bypassed = runEnvironmentPreflight({
      ...completeInput,
      SCAN_RATE_LIMIT_BYPASS: "true",
    });
    expect(statusMap(bypassed).get("web")).toBe("fail");
    expect(details(bypassed, "web")).toContain("SCAN_RATE_LIMIT_BYPASS");

    const apiWithoutDatabase = runEnvironmentPreflight({
      NODE_ENV: "production",
      SCAN_API_ENABLED: "true",
      SCAN_RATE_LIMIT_ENABLED: "true",
    });
    expect(statusMap(apiWithoutDatabase).get("web")).toBe("fail");
    expect(details(apiWithoutDatabase, "web")).toContain("DATABASE_URL");
  });

  it("enforces the production worker posture: repository, robots, User-Agent, pacing, heartbeat", () => {
    expect(statusMap(runEnvironmentPreflight(productionWorkerBase)).get("worker")).toBe("ok");

    const cases: [Record<string, string>, string][] = [
      [{ SCAN_REPOSITORY: "memory" }, "SCAN_REPOSITORY"],
      [{ SCAN_ROBOTS_ENABLED: "false" }, "SCAN_ROBOTS_ENABLED"],
      [{ SCAN_USER_AGENT: "Mozilla/5.0 browser" }, "SCAN_USER_AGENT"],
      [{ SCAN_PACING_MIN_INTERVAL_MS: "0" }, "SCAN_PACING_MIN_INTERVAL_MS"],
      [{ SCAN_HEARTBEAT_MS: "120000" }, "SCAN_HEARTBEAT_MS"],
    ];
    for (const [override, field] of cases) {
      const areas = runEnvironmentPreflight({
        ...productionWorkerBase,
        ...override,
      });
      expect(statusMap(areas).get("worker"), field).toBe("fail");
      expect(details(areas, "worker"), field).toContain(field);
    }

    const withoutContact = runEnvironmentPreflight({
      ...productionWorkerBase,
      SCAN_USER_AGENT: "site-compliance-scanner/0.1.0",
    });
    expect(statusMap(withoutContact).get("worker")).toBe("fail");
    expect(details(withoutContact, "worker")).toContain("SCAN_USER_AGENT");

    const cooldownOff = runEnvironmentPreflight({
      ...productionWorkerBase,
      SCAN_ORIGIN_COOLDOWN_MS: "0",
    });
    expect(statusMap(cooldownOff).get("worker")).toBe("warn");
    expect(details(cooldownOff, "worker")).toContain("SCAN_ORIGIN_COOLDOWN_MS");
  });

  it("refuses production authentication without a real provider", () => {
    const disabled = runEnvironmentPreflight({});
    expect(statusMap(disabled).get("auth")).toBe("ok");
    expect(details(disabled, "auth")).toContain("nessun requisito email");

    const sending = {
      NODE_ENV: "production",
      AUTH_ENABLED: "true",
      AUTH_SECRET: "9f2c7a41d6b03e58a7c14f9d2b60e83a7c14f9d2b60e83a5",
      AUTH_PUBLIC_URL: "https://app.example.com",
      AUTH_EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_1f8c0d5b7a2e49386fb1c07d5a2e4",
      AUTH_EMAIL_FROM: "no-reply@example.com",
    };
    expect(statusMap(runEnvironmentPreflight(sending)).get("auth")).toBe("ok");

    // The same deployment with no provider: refused in production, and flagged as a
    // configuration that answers but never delivers anywhere else.
    const silentProduction = runEnvironmentPreflight({
      ...sending,
      AUTH_EMAIL_PROVIDER: "none",
    });
    expect(statusMap(silentProduction).get("auth")).toBe("fail");
    expect(details(silentProduction, "auth")).toContain("AUTH_EMAIL_PROVIDER");

    const silentLocal = runEnvironmentPreflight({
      ...sending,
      NODE_ENV: "development",
      AUTH_EMAIL_PROVIDER: "none",
    });
    expect(statusMap(silentLocal).get("auth")).toBe("warn");
    expect(details(silentLocal, "auth")).toContain("no_provider");

    // A provider without its credential or its sender is refused the same way.
    for (const missing of ["RESEND_API_KEY", "AUTH_EMAIL_FROM"] as const) {
      const incomplete: Record<string, string> = { ...sending };
      delete incomplete[missing];
      const areas = runEnvironmentPreflight(incomplete);
      expect(statusMap(areas).get("auth"), missing).toBe("fail");
      expect(details(areas, "auth"), missing).toContain(missing);
    }
    // Nothing of the credential reaches the printed lines.
    expect(JSON.stringify(runEnvironmentPreflight(sending))).not.toContain(sending.RESEND_API_KEY);
  });

  it("never prints values or credentials, only field names", () => {
    const secret = "postgresql://user:supersecretpw@localhost:5432/site_compliance_scanner";
    const areas = runEnvironmentPreflight({
      DATABASE_URL: secret,
      SCAN_LEASE_MS: "not-a-number",
    });
    const output = allDetails(areas);
    expect(output).toContain("SCAN_LEASE_MS");
    expect(output).not.toContain("supersecretpw");
    expect(JSON.stringify(areas)).not.toContain("supersecretpw");
  });

  it("refuses a retention window that ends before the rate-limit window", () => {
    const base = {
      ...productionWorkerBase,
      SCAN_API_ENABLED: "true",
      SCAN_RATE_LIMIT_ENABLED: "true",
      SCAN_RATE_LIMIT_WINDOW_SECONDS: "7200",
      SCAN_RETENTION_ENABLED: "true",
    };
    const shorter = runEnvironmentPreflight({
      ...base,
      SCAN_RETENTION_QUOTA_WINDOW_SECONDS: "3600",
    });
    expect(statusMap(shorter).get("retention")).toBe("fail");
    expect(details(shorter, "retention")).toContain("SCAN_RETENTION_QUOTA_WINDOW_SECONDS");
    expect(details(shorter, "retention")).toContain("SCAN_RATE_LIMIT_WINDOW_SECONDS");

    const conservative = runEnvironmentPreflight({
      ...base,
      SCAN_RATE_LIMIT_WINDOW_SECONDS: "1800",
      SCAN_RETENTION_QUOTA_WINDOW_SECONDS: "3600",
    });
    expect(statusMap(conservative).get("retention")).toBe("warn");
  });

  it("validates the smoke/test database only when configured", () => {
    expect(statusMap(runEnvironmentPreflight({})).get("smoke")).toBe("warn");

    const wrongDatabase = runEnvironmentPreflight({
      TEST_DATABASE_URL: "postgresql://user:password@localhost:5432/other_db",
      ALLOW_TEST_DATABASE_RESET: "1",
    });
    expect(statusMap(wrongDatabase).get("smoke")).toBe("fail");
    expect(details(wrongDatabase, "smoke")).toContain("TEST_DATABASE_URL");

    const noReset = runEnvironmentPreflight({
      TEST_DATABASE_URL: "postgresql://user:password@localhost:5432/site_compliance_scanner_test",
    });
    expect(statusMap(noReset).get("smoke")).toBe("fail");
    expect(details(noReset, "smoke")).toContain("ALLOW_TEST_DATABASE_RESET");

    const valid = runEnvironmentPreflight({
      TEST_DATABASE_URL: "postgresql://user:password@localhost:5432/site_compliance_scanner_test",
      ALLOW_TEST_DATABASE_RESET: "1",
    });
    expect(statusMap(valid).get("smoke")).toBe("ok");
  });

  it("keeps the one-shot command local-only", () => {
    expect(statusMap(runEnvironmentPreflight({})).get("one-shot")).toBe("ok");

    const localInput = {
      SCAN_ONE_SHOT: "true",
      SCAN_ONE_SHOT_URL: "https://example.com/",
      SCAN_ONE_SHOT_ALLOWLIST: "allowlist.json",
      SCAN_ONE_SHOT_OPERATOR_COUNTRY: "IT",
      SCAN_ONE_SHOT_TARGET_MARKETS: "IT",
    };
    const local = runEnvironmentPreflight(localInput);
    expect(statusMap(local).get("one-shot")).toBe("ok");

    const production = runEnvironmentPreflight({
      NODE_ENV: "production",
      ...localInput,
    });
    expect(statusMap(production).get("one-shot")).toBe("fail");
    expect(details(production, "one-shot")).toContain("SCAN_ONE_SHOT");
  });
});

describe("filesystem preflight", () => {
  it("compares packaged migrations with the readiness snapshot, both ways", () => {
    const complete: Migration[] = MIGRATION_EXPECTATIONS.map((item) => ({
      name: item.name,
      checksum: item.checksum,
      sql: "-- fixture",
    }));
    expect(checkMigrationExpectations(complete).status).toBe("ok");

    const missing = checkMigrationExpectations(complete.slice(0, 4));
    expect(missing.status).toBe("fail");
    expect(missing.details.join("; ")).toContain("migrazione attesa assente");

    const tampered = checkMigrationExpectations([
      { name: MIGRATION_EXPECTATIONS[0]?.name ?? "", checksum: "deadbeef", sql: "-- fixture" },
    ]);
    expect(tampered.status).toBe("fail");
    expect(tampered.details.join("; ")).toContain("checksum diverso");

    const extra = checkMigrationExpectations([
      ...complete,
      { name: "010_future.sql", checksum: "deadbeef", sql: "-- fixture" },
    ]);
    expect(extra.status).toBe("fail");
    expect(extra.details.join("; ")).toContain("non attesa");
  });

  it("verifies the real packaged migrations and the published locks", async () => {
    const areas = await runFilesystemPreflight(REPO_ROOT);
    expect(statusMap(areas).get("migrations")).toBe("ok");
    expect(statusMap(areas).get("publications")).toBe("ok");
  });

  it("detects a tampered published lock file", async () => {
    const temp = await mkdtemp(join(tmpdir(), "preflight-publications-"));
    try {
      const publications = join(temp, "packages", "rules", "publications");
      const lockedFile = join(temp, "packages", "rules", "src", "locked.ts");
      await mkdir(publications, { recursive: true });
      await mkdir(join(temp, "packages", "rules", "src"), { recursive: true });
      await writeFile(lockedFile, "export const locked = 1;\n", "utf8");

      const lock = {
        catalogVersion: "1.0.0",
        sha256: createHash("sha256")
          .update("packages/rules/src/locked.ts\n")
          .update("export const locked = 1;\n")
          .digest("hex"),
        files: ["packages/rules/src/locked.ts"],
      };
      await writeFile(join(publications, "1.0.0.json"), JSON.stringify(lock), "utf8");
      const syntheticMigrations: Migration[] = MIGRATION_EXPECTATIONS.map((item) => ({
        name: item.name,
        checksum: item.checksum,
        sql: "-- fixture",
      }));

      const intact = await runFilesystemPreflight(
        new URL(`file:///${temp.replaceAll("\\", "/")}/`),
        async () => syntheticMigrations,
      );
      expect(statusMap(intact).get("publications")).toBe("ok");

      await writeFile(lockedFile, "export const locked = 2;\n", "utf8");
      const tampered = await runFilesystemPreflight(
        new URL(`file:///${temp.replaceAll("\\", "/")}/`),
        async () => syntheticMigrations,
      );
      expect(statusMap(tampered).get("publications")).toBe("fail");
      expect(details(tampered, "publications")).toContain("1.0.0.json");
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  });
});

describe("examples preflight", () => {
  it("derives the known keys from the real schemas", () => {
    const keys = exampleKnownKeys();
    for (const name of [
      "DATABASE_URL",
      "SCAN_API_ENABLED",
      "SCAN_RATE_LIMIT_ENABLED",
      "SCAN_RATE_LIMIT_GLOBAL_ACTIVE",
      "SCAN_USER_AGENT",
      "SCAN_ROBOTS_ENABLED",
      "SCAN_PACING_MIN_INTERVAL_MS",
      "SCAN_ORIGIN_LEASE_MS",
      "SCAN_ORIGIN_COOLDOWN_MS",
      "SCAN_HEARTBEAT_MS",
      "SCAN_RETENTION_ENABLED",
      "SCAN_RETENTION_ORIGIN_LEASE_DAYS",
      "SCAN_ONE_SHOT_URL",
      "TEST_DATABASE_URL",
      "ALLOW_TEST_DATABASE_RESET",
    ])
      expect(keys.has(name), name).toBe(true);
  });

  it("flags missing documentation and unknown keys in the examples", async () => {
    const temp = await mkdtemp(join(tmpdir(), "preflight-examples-"));
    try {
      await writeFile(
        join(temp, ".env.example"),
        "SCAN_API_ENABLED=false\n# INVENTED_KEY=1\n",
        "utf8",
      );
      const areas = await runExamplesPreflight(new URL(`file:///${temp.replaceAll("\\", "/")}/`));
      expect(areas[0]?.status).toBe("fail");
      const output = details(areas, "examples-env");
      expect(output).toContain("INVENTED_KEY");
      expect(output).toContain("variabile non documentata");
      expect(output).toContain("file di esempio assente");
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  });

  it("accepts the real .env.example files as complete", async () => {
    const areas = await runExamplesPreflight(REPO_ROOT);
    expect(areas[0]?.status).toBe("ok");
  });

  it("reads example files without printing their values", async () => {
    const temp = await mkdtemp(join(tmpdir(), "preflight-examples-values-"));
    try {
      await writeFile(
        join(temp, ".env.example"),
        "# DATABASE_URL=postgresql://user:secretpw@localhost:5432/db\n",
        "utf8",
      );
      const areas = await runExamplesPreflight(new URL(`file:///${temp.replaceAll("\\", "/")}/`));
      expect(JSON.stringify(areas)).not.toContain("secretpw");
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  });
});
