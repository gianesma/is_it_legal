import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryScanRepository } from "@site-compliance/database";
import { createPostgresPool } from "@site-compliance/database/postgres";
import {
  createScanApplication,
  ScanExecutionError,
} from "@site-compliance/scanner-core/application";
import {
  createRealScanApiEntry,
  createScanApiGate,
  createSharedScanApiComposition,
} from "./compose";
import type { ScanApiPoolEntry } from "./compose";

vi.mock("@site-compliance/database/postgres", () => ({
  createPostgresPool: vi.fn(),
  createPostgresScanRepository: vi.fn(),
}));

const postgresPoolMock = vi.mocked(createPostgresPool);

afterEach(() => {
  vi.clearAllMocks();
  globalThis.scanApiCompositionState = undefined;
});

function makeEntryFactory(overrides: { failures?: number; delayMs?: number } = {}) {
  let created = 0;
  let disposed = 0;
  const createEntry = vi.fn(async (): Promise<ScanApiPoolEntry> => {
    created++;
    if (overrides.failures !== undefined && created <= overrides.failures) {
      throw new Error(`initialization failed #${created}`);
    }
    if (overrides.delayMs) await new Promise((resolve) => setTimeout(resolve, overrides.delayMs));
    const repository = createMemoryScanRepository();
    const application = createScanApplication({
      repository,
      executor: {
        execute: async () => {
          throw new ScanExecutionError("internal_error");
        },
      },
      id: () => `app-${created}`,
      claimToken: () => "claim",
      clock: () => "2026-09-20T09:00:00.000Z",
    });
    return {
      application: {
        submit: (input: unknown) => application.submit(input),
        read: (id: unknown, clientScopeHash: string) => application.read(id, clientScopeHash),
      },
      dispose: async () => {
        disposed++;
      },
    };
  });
  return { createEntry, counters: () => ({ created, disposed }) };
}

describe("createSharedScanApiComposition", () => {
  it("initializes exactly once under concurrent requests and reuses the entry", async () => {
    const factory = makeEntryFactory({ delayMs: 5 });
    const composition = createSharedScanApiComposition({
      env: () => ({}),
      createEntry: factory.createEntry,
    });
    const first = await Promise.all(Array.from({ length: 8 }, () => composition.loadApplication()));
    expect(factory.createEntry).toHaveBeenCalledTimes(1);
    const second = await composition.loadApplication();
    expect(second).toBe(first[0]);
    expect(factory.createEntry).toHaveBeenCalledTimes(1);
  });

  it("retries after an initialization failure and keeps results shared", async () => {
    const factory = makeEntryFactory({ failures: 1 });
    const composition = createSharedScanApiComposition({
      env: () => ({}),
      createEntry: factory.createEntry,
    });
    await expect(composition.loadApplication()).resolves.toBeNull();
    await expect(composition.loadApplication()).resolves.not.toBeNull();
    await expect(composition.loadApplication()).resolves.not.toBeNull();
    expect(factory.createEntry).toHaveBeenCalledTimes(2);
  });

  it("never leaks failure details, including credentials", async () => {
    const createEntry = vi.fn(async (): Promise<ScanApiPoolEntry> => {
      throw new Error("password=secret-token database=hidden");
    });
    const composition = createSharedScanApiComposition({ env: () => ({}), createEntry });
    await expect(composition.loadApplication()).resolves.toBeNull();
    await expect(composition.loadApplication()).resolves.toBeNull();
    expect(createEntry).toHaveBeenCalledTimes(2);
  });

  it("disposes idempotently and allows a fresh initialization afterwards", async () => {
    const factory = makeEntryFactory();
    const composition = createSharedScanApiComposition({
      env: () => ({}),
      createEntry: factory.createEntry,
    });
    const application = await composition.loadApplication();
    expect(application).not.toBeNull();
    await composition.dispose();
    await composition.dispose();
    expect(factory.counters().disposed).toBe(1);
    const fresh = await composition.loadApplication();
    expect(fresh).not.toBe(application);
    expect(factory.createEntry).toHaveBeenCalledTimes(2);
    await composition.dispose();
  });

  it("tolerates concurrent dispose and load without losing the entry", async () => {
    const factory = makeEntryFactory();
    const composition = createSharedScanApiComposition({
      env: () => ({}),
      createEntry: factory.createEntry,
    });
    const [disposed, loaded] = await Promise.all([
      composition.dispose(),
      composition.loadApplication(),
    ]);
    expect(loaded).not.toBeNull();
    expect(disposed).toBeUndefined();
    await composition.dispose();
    expect(factory.counters().disposed).toBe(1);
  });
});

describe("createScanApiGate", () => {
  it("never initializes when the API is disabled", () => {
    const loadApplication = vi.fn(async () => null);
    const gate = createScanApiGate({ env: () => ({}), loadApplication });
    expect(gate.isEnabled()).toBe(false);
    expect(loadApplication).not.toHaveBeenCalled();
  });

  it("does not open PostgreSQL at import or gate creation time", () => {
    createScanApiGate({ env: () => ({}) });
    expect(postgresPoolMock).not.toHaveBeenCalled();
  });
});

describe("createRealScanApiEntry", () => {
  it("closes the pool when the entry fails after pool creation", async () => {
    const end = vi.fn(async () => undefined);
    // Minimal pg seam fake: the entry only calls end() when setup fails.
    postgresPoolMock.mockImplementation(
      () => ({ end }) as unknown as ReturnType<typeof createPostgresPool>,
    );
    const { createPostgresScanRepository } = await import("@site-compliance/database/postgres");
    vi.mocked(createPostgresScanRepository).mockImplementation(() => {
      throw new Error("repository setup failed");
    });
    const entry = createRealScanApiEntry(() => ({
      DATABASE_URL: "postgresql://postgres:local@localhost:5432/site_compliance_scanner_test",
      DATABASE_SSL: "disable",
      SCAN_LEASE_MS: "120000",
    }));
    await expect(entry()).rejects.toThrow("repository setup failed");
    expect(end).toHaveBeenCalledTimes(1);
  });
});
