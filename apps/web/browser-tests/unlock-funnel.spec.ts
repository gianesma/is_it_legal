import { test, expect } from "@playwright/test";
import type { Page, Route } from "@playwright/test";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { managedScanJobSchema, projectReportPreview } from "@site-compliance/shared";
import { scanStatusV1Schema } from "@site-compliance/shared/scan-api-v1";
import { buildPreviewResource } from "../src/lib/scan-ui/preview-fixture";

/**
 * The unlock funnel in a real browser, at the widths the interface must hold.
 *
 * Everything below is observed on the page itself: no endpoint was added for it, the routes are the
 * documented ones, and the answers are fulfilled by the test. The two claims that cannot be made
 * from a unit test are made here — that the locked composition actually reads as content at 390 and
 * 1440 pixels, and that printing the free projection cannot produce something that passes for the
 * complete report.
 */

const terminal = buildPreviewResource();
if (terminal.status !== "partial" && terminal.status !== "completed") throw new Error("fixture");
const report = terminal.report!;

/** The terminal projection, exactly as the server builds it: the preview, never the report. */
function status(commercial: "locked" | "unlocked") {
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
  });
}

const running = {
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
};

/** Everything that exists only inside the stored report. */
const REPORT_ONLY = [
  ...report.evaluations.map((entry) => entry.ruleId),
  ...report.evaluations.map((entry) => entry.rationale),
];

const scanPath = `/api/v1/scans/${terminal.id}`;
const reportPath = `${scanPath}/report`;
const claimPath = `${scanPath}/claim`;

type Stub = {
  readonly status?: unknown;
  readonly session?: "authenticated" | "anonymous" | number;
  readonly code?: number;
  readonly verify?: number;
  readonly claim?: number;
  readonly report?: number;
};

/** The pages' whole API, fulfilled by the test. Anything unhandled falls through to the app. */
async function api(page: Page, stub: Stub) {
  const requests: string[] = [];
  await page.route("**/*", async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== "http://127.0.0.1:3100") return route.abort();
    const path = url.pathname;
    if (!path.startsWith("/api/")) return route.continue();
    requests.push(path);
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body });
    if (path === "/api/v1/auth/session") {
      if (typeof stub.session === "number")
        return route.fulfill({ status: stub.session, body: "" });
      if (request.method() === "POST")
        return json({ apiVersion: "v1", status: "authenticated" }, stub.verify ?? 200);
      return json({ apiVersion: "v1", status: stub.session ?? "anonymous" });
    }
    if (path === "/api/v1/auth/code")
      return json({ apiVersion: "v1", disposition: "accepted" }, stub.code ?? 202);
    if (path === claimPath) return json({ status: "claimed" }, stub.claim ?? 200);
    if (path === reportPath) {
      const answer = stub.report ?? 402;
      if (answer === 200) return json(terminal);
      if (answer === 402)
        return json(
          {
            apiVersion: "v1",
            code: "report_locked",
            status: 402,
            productCode: "full_report_single_v1",
            price: { currency: "EUR", minorUnits: 890, display: "€8,90" },
          },
          402,
        );
      return route.fulfill({ status: answer, body: "" });
    }
    if (path === scanPath) return json(stub.status ?? status("locked"), 200);
    return json({}, 200);
  });
  return requests;
}

const widths = [320, 390, 768, 1024, 1440] as const;

async function noOverflow(page: Page, name: string) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      `horizontal overflow at ${width}px`,
    ).toBe(true);
    await page.screenshot({
      path: join(tmpdir(), `site-compliance-${name}-${width}.png`),
      fullPage: false,
    });
  }
}

