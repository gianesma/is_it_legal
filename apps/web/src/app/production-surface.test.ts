import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Source-level guards for the production Modern Product surface: the real submit flow, the
 * unchanged payload wiring, the report pipeline, the responsive/print structure and the shared
 * primitive set. These tests protect the invariants without running the Next runtime.
 */

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const page = read("page.tsx");
const layout = read("layout.tsx");
const globals = read("globals.css");
const presenter = read("../lib/scan-ui/report-presenter.tsx");
const viewModel = read("../lib/scan-ui/report-view.ts");
const summary = read("../lib/scan-ui/summary.ts");
const ui = read("../../../../packages/ui/src/index.tsx");
const preview = read("preview/page.tsx") + read("preview/preview-report-client.tsx");

describe("production homepage keeps the real scan flow", () => {
  it("submits with the unchanged payload and idempotency key", () => {
    expect(page).toContain("submitScan");
    expect(page).toContain("crypto.randomUUID()");
    expect(page).toContain("targetMarkets: selection");
    expect(page).toContain("operatorCountry");
  });

  it("keeps polling, timeout, retry and the failure messages", () => {
    expect(page).toContain("watchScan");
    expect(page).toContain("readScan");
    expect(page).toContain("Aggiorna stato");
    expect(page).toContain(
      "La verifica richiede più tempo del previsto ed è stata interrotta qui.",
    );
    expect(page).toContain("La scansione richiesta non è più disponibile.");
    expect(page).toContain("Servizio temporaneamente non disponibile. Riprova più tardi.");
    expect(page).toContain("Le scansioni non sono ancora disponibili su questa istanza.");
  });

  it("uses the shared market selector with the exact worldwide semantics", () => {
    expect(page).toContain('from "../lib/scan-ui/market-selector"');
    expect(page).toContain("Paesi o mercati di destinazione");
    expect(page).toContain("Avvia scansione");
  });
});

describe("production report keeps the presentation pipeline", () => {
  it("filters, orders and downloads through the untouched view-model", () => {
    expect(presenter).toContain("filterCards");
    expect(presenter).toContain("OUTCOME_PRIORITY");
    expect(presenter).toContain("FILTER_LABELS");
    expect(presenter).toContain("reportDownloadFilename");
    expect(presenter).toContain("serializeReportPayload");
    expect(presenter).toContain("Nuova scansione");
    expect(presenter).toContain("Scarica report (JSON)");
  });

  it("keeps the neutral static-absence category and the partial-first notice", () => {
    expect(presenter).toContain("not_observed_static");
    expect(presenter).toContain("presentationCounts");
    expect(presenter).toContain("La raccolta delle osservazioni non è completa");
    expect(presenter).toContain("Raccolta parziale");
  });

  it("counts rows, filters and KPIs from the exclusive derived list, never from raw counts", () => {
    // One derivation feeds the rows, the KPI grid and the filter segments, so a control that
    // was reclassified cannot also be counted in its original catalog bucket.
    expect(presenter).not.toContain("model.counts[key]");
    expect(presenter).toContain("model.presentationCounts[key]");
    expect(presenter).toContain("model.orderedCards.length");
    expect(presenter).toContain("filterCards(model.orderedCards, filter)");
    expect(presenter).toContain("filterCards(theme.cards, filter)");
    expect(viewModel).toContain("presentationCounts");
    expect(viewModel).toContain("PRESENTATION_OUTCOMES");
    // The ad-hoc subtraction that compensated for the double count is gone for good.
    expect(viewModel).not.toContain("notObservedStaticCount");
    expect(presenter).not.toContain("notObservedStaticCount");
  });

  it("renders only HTTPS sources and no untrusted HTML", () => {
    expect(presenter).toContain('rel="noopener noreferrer"');
    expect(presenter).not.toContain("dangerouslySetInnerHTML");
  });

  it("labels the jurisdiction from the structured field in both projections", () => {
    for (const source of [viewModel, summary]) {
      expect(source).toContain("jurisdictionLabel(evaluation.jurisdiction)");
      // The catalog display name is never echoed: GB rules must not read as EU ones.
      expect(source).not.toContain("evaluation.jurisdiction.name");
    }
  });
});

