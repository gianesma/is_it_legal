// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { managedScanJobSchema, projectReportPreview } from "@site-compliance/shared";
import { scanResourceV1Schema, scanStatusV1Schema } from "@site-compliance/shared/scan-api-v1";
import type { ScanResourceV1, ScanStatusV1 } from "@site-compliance/shared/scan-api-v1";
import { AUTH_API_VERSION } from "@site-compliance/shared/auth-api-v1";
import { NO_CHECKOUT_CAPABILITY } from "@site-compliance/shared";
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
const fixture = buildPreviewResource();
if (fixture.status !== "partial" && fixture.status !== "completed") throw new Error("fixture");
const terminal: Extract<ScanResourceV1, { status: "completed" | "partial" }> = fixture;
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

/**
 * The terminal payload of `GET /api/v1/scans/{id}`: the free projection, built with the same
 * shared function the server uses, and never the stored report. `commercial` is the only variable
 * the page is allowed to branch on, so this is also how the unlocked path is expressed.
 */
type TerminalStatus = Extract<ScanStatusV1, { status: "completed" | "partial" }>;
function terminalStatus(commercial: "locked" | "unlocked"): TerminalStatus {
  const report = terminal.report!;
  const job = managedScanJobSchema.parse({
    ...report.job,
    phase: "completed",
    catalogVersion: terminal.catalogVersion,
    updatedAt: terminal.updatedAt,
    attempt: 1,
    report,
  });
  return scanStatusV1Schema.parse({
    apiVersion: terminal.apiVersion,
    id: terminal.id,
    url: terminal.url,
    operatorCountry: terminal.operatorCountry,
    targetMarkets: terminal.targetMarkets,
    catalogVersion: terminal.catalogVersion,
    createdAt: terminal.createdAt,
    updatedAt: terminal.updatedAt,
    status: terminal.status,
    phase: "completed",
    attempt: 1,
    preview: projectReportPreview(job, commercial),
  }) as TerminalStatus;
}
function button(text: string) {
  const found = [...container.querySelectorAll("button")].find((node) => node.textContent === text);
  if (!found) throw new Error(`Button missing: ${text}`);
  return found;
}
/** The server-resolved commercial capability of this build: a payment is never possible. */
const checkout = NO_CHECKOUT_CAPABILITY;
/** The session route's answer, in the shape the published contract parses. */
const anonymousSession = () => Response.json({ apiVersion: AUTH_API_VERSION, status: "anonymous" });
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
    const status = terminalStatus("locked");
    let polls = 0;
    const fetchFn = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const href = String(input);
      if (href === "/api/v1/auth/session") return anonymousSession();
      polls += 1;
      return Response.json(polls === 1 ? running : status);
    });
    vi.stubGlobal("fetch", fetchFn);
    await mount(<ScanPageClient scanId={terminal.id} checkout={checkout} />);
    expect(container.textContent).toContain("Passaggio corrente");
    expect(container.textContent).toContain(new URL(terminal.url).hostname);
    expect(container.querySelector(".nb-report")).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    // The terminal polling payload is the free projection: the page shows it, and the complete
    // report — which is not in this response — is never requested for a locked caller.
    expect(container.textContent).toContain(status.preview.message);
    expect(container.textContent).toContain("PROIEZIONE GRATUITA DEL REPORT");
    expect(container.querySelector(".nb-report")).toBeNull();
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await mount(<ScanPageClient scanId={terminal.id} checkout={checkout} />);
    await act(async () => {});
    expect(container.textContent).toContain("PROIEZIONE GRATUITA DEL REPORT");
    // The whole page makes reads only — the status of the same job and the state of the session.
    // Nothing here can create a scan, and nothing is ever sent as a mutation.
    const reads = new Set([`/api/v1/scans/${terminal.id}`, "/api/v1/auth/session"]);
    for (const call of fetchFn.mock.calls) {
      expect(reads.has(String(call[0]))).toBe(true);
      expect(call[1]?.method).not.toBe("POST");
    }
  });

  it("asks for the complete report the moment the free projection declares it unlocked", async () => {
    const status = terminalStatus("unlocked");
    const calls: string[] = [];
    const fetchFn = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const href = String(input);
      calls.push(href);
      return href.endsWith("/report") ? Response.json(terminal) : Response.json(status);
    });
    vi.stubGlobal("fetch", fetchFn);
    await mount(<ScanPageClient scanId={terminal.id} checkout={checkout} />);
    await act(async () => {});
    // Two calls, in this order, and only because the caller was already declared unlocked: the
    // complete resource never travels on the polling route, and a caller who already holds the
    // report is never asked for an address or for a claim.
    expect(calls).toEqual([`/api/v1/scans/${terminal.id}`, `/api/v1/scans/${terminal.id}/report`]);
    expect(container.querySelector(".nb-report")).not.toBeNull();
    expect(container.textContent).not.toContain("Sblocca il report completo");
  });

  it("uses the same 404 view for absent scope, other scope and missing job", async () => {
    for (const scanId of [terminal.id, "other-scope", "missing-job"]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
      await mount(<ScanPageClient key={scanId} scanId={scanId} checkout={checkout} />);
      expect(missing).toHaveBeenCalled();
      expect(container.querySelector(".nb-report")).toBeNull();
    }
  });

  it("keeps timeout, retry and unmount abort without submitting another job", async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn().mockImplementation(() => Promise.resolve(Response.json(running)));
    vi.stubGlobal("fetch", fetchFn);
    await mount(<ScanPageClient scanId={terminal.id} checkout={checkout} />);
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
    // The prompt is collapsed by default: the full report is never followed by a wall of text.
    expect(container.querySelector(".nb-prompt")).toBeNull();
    expect(container.textContent).not.toContain("INIZIO_DATI_REPORT_JSON");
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

describe("report hierarchy and prompt placement", () => {
  it("keeps the approved section order with the prompt immediately after the full report", async () => {
    await mount(<ReportView resource={terminal} onReset={vi.fn()} />);
    const shell = container.querySelector(".nb-report-shell")!;
    expect([...shell.children].map((node) => node.className)).toEqual([
      "nb-report-head",
      "nb-report-coverage",
      "nb-report-summary",
      "nb-report-highlights",
      "nb-report-metrics",
      "nb-report-full",
      "nb-report-prompt",
      "nb-report-limitations",
      "nb-report-details",
    ]);
    const full = container.querySelector(".nb-report-full")!;
    expect(full.nextElementSibling?.className).toBe("nb-report-prompt");
    expect(
      [...container.querySelectorAll(".nb-report-shell h1, .nb-report-shell h2")].map(
        (node) => node.textContent,
      ),
    ).toEqual([
      new URL(terminal.url).hostname,
      "Il quadro è limitato all’ambito osservato.",
      "Sintesi esecutiva",
      "Report completo",
      "Prompt per correggere i problemi",
      "Limitazioni della raccolta",
      "Dettagli tecnici e provenienza",
    ]);
  });

  it("opens and closes the prompt panel without ever sending it anywhere", async () => {
    const fetchFn = vi.fn();
    vi.stubGlobal("fetch", fetchFn);
    await mount(<ReportView resource={terminal} onReset={vi.fn()} />);
    const toggle = button("Mostra prompt");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.getAttribute("aria-controls")).toBe("correction-prompt");
    await act(async () => {
      toggle.click();
    });
    const panel = container.querySelector("#correction-prompt")!;
    expect(panel.tagName).toBe("PRE");
    expect(panel.textContent).toBe(buildCorrectionPrompt(terminal));
    expect(button("Nascondi prompt").getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      button("Nascondi prompt").click();
    });
    expect(container.querySelector("#correction-prompt")).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("keeps the exclusive counts and never repeats the same information twice", async () => {
    await mount(<ReportView resource={terminal} onReset={vi.fn()} />);
    const model = buildReportViewModel(terminal)!;
    const counts = model.presentationCounts;
    expect(Object.values(counts).reduce((total, value) => total + value, 0)).toBe(
      model.orderedCards.length,
    );
    // Every row is rendered exactly once in the full report, under its own exclusive category.
    expect(container.querySelectorAll(".nb-report-full [data-outcome]")).toHaveLength(
      model.orderedCards.length,
    );
    const text = container.textContent ?? "";
    const occurrences = (needle: string) => text.split(needle).length - 1;
    expect(occurrences(new URL(terminal.url).hostname)).toBe(1);
    expect(occurrences(model.overall.message)).toBe(1);
    expect(occurrences("INIZIO_DATI_REPORT_JSON")).toBe(0);
  });
});
