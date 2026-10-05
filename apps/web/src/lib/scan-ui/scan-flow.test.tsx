// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scanResourceV1Schema } from "@site-compliance/shared/scan-api-v1";
import HomePage from "../../app/page";
import { ScanPageClient } from "./scan-page-client";
import { ReportView } from "./report-presenter";
import { buildPreviewResource } from "./preview-fixture";
import { buildCorrectionPrompt } from "./report-export";
import { buildReportViewModel } from "./report-view";

const { push, missing } = vi.hoisted(() => ({ push: vi.fn(), missing: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), notFound: missing }));

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const terminal = buildPreviewResource();
const running = scanResourceV1Schema.parse({
  apiVersion: terminal.apiVersion,
  id: terminal.id,
  url: terminal.url,
  operatorCountry: terminal.operatorCountry,
  targetMarkets: terminal.targetMarkets,
  catalogVersion: terminal.catalogVersion,
  createdAt: terminal.createdAt,
  updatedAt: terminal.updatedAt,
  status: "running",
  phase: "collecting_evidence",
  attempt: 1,
});
function button(text: string) {
  const found = [...container.querySelectorAll("button")].find((node) => node.textContent === text);
  if (!found) throw new Error(`Button missing: ${text}`);
  return found;
}
async function mount(element: React.ReactNode) {
  await act(async () => {
    root.render(element);
  });
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  vi.clearAllMocks();
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  container.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("dedicated scan flow", () => {
  it("submits once then navigates with the returned id, with no inline report or polling", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(
        Response.json({ scanId: "same-job", disposition: "accepted" }, { status: 202 }),
      );
    vi.stubGlobal("fetch", fetchFn);
    await mount(<HomePage />);
    const input = container.querySelector<HTMLInputElement>("#website-url")!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(input, "https://example.com");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      const country = container.querySelector<HTMLSelectElement>("#legal-country")!;
      country.value = "IT";
      country.dispatchEvent(new Event("change", { bubbles: true }));
    });
    const worldwide = [...container.querySelectorAll("input")].find(
      (node) => node.type === "checkbox",
    );
    expect(worldwide).toBeDefined();
    await act(async () => {
      worldwide?.click();
    });
    await act(async () => {
      container
        .querySelector("form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn.mock.calls[0]?.[1].method).toBe("POST");
    expect(push).toHaveBeenCalledWith("/scans/same-job");
    expect(container.querySelector(".nb-report")).toBeNull();
  });

  it("loads directly and follows running to terminal, then reloads the same job", async () => {
    vi.useFakeTimers();
    const fetchFn = vi
      .fn()
      .mockResolvedValueOnce(Response.json(running))
      .mockImplementation(() => Promise.resolve(Response.json(terminal)));
    vi.stubGlobal("fetch", fetchFn);
    await mount(<ScanPageClient scanId={terminal.id} />);
    expect(container.textContent).toContain("Passaggio corrente");
    expect(container.textContent).toContain(new URL(terminal.url).hostname);
    expect(container.querySelector(".nb-report")).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(container.textContent).toContain("Report completo");
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await mount(<ScanPageClient scanId={terminal.id} />);
    expect(container.textContent).toContain("Report completo");
    for (const call of fetchFn.mock.calls) {
      expect(call[0]).toBe(`/api/v1/scans/${terminal.id}`);
      expect(call[1]?.method).not.toBe("POST");
    }
  });

  it("uses the same 404 view for absent scope, other scope and missing job", async () => {
    for (const scanId of [terminal.id, "other-scope", "missing-job"]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
      await mount(<ScanPageClient key={scanId} scanId={scanId} />);
      expect(missing).toHaveBeenCalled();
      expect(container.querySelector(".nb-report")).toBeNull();
    }
  });

  it("keeps timeout, retry and unmount abort without submitting another job", async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn().mockImplementation(() => Promise.resolve(Response.json(running)));
    vi.stubGlobal("fetch", fetchFn);
    await mount(<ScanPageClient scanId={terminal.id} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(125_000);
    });
    expect(container.textContent).toContain("Lo stato della scansione non è andato perso");
    await act(async () => {
      button("Aggiorna stato").click();
    });
    const signal: AbortSignal = fetchFn.mock.calls.at(-1)?.[1].signal;
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    expect(signal.aborted).toBe(true);
    expect(fetchFn.mock.calls.every((call) => call[1].method !== "POST")).toBe(true);
  });
});

describe("readable report and correction prompt", () => {
  it("separates attention, genuine positives and neutral absence with expandable details and filters", async () => {
    await mount(<ReportView resource={terminal} onReset={vi.fn()} />);
    const positive = container.querySelector('[aria-labelledby="positive-title"]')!;
    for (const node of positive.querySelectorAll("[data-outcome]"))
      expect(node.getAttribute("data-outcome")).toBe("no_concern_observed");
    expect(positive.querySelector('[data-outcome="not_observed_static"]')).toBeNull();
    const model = buildReportViewModel(terminal)!;
    expect(
      container.querySelectorAll('[aria-labelledby="attention-title"] .nb-audit'),
    ).toHaveLength(model.attention.length);
    expect(container.querySelector("textarea")?.value).toBe(buildCorrectionPrompt(terminal));
    expect(container.textContent).toContain("Report completo");
    expect(container.textContent).not.toMatch(/\bStampa\b/);
    const filter = [...container.querySelectorAll("button")].find((node) =>
      node.textContent?.startsWith("Senza segnali statici"),
    )!;
    await act(async () => {
      filter.click();
    });
    expect(container.textContent).toContain(
      `${model.presentationCounts.not_observed_static} controlli visualizzati`,
    );
  });

  it("copies the exact deterministic prompt with accessible success and handles failure", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const reset = vi.fn();
    await mount(<ReportView resource={terminal} onReset={reset} />);
    await act(async () => {
      button("Copia prompt").click();
    });
    expect(writeText).toHaveBeenCalledWith(buildCorrectionPrompt(terminal));
    expect(container.textContent).toContain("Prompt copiato.");
    writeText.mockRejectedValueOnce(new Error("denied"));
    await act(async () => {
      button("Copia prompt").click();
    });
    expect(container.textContent).toContain("Seleziona e copia");
    await act(async () => {
      button("Nuova scansione").click();
    });
    expect(reset).toHaveBeenCalledOnce();
  });
});
