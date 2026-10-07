import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { managedScanJobSchema } from "@site-compliance/shared";
import {
  createScanApplication,
  ScanExecutionError,
} from "@site-compliance/scanner-core/application";
import { createMemoryScanRepository } from "@site-compliance/database";
import { buildPreviewResource } from "../scan-ui/preview-fixture";
import { createReportPdfHandler } from "./report-pdf-handler";
import { createScanApiHandlers, SCAN_CLIENT_COOKIE_NAME } from "./scan-api";
import type { ScanApiApplication, ScanApiGate, ScanApiRequest } from "./scan-api";

/**
 * The access contract of the complete report, exercised through the real application over the real
 * in-memory repository: ownership, entitlement and the free preview are the ones the product ships,
 * not a stub of them. What is asserted here is the web layer's half — that the single application
 * decision is mapped to exactly one HTTP outcome per surface, that no client value can change it,
 * and that no refusal carries a fragment of the complete report.
 *
 * The fixtures come from the development preview, which is a synthetic scan built through the
 * public schemas: no real site, no personal data, no network.
 */

const NOW = "2026-09-22T10:00:00.000Z";
const OWNER_TOKEN = "A".repeat(43);
const STRANGER_TOKEN = "B".repeat(43);
const ownerScope = createHash("sha256").update(OWNER_TOKEN).digest("hex");
const ACCOUNT_A = "account-a";
const ACCOUNT_B = "account-b";
const PRODUCT = "full_report_single_v1";

const resource = buildPreviewResource();
if (resource.status !== "partial" && resource.status !== "completed")
  throw new Error("Synthetic fixture must be terminal");
const report = resource.report;

function request(cookieToken?: string, extra: Record<string, string> = {}): ScanApiRequest {
  const headers: Record<string, string> = { ...extra };
  if (cookieToken !== undefined) headers["Cookie"] = `${SCAN_CLIENT_COOKIE_NAME}=${cookieToken}`;
  return { headers: new Headers(headers), body: null };
}

/**
 * One platform per test: a real repository with a movable clock, the real application, and the
 * real HTTP handlers. `handlersFor` builds the seam a verified session would use, so the account
 * path and the anonymous path differ only by what the gate resolved — never by what the client
 * sent.
 */
async function platform(owner?: { accountId: string; scopeHash: string }) {
  let nowMs = Date.parse(NOW);
  const repository = createMemoryScanRepository({ clock: () => nowMs });
  const application = createScanApplication({
    repository,
    executor: {
      execute: async () => {
        throw new ScanExecutionError("internal_error");
      },
    },
    id: () => randomUUID(),
    claimToken: () => "claim-token",
    clock: () => new Date(nowMs).toISOString(),
  });
  await repository.createJob(
    managedScanJobSchema.parse({
      id: resource.id,
      request: report.job.request,
      status: "queued",
      phase: "waiting",
      catalogVersion: resource.catalogVersion,
      createdAt: resource.createdAt,
      updatedAt: resource.createdAt,
      attempt: 0,
      clientScopeHash: ownerScope,
    }),
  );
  // The worker path, in order: claim, then the phases, then the terminal report. The token never
  // leaves the platform, exactly as it never leaves a worker, and the timestamps are the report's
  // own, so the stored job is the one the schema would accept from a real run.
  const claimedAt = report.job.startedAt;
  const completedAt = report.job.finishedAt;
  if (claimedAt === undefined || completedAt === undefined) throw new Error("Synthetic timestamps");
  const claim = await repository.claimNext(claimedAt, "claim-token");
  if (!claim) throw new Error("Synthetic job must be claimable");
  for (const phase of ["collecting_evidence", "evaluating", "finalizing"] as const) {
    const moved = await repository.updatePhase(claim.job.id, "claim-token", phase, claimedAt);
    if (moved.status !== "updated") throw new Error("Synthetic job must advance");
  }
  const completed = await repository.completeJob(
    claim.job.id,
    "claim-token",
    claim.origin.originHash,
    report,
    completedAt,
  );
  if (completed.status !== "updated")
    throw new Error(`Synthetic job must complete: ${completed.status}`);
  if (owner) {
    await repository.createOrResolveAccount(
      { provider: "betterauth", subject: `subject-${owner.accountId}` },
      owner.accountId,
      NOW,
    );
    await repository.claimAnonymousScan({
      scanId: resource.id,
      clientScopeHash: owner.scopeHash,
      accountId: owner.accountId,
    });
  }
  const entry: ScanApiApplication = {
    submit: (input) => application.submit(input),
    readStatus: (principal, id) => application.readStatus(principal, id),
    readReport: (principal, id) => application.readReport(principal, id),
  };
  const handlersFor = (accountId: string | null = null) =>
    createScanApiHandlers({
      isEnabled: () => true,
      loadApplication: async () => entry,
      resolveAccountId: async () => accountId,
    });
  const gateFor = (accountId: string | null = null): ScanApiGate => ({
    isEnabled: () => true,
    loadApplication: async () => entry,
    resolveAccountId: async () => accountId,
  });
  return {
    handlersFor,
    gateFor,
    grant: (accountId: string, options: { expiresAt?: string } = {}) =>
      application.grantReportEntitlement({
        accountId,
        scanId: resource.id,
        productCode: PRODUCT,
        provider: "test",
        externalReference: `ref-${randomUUID()}`,
        ...options,
      }),
    revoke: async (accountId: string) => {
      const granted = await application.grantReportEntitlement({
        accountId,
        scanId: resource.id,
        productCode: PRODUCT,
        provider: "test",
        externalReference: `ref-${randomUUID()}`,
      });
      if (!granted.ok || granted.value.status !== "granted") throw new Error("Grant must succeed");
      const entitlement = granted.value.entitlement;
      return application.revokeReportEntitlement(entitlement.id);
    },
    advanceTo: (iso: string) => {
      nowMs = Date.parse(iso);
    },
  };
}

