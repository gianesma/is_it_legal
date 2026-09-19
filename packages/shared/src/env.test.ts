import { describe, expect, it } from "vitest";
import { parseDatabaseEnv, parseWebEnv, parseWorkerEnv } from "./env.js";

describe("environment boundaries", () => {
  it("runs without secrets or database", () => {
    expect(parseWorkerEnv({})).toEqual({
      NODE_ENV: "development",
      DATABASE_SSL: "disable",
      SCAN_REPOSITORY: "memory",
      SCAN_LEASE_MS: 120000,
      WORKER_CONCURRENCY: 2,
      SCAN_REQUESTS_PER_MINUTE: 10,
    });
    expect(parseDatabaseEnv({ DATABASE_URL: "" }).DATABASE_URL).toBeUndefined();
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
  it("does not leak secrets in validation errors", () => {
    expect(() => parseWorkerEnv({ DATABASE_URL: "https://user:secret@db.example.com" })).toThrow(
      /^Invalid environment fields: DATABASE_URL$/,
    );
  });
  it("excludes database credentials from web configuration", () => {
    expect(parseWebEnv({ DATABASE_URL: "postgresql://user:secret@db.example.com/app" })).toEqual({
      NODE_ENV: "development",
    });
  });
  it("accepts PostgreSQL configuration without opening a connection", () => {
    expect(
      parseDatabaseEnv({ DATABASE_URL: "postgresql://localhost:5432/scanner" }).DATABASE_URL,
    ).toContain("postgresql:");
  });
});
