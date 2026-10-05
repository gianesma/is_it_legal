import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { ReportView } from "../lib/scan-ui/report-presenter";
import { buildPreviewResource } from "../lib/scan-ui/preview-fixture";
import {
  FILTER_LABELS,
  OUTCOME_PRIORITY,
  buildReportViewModel,
  reportDownloadFilename,
  serializeReportPayload,
} from "../lib/scan-ui/report-view";
import type { ReportFilter } from "../lib/scan-ui/report-view";
import HomePage from "./page";

/**
 * DOM-level guards for the promoted production surfaces: the real homepage form and the real
 * report are rendered from the production components — never from a mock-up — and the structural
 * promises of the approved direction (progressive disclosure, print markers, exclusive counts,
 * labelled filters, the three terminal actions) are asserted on the resulting markup.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const report = () =>
  renderToStaticMarkup(<ReportView resource={buildPreviewResource()} onReset={() => {}} />);

/** Read the rendered KPI cells, in the documented presentation order. */
function kpiCells(markup: string): { value: string; label: string }[] {
  return [...markup.matchAll(/class="nb-kpi"><strong>([^<]*)<\/strong><span>([^<]*)<\/span>/g)].map(
    (match) => ({ value: match[1] ?? "", label: match[2] ?? "" }),
  );
}

describe("the production homepage renders the real form", () => {
  const markup = renderToStaticMarkup(<HomePage />);

  it("offers the three real declarations with their production field names", () => {
    expect(markup).toContain('name="url"');
    expect(markup).toContain('type="url"');
    expect(markup).toContain('id="website-url"');
    expect(markup).toContain("URL del sito");
    expect(markup).toContain('id="legal-country"');
    expect(markup).toContain("Paese della sede legale");
    expect(markup).toContain("Paesi o mercati di destinazione");
    expect(markup).toContain("Mercato mondiale (worldwide)");
  });

  it("submits through the real button and starts idle, with no report invented", () => {
    expect(markup).toContain("Avvia scansione");
    expect(markup).toContain('type="submit"');
    // Nothing is presented as a result before a scan has run.
    expect(markup).toContain("NESSUNA SCANSIONE IN CORSO");
    expect(markup).not.toContain('class="nb-report"');
    expect(markup).not.toContain("REPORT TECNICO");
  });

  it("states the perimeter rather than promising conformity", () => {
    expect(markup).toContain("Nessuna certificazione di conformità");
    expect(markup).not.toMatch(/\bconforme\b|\bcertificato\b|\ba norma di legge\b/i);
  });
});

describe("the production report renders from the real pipeline", () => {
  const resource = buildPreviewResource();
  const model = buildReportViewModel(resource);
  const markup = report();

  it("keeps the hostname and the three terminal actions in the toolbar", () => {
    expect(model).not.toBeNull();
    expect(markup).not.toContain(">Stampa<");
    expect(markup).toContain("Scarica report (PDF)");
    expect(markup).toContain("Scarica dati (JSON)");
    expect(markup).toContain("Nuova scansione");
    expect(markup).toContain(model?.hostname ?? "Destinazione non disponibile");
  });

  it("gives the partial collection priority over every reading below it", () => {
    const notice = markup.indexOf("RACCOLTA PARZIALE");
    const kpis = markup.indexOf("nb-kpis");
    expect(notice).toBeGreaterThan(-1);
    expect(kpis).toBeGreaterThan(-1);
    expect(notice).toBeLessThan(kpis);
  });

  it("carries the exclusive counts, and only those, in the KPI panel", () => {
    expect(model).not.toBeNull();
    expect(kpiCells(markup)).toEqual(
      OUTCOME_PRIORITY.map((key) => ({
        value: String(model?.presentationCounts[key]),
        label: FILTER_LABELS[key],
      })),
    );
    // The segments filter the same derivation, so their sum is the row count — never a second tally.
    const sum = OUTCOME_PRIORITY.reduce(
      (total, key) => total + (model?.presentationCounts[key] ?? 0),
      0,
    );
    expect(sum).toBe(model?.orderedCards.length);
  });

  it("labels every filter segment and every row, so colour is never the only signal", () => {
    const filters: ReportFilter[] = ["all", ...OUTCOME_PRIORITY];
    for (const key of filters) expect(markup).toContain(FILTER_LABELS[key]);
    // Each audit row is a native disclosure carrying its machine-readable classification.
    expect(markup).toContain('data-expandable="true"');
    for (const [, outcome] of markup.matchAll(/data-outcome="([a-z_]+)"/g))
      expect(OUTCOME_PRIORITY).toContain(outcome);
  });

  it("opens the detail progressively, with the sources inside the row", () => {
    expect(markup).toContain("<details");
    expect(markup).toContain("<summary");
    // HTTPS-only sources, opened in a new tab without handing over the opener.
    for (const [, href] of markup.matchAll(/href="([^"]+)"/g))
      if (href && /^http/.test(href) && !href.startsWith("https://"))
        throw new Error(`non-HTTPS source rendered: ${href}`);
    expect(markup).toContain('rel="noopener noreferrer"');
    expect(markup).not.toContain("dangerouslySetInnerHTML");
  });

  it("shows the complete report and correction prompt without downloading", () => {
    expect(markup).toContain("Report completo");
    expect(markup).toContain("Aspetti che richiedono attenzione");
    expect(markup).toContain("Aspetti tecnici positivi osservati");
    expect(markup).toContain("Prompt per correggere i problemi");
  });

  it("downloads the redacted public payload under a safe filename", () => {
    const filename = reportDownloadFilename(resource.id);
    expect(filename).not.toMatch(/[/\\:*?"<>|]/);
    expect(filename.endsWith(".json")).toBe(true);
    // The public projection only. Rule and limitation prose may legitimately mention cookies,
    // so the guard reads key names, never the text of the report.
    const keys: string[] = [];
    (function walk(node: unknown) {
      if (Array.isArray(node)) return node.forEach(walk);
      if (node && typeof node === "object")
        for (const [key, value] of Object.entries(node)) {
          keys.push(key);
          walk(value);
        }
    })(JSON.parse(serializeReportPayload(resource)));
    expect(
      keys.filter((key) => /cookie|secret|token|authorization|password|credential/i.test(key)),
    ).toEqual([]);
    expect(keys).not.toContain("idempotencyKey");
  });

  it("offers a new scan through the same reset the homepage passes", () => {
    const onReset = vi.fn();
    const fresh = renderToStaticMarkup(
      <ReportView resource={resource as ScanResourceV1} onReset={onReset} />,
    );
    expect(fresh).toContain("Nuova scansione");
    expect(onReset).not.toHaveBeenCalled();
  });
});