/** Every string the complete report carries that a free projection may never reproduce. */
const forbiddenFragments = [
  report.evaluations[0]!.ruleId,
  report.evaluations[0]!.rationale,
  report.rules[0]!.title,
  report.rules[0]!.normativeSources[0]!.url,
  report.evidence[0]!.observation,
];

describe("the free projection is the only terminal payload of the status route", () => {
  it("returns the closed preview to the owning anonymous scope, with no report key", async () => {
    const { handlersFor } = await platform();
    const response = await handlersFor().readStatus(request(OWNER_TOKEN), resource.id);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
    const text = await response.text();
    expect(text).not.toContain('"report"');
    for (const fragment of forbiddenFragments) expect(text).not.toContain(fragment);
    const body = JSON.parse(text);
    expect(body.status).toBe("partial");
    expect(Object.hasOwn(body, "report")).toBe(false);
    expect(body.preview.commercial).toBe("locked");
    // Exclusive categories: every control belongs to exactly one counter.
    const counts: Record<string, number> = body.preview.counts;
    expect(Object.values(counts).reduce((total, value) => total + value, 0)).toBe(
      body.preview.totalChecks,
    );
  });

  it("keeps showing the free projection to an entitled owner, and still no complete content", async () => {
    const { handlersFor, grant } = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    await grant(ACCOUNT_A);
    const response = await handlersFor(ACCOUNT_A).readStatus(request(), resource.id);
    expect(response.status).toBe(200);
    const text = await response.text();
    const body = JSON.parse(text);
    expect(body.preview.commercial).toBe("unlocked");
    // `unlocked` is a commercial flag, not a second copy of the report.
    expect(Object.hasOwn(body, "report")).toBe(false);
    for (const fragment of forbiddenFragments) expect(text).not.toContain(fragment);
  });
});

