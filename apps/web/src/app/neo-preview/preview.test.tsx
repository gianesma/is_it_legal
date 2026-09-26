import React from "react";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPreviewResource } from "../../lib/scan-ui/preview-fixture";
import {
  buildReportViewModel,
  OUTCOME_PRIORITY,
  serializeReportPayload,
} from "../../lib/scan-ui/report-view";
import { NeoPreview, VIEWS } from "./preview";

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("404");
  },
}));
vi.mock("next/font/local", () => ({ default: () => ({ variable: "local-font" }) }));
import Page from "./page";

const read = (name: string) => readFileSync(fileURLToPath(new URL(name, import.meta.url)), "utf8");
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("isolated Neo preview", () => {
  it.each([
    ["development", undefined],
    ["development", "0"],
    ["production", "1"],
    ["test", "1"],
  ])("returns 404 for %s / %s", (mode, optIn) => {
    vi.stubEnv("NODE_ENV", mode);
    vi.stubEnv("SCAN_NEO_PREVIEW", optIn);
    expect(() => Page()).toThrow("404");
  });
  it("permits only an explicit development opt-in", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SCAN_NEO_PREVIEW", "1");
    expect(Page()).toBeTruthy();
  });
  it("renders three static views without network and preserves the public payload", () => {
    const fetch = vi.fn(() => {
      throw new Error("Network forbidden");
    });
    vi.stubGlobal("fetch", fetch);
    const resource = buildPreviewResource();
    const before = serializeReportPayload(resource);
    for (let view = 0; view < 3; view++) {
      const html = renderToStaticMarkup(<NeoPreview resource={resource} initialView={view} />);
      for (const label of VIEWS) expect(html).toContain(label);
      expect(html).toContain(["Imposta la scansione", "Aggiorna stato", "RACCOLTA PARZIALE"][view]);
      expect(html).not.toMatch(/ownershipToken|clientScopeHash|leaseExpiresAt|idempotencyKey/);
    }
    expect(fetch).not.toHaveBeenCalled();
    expect(serializeReportPayload(resource)).toBe(before);
  });
  it("renders exactly the unchanged exclusive classifications", () => {
    const resource = buildPreviewResource();
    const model = buildReportViewModel(resource)!;
    const html = renderToStaticMarkup(<NeoPreview resource={resource} initialView={2} />);
    expect(model.presentationCounts).toEqual({
      potential_concern: 5,
      technical_error: 0,
      manual_review_required: 4,
      inconclusive: 0,
      not_observed_static: 6,
      no_concern_observed: 4,
      not_applicable: 2,
    });
    for (const key of OUTCOME_PRIORITY)
      expect(html.split(`data-outcome="${key}"`).length - 1).toBe(model.presentationCounts[key]);
    expect(html.indexOf("RACCOLTA PARZIALE")).toBeLessThan(html.indexOf("IL QUADRO OSSERVATO"));
  });
  it("uses unmodified official fonts through scoped local loading", () => {
    for (const [file, hash] of [
      [
        "cabinet-grotesk-variable.woff2",
        "8d5d1213c3913508dcf8b2c76c8c0a91a559529736fab33ad89a5c7030a1d8d9",
      ],
      [
        "satoshi-variable.woff2",
        "e739aff9b4d02c264341d6d4872edcda28e79373aeda936f659566a1cd3eb47f",
      ],
    ]) {
      expect(
        createHash("sha256")
          .update(readFileSync(fileURLToPath(new URL(`fonts/${file}`, import.meta.url))))
          .digest("hex"),
      ).toBe(hash);
    }
    expect(read("page.tsx")).toContain('from "next/font/local"');
    expect(read("preview.module.css")).toContain("var(--neo-body)");
    expect(read("preview.module.css")).toContain("var(--neo-display)");
  });
  it("keeps responsive, keyboard, print and offline boundaries", () => {
    const css = read("preview.module.css");
    const source = read("preview.tsx");
    expect(css).toContain("prefers-reduced-motion");
    expect(css).toContain("@media print");
    expect(css).toContain(":focus-visible");
    expect(css).toContain("min-height: 44px");
    expect(css).toContain("minmax(0, 1fr)");
    expect(source).not.toMatch(
      /fetch\(|XMLHttpRequest|WebSocket|submitScan|watchScan|readScan|setInterval|scanner-core|database|superdesign/i,
    );
    expect(source).toContain("serializeReportPayload(resource)");
    expect(source).toContain("<details className={s.market}");
    for (const production of [
      "../page.tsx",
      "../layout.tsx",
      "../globals.css",
      "../preview/page.tsx",
      "../../lib/scan-ui/report-presenter.tsx",
    ])
      expect(read(production)).not.toMatch(/neo-preview|neo-body|SCAN_NEO_PREVIEW/);
  });
});
