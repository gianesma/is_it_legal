import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { managedScanJobSchema, publicScanError } from "@site-compliance/shared";
import { buildPreviewResource } from "../scan-ui/preview-fixture";
import { createReportPdfHandler } from "./report-pdf-handler";
import { renderReportPdf } from "./report-pdf";
import type { ScanApiGate } from "./scan-api";

const resource = buildPreviewResource();
if (resource.status !== "partial" && resource.status !== "completed") throw new Error("fixture");
const job = managedScanJobSchema.parse({
  id: resource.id,
  request: resource.report.job.request,
  status: resource.status,
  phase: resource.phase,
  catalogVersion: resource.catalogVersion,
  createdAt: resource.createdAt,
  updatedAt: resource.updatedAt,
  attempt: 1,
  report: resource.report,
  startedAt: resource.report.job.startedAt,
  finishedAt: resource.report.job.finishedAt,
});
const token = "A".repeat(43);
const owner = createHash("sha256").update(token).digest("hex");
const request = (value?: string) => ({
  headers: new Headers(value ? { Cookie: `scan_client=${value}` } : {}),
  body: null,
});
function gate(value = job): ScanApiGate {
  return {
    isEnabled: () => true,
    loadApplication: async () => ({
      submit: vi.fn(),
      read: async (id, scope) =>
        id === value.id && scope === owner
          ? { ok: true, value }
          : { ok: false, error: publicScanError("not_found", "waiting"), fields: [] },
    }),
  };
}
describe("scoped PDF download", () => {
  it("returns a real PDF attachment for the owning scope", async () => {
    const response = await createReportPdfHandler(gate())(request(token), job.id);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Content-Disposition")).toBe(
      'attachment; filename="site-compliance-report-preview-job.pdf"',
    );
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toBeNull();
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    expect(bytes.toString("latin1")).not.toContain(token);
    expect(bytes.toString("latin1")).not.toContain(owner);
  });
  it("uses indistinguishable 404s for absent/different scope and missing job, before rendering", async () => {
    const render = vi.fn(renderReportPdf);
    const download = createReportPdfHandler(gate(), render);
    const responses = await Promise.all([
      download(request(), job.id),
      download(request("B".repeat(43)), job.id),
      download(request(token), "missing"),
    ]);
    expect(responses.map((response) => response.status)).toEqual([404, 404, 404]);
    const texts = await Promise.all(responses.map((response) => response.text()));
    expect(new Set(texts).size).toBe(1);
    expect(render).not.toHaveBeenCalled();
  });
  it("refuses a nonterminal job and sanitizes rendering errors", async () => {
    const queued = managedScanJobSchema.parse({
      id: job.id,
      request: job.request,
      status: "queued",
      phase: "waiting",
      catalogVersion: job.catalogVersion,
      createdAt: job.createdAt,
      updatedAt: job.createdAt,
      attempt: 0,
    });
    const render = vi.fn(renderReportPdf);
    expect(
      (await createReportPdfHandler(gate(queued), render)(request(token), job.id)).status,
    ).toBe(404);
    expect(render).not.toHaveBeenCalled();
    const response = await createReportPdfHandler(gate(), async () => {
      throw new Error("SECRET_DB_URL");
    })(request(token), job.id);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("SECRET_DB_URL");
  });
  it("passes only the public redacted payload to the renderer", async () => {
    const internal = structuredClone(job);
    Object.assign(internal, {
      clientScopeHash: owner,
      claimToken: "SECRET_TOKEN",
      idempotencyKey: "SECRET_KEY",
    });
    if (!internal.report) throw new Error("fixture");
    internal.report.evidence[0]!.data = { confidential: "SECRET_EVIDENCE" };
    const render = vi.fn(async () => new TextEncoder().encode("%PDF-test"));
    await createReportPdfHandler(gate(internal), render)(request(token), job.id);
    expect(render).toHaveBeenCalledOnce();
    expect(JSON.stringify(render.mock.calls)).not.toMatch(
      /SECRET_|clientScopeHash|claimToken|idempotencyKey/,
    );
  });
  it("paginates long paragraphs and unbroken text without rasterizing the document", async () => {
    const long = structuredClone(resource);
    if (long.status !== "partial" && long.status !== "completed") throw new Error("fixture");
    long.report.evaluations[0]!.rationale =
      "Testo lungo leggibile è à ù. ".repeat(1000) + "hostname".repeat(100);
    const bytes = Buffer.from(await renderReportPdf(long));
    const structure = bytes.toString("latin1");
    expect((structure.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(5);
    expect(structure).toContain("/WinAnsiEncoding");
    expect(structure).not.toContain("/Subtype /Image");
  });
});