test("the anonymous preview reads as content, hides no data and prints as itself", async ({
  page,
}) => {
  const requests = await api(page, { session: "anonymous", status: status("locked") });
  await page.goto(`/scans/${terminal.id}`);

  // The free answer first: the summary, the risk and the exclusive counts, all from the projection.
  await expect(page.getByText("PROIEZIONE GRATUITA DEL REPORT")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Quadro generale della scansione" }),
  ).toBeVisible();
  await expect(page.getByText("Rischio tecnico massimo osservato")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Controlli per categoria" })).toBeVisible();

  // The invitation, verbatim, with the retention note after it.
  await expect(
    page.getByRole("button", { name: "Sblocca il report completo — €8,90" }),
  ).toBeVisible();
  await expect(
    page.getByText("Pagamento una tantum. Include dettagli dei controlli", { exact: false }),
  ).toBeVisible();
  await expect(page.getByText(/resta consultabile per 7 giorni dalla conclusione/)).toBeVisible();

  // The locked area is composed of generic sections and empty bars: nothing of the report is in
  // the document, because nothing of the report was ever sent to it.
  await expect(page.locator(".nb-locked-item")).toHaveCount(9);
  await expect(page.locator(".nb-locked-rows")).toHaveCount(4);
  expect(await page.locator(".nb-locked-rows").first().textContent()).toBe("");
  const html = await page.evaluate(() => document.body.innerHTML);
  for (const secret of REPORT_ONLY) expect(html).not.toContain(secret);
  expect(requests).not.toContain(reportPath);
  await expect(page.locator(".nb-report")).toHaveCount(0);

  await noOverflow(page, "preview");

  // Print: the decorative band and the placeholders drop out, the label and the call to action
  // stay, and the page is still a projection — never something that passes for the report.
  await page.emulateMedia({ media: "print" });
  expect(
    await page.evaluate(() => getComputedStyle(document.querySelector(".nb-locked-rows")!).display),
  ).toBe("none");
  await expect(page.getByRole("heading", { name: "Report completo", exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sblocca il report completo — €8,90" }),
  ).toBeVisible();
  await expect(page.locator(".nb-report")).toHaveCount(0);
  const printed = await page.evaluate(() => document.body.innerHTML);
  for (const secret of REPORT_ONLY) expect(printed).not.toContain(secret);
  await page.screenshot({
    path: join(tmpdir(), "site-compliance-preview-print.png"),
    fullPage: true,
  });
  await page.emulateMedia({ media: "screen" });
});

test("the dialog, the claim and the pre-checkout, with nothing kept in the browser", async ({
  page,
}) => {
  const requests = await api(page, {
    session: "anonymous",
    status: status("locked"),
    report: 402,
  });
  await page.goto(`/scans/${terminal.id}`);
  const cta = page.getByRole("button", { name: "Sblocca il report completo — €8,90" });
  await cta.click();

  // Step one: the address, with the explanation and no password field in sight.
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByLabel("Indirizzo email")).toBeFocused();
  await expect(page.getByText("Non serve una password")).toBeVisible();
  expect(await page.locator('input[type="password"]').count()).toBe(0);
  await page.getByLabel("Indirizzo email").fill("person@example.com");
  await page.getByRole("button", { name: "Invia codice" }).click();

  // Step two: one curated field for the six digits.
  await expect(page.getByRole("heading", { name: "Inserisci il codice" })).toBeVisible();
  const code = page.getByLabel("Codice a 6 cifre");
  expect(await code.getAttribute("inputmode")).toBe("numeric");
  expect(await code.getAttribute("autocomplete")).toBe("one-time-code");
  await code.fill("123456");
  await page.getByRole("button", { name: "Verifica codice" }).click();

  // The claim runs by itself, the projection is read again, and the pre-checkout is the screen.
  await expect(page.getByText("Manca solo lo sblocco del report completo")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Report completo", exact: true })).toBeVisible();
  await expect(page.getByText("€8,90")).toBeVisible();
  await expect(page.getByText("Una tantum")).toBeVisible();
  const pay = page.getByRole("button", { name: "Pagamento non ancora disponibile" });
  await expect(pay).toBeDisabled();
  await expect(page.getByText("Non è stato addebitato nulla")).toBeVisible();
  await expect(page.locator(".nb-report")).toHaveCount(0);
  expect(requests).toContain(claimPath);
  expect(requests.filter((path) => path === claimPath)).toHaveLength(1);

  // Nothing personal survives the flow: no address, no code, no session, in any storage.
  expect(
    await page.evaluate(() => [localStorage.length, sessionStorage.length, document.cookie.length]),
  ).toEqual([0, 0, 0]);
  const html = await page.evaluate(() => document.body.innerHTML);
  expect(html).not.toContain("person@example.com");
  expect(html).not.toContain("123456");

  await noOverflow(page, "checkout");
});

test("the dialog closes on Escape and gives the focus back to the call to action", async ({
  page,
}) => {
  await api(page, { session: "anonymous", status: status("locked") });
  await page.goto(`/scans/${terminal.id}`);
  const cta = page.getByRole("button", { name: "Sblocca il report completo — €8,90" });
  await cta.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(cta).toBeFocused();
  // Closing is not losing the scan: the projection is still there and the invitation reopens.
  await expect(page.getByText("PROIEZIONE GRATUITA DEL REPORT")).toBeVisible();
  await cta.click();
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("an already unlocked caller reads the report, and only there do the exports appear", async ({
  page,
}) => {
  await api(page, { session: "authenticated", status: status("unlocked"), report: 200 });
  await page.goto(`/scans/${terminal.id}`);
  await expect(page.locator(".nb-report")).toBeVisible();
  await expect(page.getByRole("button", { name: "Scarica report (PDF)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Scarica dati (JSON)" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Mostra prompt" })).toBeVisible();
  expect(await page.getByText("Sblocca il report completo").count()).toBe(0);
  expect(await page.locator(".nb-locked").count()).toBe(0);
  await noOverflow(page, "unlocked");
});

test("a report that cannot be read says one sentence, and a running scan stays itself", async ({
  page,
}) => {
  await api(page, { session: "authenticated", status: status("locked"), claim: 200, report: 503 });
  await page.goto(`/scans/${terminal.id}`);
  await expect(page.getByText("Si è verificato un errore temporaneo")).toBeVisible();
  // The visible answer carries no infrastructure detail: no status code, no host, no stack.
  const seen = await page.evaluate(() => document.querySelector("main")!.innerText);
  expect(seen).not.toMatch(/stack|localhost|http:\/\/|\b503\b/i);
  await expect(page.locator(".nb-report")).toHaveCount(0);

  // Mid-scan: the phase list, and no provisional report of any kind.
  await page.unroute("**/*");
  await api(page, { session: "anonymous", status: running });
  await page.goto(`/scans/${terminal.id}?fresh`);
  await expect(page.getByText("Passaggio corrente")).toBeVisible();
  await expect(page.locator(".nb-report")).toHaveCount(0);
  await expect(page.locator(".nb-preview-head")).toHaveCount(0);
  await noOverflow(page, "running");
});