describe("the complete report route follows the single access policy", () => {
  it("asks an anonymous owner for a session without ever reading an entitlement", async () => {
    const { handlersFor } = await platform();
    const response = await handlersFor().readReport(request(OWNER_TOKEN), resource.id);
    expect(response.status).toBe(401);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const text = await response.text();
    expect(text).not.toContain('"report"');
    for (const fragment of forbiddenFragments) expect(text).not.toContain(fragment);
  });

  it("locks the owning account that holds no entitlement", async () => {
    const { handlersFor } = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    const response = await handlersFor(ACCOUNT_A).readReport(request(), resource.id);
    expect(response.status).toBe(402);
    expect(response.headers.get("Content-Type")).toBe("application/json");
    expect(await response.json()).toEqual({
      apiVersion: "v1",
      code: "report_locked",
      status: 402,
      productCode: PRODUCT,
      price: { currency: "EUR", minorUnits: 890, display: "€8,90" },
    });
  });

  it("returns the complete report to the owning account holding an active entitlement", async () => {
    const { handlersFor, grant } = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    const granted = await grant(ACCOUNT_A);
    expect(granted.ok && granted.value.status).toBe("granted");
    const response = await handlersFor(ACCOUNT_A).readReport(request(), resource.id);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.status).toBe("partial");
    expect(body.report.evaluations).toHaveLength(report.evaluations.length);
    expect(body.report.rules[0].id).toBe(report.rules[0]!.id);
    // Complete content is only reachable after the whole policy ran.
    expect(JSON.stringify(body)).toContain(report.evaluations[0]!.ruleId);
  });

  it("answers revoked and expired entitlements with the identical lock, never with a reason", async () => {
    const locked = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    const withoutEntitlement = await locked
      .handlersFor(ACCOUNT_A)
      .readReport(request(), resource.id);
    const revoked = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    await revoked.revoke(ACCOUNT_A);
    const expired = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    await expired.grant(ACCOUNT_A, { expiresAt: "2026-09-22T11:00:00.000Z" });
    expired.advanceTo("2026-09-22T12:00:00.000Z");
    for (const response of [
      await revoked.handlersFor(ACCOUNT_A).readReport(request(), resource.id),
      await expired.handlersFor(ACCOUNT_A).readReport(request(), resource.id),
    ]) {
      expect(response.status).toBe(402);
      // Same status, same bytes: a caller cannot tell the three refusals apart.
      expect(await response.text()).toBe(await withoutEntitlement.clone().text());
    }
  });

  it("hides the scan from another account, from a foreign scope and from a claimed scope", async () => {
    const { handlersFor } = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    const missing = await handlersFor(ACCOUNT_A).readReport(request(), "absent-scan");
    for (const response of [
      // Another account, even one holding its own entitlement elsewhere.
      await handlersFor(ACCOUNT_B).readReport(request(), resource.id),
      await handlersFor().readReport(request(STRANGER_TOKEN), resource.id),
      await handlersFor().readReport(request(), resource.id),
      // The scope that created the scan lost its proof the moment the scan was claimed.
      await handlersFor().readReport(request(OWNER_TOKEN), resource.id),
    ]) {
      expect(response.status).toBe(404);
      expect(await response.text()).toBe(await missing.clone().text());
    }
  });

  it("never lets a client value decide the outcome", async () => {
    const { handlersFor } = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    const plain = await handlersFor(ACCOUNT_A).readReport(request(), resource.id);
    const claimed = await handlersFor(ACCOUNT_A).readReport(
      request(undefined, {
        "X-Account-Id": ACCOUNT_A,
        "X-Entitlement": "active",
        "X-Entitlement-State": "unlocked",
        "X-Product-Code": PRODUCT,
        "X-Price": "0.00",
        "X-External-Reference": "ref-forged",
        "X-Provider": "paddle",
        Authorization: "Bearer forged",
      }),
      resource.id,
    );
    expect(plain.status).toBe(402);
    expect(claimed.status).toBe(402);
    const [claimedText, plainText] = await Promise.all([claimed.text(), plain.clone().text()]);
    expect(claimedText).toBe(plainText);
    // The declared price is the catalog's, whatever the request asked for.
    expect(JSON.parse(claimedText)).toMatchObject({
      productCode: PRODUCT,
      price: { currency: "EUR", minorUnits: 890, display: "€8,90" },
    });
    expect(claimedText).not.toMatch(/paddle|checkout|forged/i);
  });

  it("refuses a forged identity even when the scan is unlocked for its real owner", async () => {
    const { handlersFor, grant } = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    await grant(ACCOUNT_A);
    const forged = await handlersFor(ACCOUNT_B).readReport(
      request(undefined, { "X-Account-Id": ACCOUNT_A, "X-Entitlement": "active" }),
      resource.id,
    );
    expect(forged.status).toBe(404);
    expect(await forged.text()).not.toContain('"report"');
  });
});

