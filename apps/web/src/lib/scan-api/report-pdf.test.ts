import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
const absent = { ok: false as const, error: publicScanError("not_found", "waiting"), fields: [] };
function gate(value = job): ScanApiGate {
  return {
    isEnabled: () => true,
    // No session in this suite: every caller is the anonymous scope of its cookie, exactly as the
    // real gate behaves when authentication is not part of the request.
    resolveAccountId: async () => null,
    loadApplication: async () => ({
      submit: vi.fn(),
      readStatus: async () => absent,
      // The PDF handler reads the complete report through the same gated method as the JSON
      // surface: a caller without the owning scope, and a scan without a stored report, are both
      // the same non-enumerable not-found.
      readReport: async (principal, id) =>
        id === value.id &&
        principal.kind === "anonymous" &&
        principal.clientScopeHash === owner &&
        value.report
          ? {
              ok: true as const,
              value: { outcome: "unlocked" as const, job: value, report: value.report },
            }
          : absent,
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
    expect(structure).toContain("/ToUnicode");
    expect(structure).toContain("/FontFile2");
    expect(structure).not.toContain("/Subtype /Image");
  });
  it("embeds Unicode glyphs and exact character mappings across a real multipage report", async () => {
    const unicode = structuredClone(resource);
    if (unicode.status !== "partial" && unicode.status !== "completed") throw new Error("fixture");
    const sample =
      "Perché l’accessibilità è importante: à è é ì ò ù À È É Ì Ò Ù. “Privacy” — € £ © ® ™ • → ≤ ≥ ± × ÷ Ω Ж.";
    unicode.report.evaluations[0]!.rationale = `${sample}\n${"Testo lungo: più chiarezza, qualità e verificabilità. ".repeat(500)}\nFINE TESTO UNICODE`;
    Object.assign(unicode, { clientScopeHash: "PRIVATE_SCOPE", claimToken: "PRIVATE_TOKEN" });
    unicode.report.evidence[0]!.data = { confidential: "PRIVATE_EVIDENCE" };
    const bytes = Buffer.from(await renderReportPdf(unicode));
    const structure = bytes.toString("latin1");
    const streams = [...structure.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((match) => {
      try {
        return inflateSync(Buffer.from(match[1]!, "latin1")).toString("latin1");
      } catch {
        return match[1]!;
      }
    });
    const mappings = streams
      .filter((stream) => stream.includes("begincmap"))
      .join("\n")
      .toLowerCase();
    for (const character of new Set(sample)) {
      expect(mappings).toContain(character.codePointAt(0)!.toString(16).padStart(4, "0"));
    }
    expect((structure.match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(5);
    expect(structure).toContain("/FontFile2");
    expect(structure).not.toContain("/Subtype /Image");
    expect(streams.join("\n")).not.toMatch(/PRIVATE_|clientScopeHash|claimToken/);
    // Optional local QA artifact, never a runtime path or a network operation.
    if (process.env.PDF_UNICODE_QA === "true")
      await writeFile(join(tmpdir(), "site-compliance-unicode-qa.pdf"), bytes);
  });
  it("rejects unsupported or replacement characters instead of altering report text", async () => {
    for (const character of ["\uFFFD", "\u{20000}"]) {
      const unsupported = structuredClone(resource);
      if (unsupported.status !== "partial" && unsupported.status !== "completed")
        throw new Error("fixture");
      unsupported.report.evaluations[0]!.rationale = character;
      await expect(renderReportPdf(unsupported)).rejects.toThrow("pdf_unsupported_character");
    }
  });
});
