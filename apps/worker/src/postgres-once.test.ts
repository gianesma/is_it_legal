import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApplicationResult } from "@site-compliance/scanner-core/application";
import type * as applicationModule from "@site-compliance/scanner-core/application";
import type { ManagedScanJob } from "@site-compliance/shared";
const mocks = vi.hoisted(() => ({
  end: vi.fn(),
  pool: vi.fn(),
  repository: vi.fn(),
  runNext: vi.fn<() => Promise<ApplicationResult<ManagedScanJob | null>>>(),
}));
vi.mock("@site-compliance/database/postgres", () => ({
  createPostgresPool: mocks.pool,
  createPostgresScanRepository: mocks.repository,
}));
vi.mock("@site-compliance/scanner-core/application", async (original) => ({
  ...(await original<typeof applicationModule>()),
  createScanApplication: () => ({ runNext: mocks.runNext }),
}));
import { runPostgresOnce } from "./postgres-once.js";
describe("explicit PostgreSQL run-once resource ownership", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.end.mockResolvedValue(undefined);
    mocks.pool.mockReturnValue({ end: mocks.end });
  });
  it("does not open a pool without explicit valid configuration", async () => {
    await expect(runPostgresOnce({})).rejects.toThrow("DATABASE_URL");
    expect(mocks.pool).not.toHaveBeenCalled();
  });
  it("closes the pool after an empty queue", async () => {
    mocks.runNext.mockResolvedValue({ ok: true, value: null });
    expect(await runPostgresOnce({ DATABASE_URL: "postgresql://localhost/dev" })).toBeNull();
    expect(mocks.runNext).toHaveBeenCalledTimes(1);
    expect(mocks.end).toHaveBeenCalledTimes(1);
  });
  it("closes the pool even when execution throws", async () => {
    mocks.runNext.mockRejectedValue(new Error("storage unavailable"));
    await expect(runPostgresOnce({ DATABASE_URL: "postgresql://localhost/dev" })).rejects.toThrow();
    expect(mocks.end).toHaveBeenCalledTimes(1);
  });
});