describe("every complete surface maps the same decision", () => {
  it("returns the same four outcomes on the PDF route, without rendering a refused report", async () => {
    const render = vi.fn(async () => new TextEncoder().encode("%PDF-test"));
    const open = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    await open.grant(ACCOUNT_A);
    const allowed = await createReportPdfHandler(open.gateFor(ACCOUNT_A), render)(
      request(),
      resource.id,
    );
    // Unlocked is the only outcome that renders, and it renders the complete report.
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("Content-Type")).toBe("application/pdf");
    expect(render).toHaveBeenCalledOnce();

    const locked = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    const jsonLocked = await locked.handlersFor(ACCOUNT_A).readReport(request(), resource.id);
    const download = createReportPdfHandler(locked.gateFor(ACCOUNT_A), render);
    render.mockClear();
    const pdfLocked = await download(request(), resource.id);
    expect(pdfLocked.status).toBe(402);
    expect(await pdfLocked.text()).toBe(await jsonLocked.clone().text());
    // The claimed scan is invisible to its former anonymous scope and to every other account, and
    // nothing is rendered for either of them.
    const anonymousDownload = createReportPdfHandler(locked.gateFor(), render);
    expect((await anonymousDownload(request(OWNER_TOKEN), resource.id)).status).toBe(404);
    expect((await anonymousDownload(request(STRANGER_TOKEN), resource.id)).status).toBe(404);
    expect(render).not.toHaveBeenCalled();

    // An anonymous owner of an unclaimed scan is asked for a session, exactly like the JSON route.
    const unclaimed = await platform();
    const unclaimedJson = await unclaimed
      .handlersFor()
      .readReport(request(OWNER_TOKEN), resource.id);
    const pdfAnonymous = await createReportPdfHandler(unclaimed.gateFor(), render)(
      request(OWNER_TOKEN),
      resource.id,
    );
    expect(unclaimedJson.status).toBe(401);
    expect(pdfAnonymous.status).toBe(401);
    expect(render).not.toHaveBeenCalled();
  });

  it("exposes no handler that could grant or revoke an entitlement", () => {
    const handlers = createScanApiHandlers({
      isEnabled: () => true,
      loadApplication: async () => null,
      resolveAccountId: async () => null,
    });
    expect(Object.keys(handlers).sort()).toEqual(["create", "readReport", "readStatus"]);
    const routeFiles: string[] = [];
    const walk = (directory: string) => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const path = `${directory}/${entry.name}`;
        if (entry.isDirectory()) walk(path);
        else if (entry.name === "route.ts") routeFiles.push(path);
      }
    };
    walk(fileURLToPath(new URL("../../app", import.meta.url)));
    expect(routeFiles.length).toBeGreaterThan(0);
    for (const file of routeFiles) {
      const source = readFileSync(file, "utf8");
      expect(source).not.toMatch(/[Gg]rant(Report)?Entitlement|[Rr]evoke(Report)?Entitlement/);
    }
  });

  it("answers a disabled API with one generic 404 and never composes a repository", async () => {
    const loadApplication = vi.fn(async () => null);
    const handlers = createScanApiHandlers({
      isEnabled: () => false,
      loadApplication,
      resolveAccountId: async () => ACCOUNT_A,
    });
    const response = await handlers.readReport(request(OWNER_TOKEN), resource.id);
    expect(response.status).toBe(404);
    expect(await response.text()).toBe("");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
    expect(loadApplication).not.toHaveBeenCalled();
  });
});

describe("refusals stay cacheless and correlated", () => {
  it("keeps no-store and the inbound correlation on every report outcome", async () => {
    const unclaimed = await platform();
    const anonymous = await unclaimed
      .handlersFor()
      .readReport(request(OWNER_TOKEN, { "X-Correlation-Id": "corr-0123456789" }), resource.id);
    expect(anonymous.status).toBe(401);
    const owned = await platform({ accountId: ACCOUNT_A, scopeHash: ownerScope });
    const locked = await owned
      .handlersFor(ACCOUNT_A)
      .readReport(request(undefined, { "X-Correlation-Id": "corr-0123456789" }), resource.id);
    expect(locked.status).toBe(402);
    await owned.grant(ACCOUNT_A);
    const unlocked = await owned
      .handlersFor(ACCOUNT_A)
      .readReport(request(undefined, { "X-Correlation-Id": "corr-0123456789" }), resource.id);
    expect(unlocked.status).toBe(200);
    for (const response of [anonymous, locked, unlocked]) {
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(response.headers.get("X-Correlation-Id")).toBe("corr-0123456789");
      expect(response.headers.get("set-cookie")).toBeNull();
    }
  });
});