describe("shared Modern primitives", () => {
  it("exposes the production primitive set", () => {
    for (const name of [
      "PillHeader",
      "BrandGlyph",
      "StatusPill",
      "ProgressTrack",
      "PhaseChips",
      "FilterPills",
      "KpiBlock",
      "AuditDisclosure",
      "ExpandableDetail",
      "Button",
      "Field",
      "Select",
      "TextInput",
      "Alert",
    ])
      expect(ui).toContain(`export function ${name}`);
  });

  it("removed the old console-era primitives from the shared library", () => {
    for (const gone of [
      "AppHeader",
      "StatusIndicator",
      "SegmentedFilter",
      "CoverageNotice",
      "AuditRow",
      "RecommendationList",
      "Toolbar",
      "PhaseTimeline",
      "SectionHeading",
      "ScanSweep",
      "Metric",
      "Panel",
      "Card",
      // Lab-only primitive: the Trust/Editorial directions were its only consumers.
      "Badge",
    ])
      expect(ui).not.toContain(`export function ${gone}`);
  });
});

describe("responsive structure", () => {
  it("prevents horizontal overflow at narrow widths", () => {
    expect(presenter).toContain("break-all");
    expect(presenter).toContain("min-w-0");
    expect(page).toContain("break-words");
    expect(page).toContain("flex-wrap");
    expect(page).toContain("sm:grid-cols-2");
    expect(page).toContain("sm:col-span-2");
    // The toolbar and the filters wrap instead of scrolling sideways.
    expect(presenter).toContain("flex-wrap");
    // The KPI grid stays at two columns on the narrowest phones and never forces a wide grid.
    expect(presenter).toContain("grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7");
    expect(ui).toContain("break-words");
  });

  it("never hard-codes a pixel width that could overflow a 320px viewport", () => {
    for (const source of [page, layout, globals, presenter, viewModel, ui]) {
      expect(source).not.toMatch(/[ "'](?:min-)?w-\[\d+px\]/);
      expect(source).not.toMatch(/(?:min-)?width:\s*\d+px/);
    }
  });

  it("keeps every interactive control at a 44px touch target with a visible focus ring", () => {
    expect(ui).not.toMatch(/min-h-(?:9|10)\b/);
    expect(ui).toContain('sm: "min-h-11');
    expect(ui).toContain('lg: "min-h-12');
    expect(ui).toContain("focus-visible:outline-2 focus-visible:outline-offset-2");
    expect(globals).toContain(":focus-visible");
    // The homepage CTA is a real target, not a 32px pill.
    expect(page).toContain("inline-flex min-h-11 items-center rounded-full bg-indigo-600");
    // Colour is never the only indicator: every row and every segment carries its label.
    expect(presenter).toContain("outcome={card.outcomeLabel}");
    expect(presenter).toContain("label={FILTER_LABELS[key]}");
    expect(ui).not.toContain("truncate");
  });

  it("self-hosts Inter through next/font in the app shell", () => {
    expect(layout).toContain('from "next/font/google"');
    expect(layout).toContain("Inter(");
    expect(layout).toContain('variable: "--font-inter"');
    expect(layout).toContain('display: "swap"');
    expect(layout).toContain("className={inter.variable}");
    expect(globals).toContain("var(--font-inter)");
  });

  it("keeps reduced-motion and print rules in the global styles", () => {
    expect(globals).toContain("prefers-reduced-motion");
    expect(globals).toContain(".no-print");
    expect(globals).toContain('[data-expandable="content"][hidden]');
    expect(globals).toContain("var(--font-inter)");
  });

  it("prints an essential report: chrome hidden, summary inked, details open, sources shown", () => {
    // The dark KPI panel would print white-on-white: on paper it becomes a light surface.
    expect(globals).toContain('[data-print-surface="summary"]');
    // Closed disclosures print their content and source links print their URL.
    expect(globals).toContain("details[data-expandable]:not([open])");
    expect(globals).toContain('a[href^="http"]::after');
    // Important sections are never cut across pages.
    expect(globals).toContain("break-inside: avoid");
    expect(globals).toContain("break-after: avoid");
    // The interactive chrome is marked not to print; the report body keeps hostname and metadata.
    expect(presenter).toContain('data-print-surface="summary"');
    expect(presenter).toContain("no-print");
    expect(presenter).toContain("{model.hostname ??");
    expect(presenter).toContain("model.catalogVersion");
  });
});

describe("the visual lab is gone", () => {
  it("has no design-lab route left to serve", () => {
    expect(existsSync(fileURLToPath(new URL("design-lab", import.meta.url)))).toBe(false);
  });

  it("keeps no lab gate, direction or fixture in the sources", () => {
    for (const source of [page, layout, globals, presenter, viewModel, summary, preview, ui])
      expect(source).not.toMatch(/design-lab|designLab|SCAN_DESIGN_LAB/);
  });
});
