import { describe, expect, it, vi } from "vitest";
import { RepositoryUnavailableError } from "./index.js";
import { mapPostgresRepositoryError } from "./postgres-errors.js";
import { DatabaseOperationError } from "./postgres-mapping.js";
import { createPostgresPool, inTransaction } from "./postgres-pool.js";

const secret = "postgresql://user:password@private/db SELECT secret FROM private";
describe("repository availability boundary (offline)", () => {
  it("provides an adapter-independent safe serializable signal, with internal cause only", () => {
    const cause = new Error(secret);
    const error = new RepositoryUnavailableError(cause);
    expect(error.cause).toBe(cause);
    expect(error.retryable).toBe(true);
    expect(JSON.parse(JSON.stringify(error))).toEqual({
      code: "repository_unavailable",
      retryable: true,
    });
    expect(error.message).not.toContain(secret);
  });
  it.each([
    "ECONNREFUSED",
    "ECONNRESET",
    "EPIPE",
    "ETIMEDOUT",
    "ENETUNREACH",
    "EHOSTUNREACH",
    "EAI_AGAIN",
    "08001",
    "08006",
    "57P01",
    "57P02",
    "57P03",
  ])("classifies only explicit transient code %s", (code) => {
    const source = Object.assign(new Error(secret), { code });
    const mapped = mapPostgresRepositoryError(source);
    expect(mapped).toBeInstanceOf(RepositoryUnavailableError);
    expect(mapped.cause).toBe(source);
    expect(JSON.stringify(mapped)).not.toMatch(/password|SELECT|stack|cause|private/);
  });
  it.each(["23505", "23503", "40001", "42601", "42P01", "28P01", "08P01", "unknown"])(
    "does not turn %s into unavailability",
    (code) => {
      expect(mapPostgresRepositoryError({ code, message: "connection timeout" })).toBeInstanceOf(
        DatabaseOperationError,
      );
    },
  );
  it("does not read message or infer from nested causes, corruption or migration failures", () => {
    const source = {
      code: "ETIMEDOUT",
      get message() {
        throw new Error("Message accessed");
      },
    };
    expect(mapPostgresRepositoryError(source)).toBeInstanceOf(RepositoryUnavailableError);
    for (const error of [
      new Error("connection timeout"),
      new TypeError("pool closed"),
      { cause: source },
      new DatabaseOperationError("migration_history_mismatch"),
    ])
      expect(mapPostgresRepositoryError(error)).toBeInstanceOf(DatabaseOperationError);
  });
  it.each(["ECONNREFUSED", "23505"])(
    "translates acquisition failures at the real adapter boundary: %s",
    async (code) => {
      const pool = createPostgresPool({ DATABASE_URL: "postgresql://localhost/offline" });
      vi.spyOn(pool, "connect").mockRejectedValue(Object.assign(new Error(secret), { code }));
      const action = vi.fn();
      try {
        await expect(inTransaction(pool, action)).rejects.toBeInstanceOf(
          code === "ECONNREFUSED" ? RepositoryUnavailableError : DatabaseOperationError,
        );
        expect(action).not.toHaveBeenCalled();
        expect(pool.totalCount).toBe(0);
      } finally {
        await pool.end();
      }
    },
  );
  it("detects a closed pool from its lifecycle flags without connecting", async () => {
    const pool = createPostgresPool({ DATABASE_URL: "postgresql://localhost/offline" });
    await pool.end();
    const connect = vi.spyOn(pool, "connect");
    await expect(inTransaction(pool, vi.fn())).rejects.toBeInstanceOf(RepositoryUnavailableError);
    expect(connect).not.toHaveBeenCalled();
  });
});
