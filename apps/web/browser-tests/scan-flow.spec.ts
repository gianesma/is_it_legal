import { test, expect } from "@playwright/test";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { buildPreviewResource } from "../src/lib/scan-ui/preview-fixture";
import { renderReportPdf } from "../src/lib/scan-api/report-pdf";

const terminal = buildPreviewResource();
test("submit, same job, refresh, history, PDF, copy and responsive report", async ({
  page,
  context,
}) => {
  let posts = 0;
  let processing = true;
  const pdf = await renderReportPdf(terminal);
  await writeFile(join(tmpdir(), "site-compliance-qa-report.pdf"), pdf);
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://127.0.0.1:3100") return route.abort();
    if (url.pathname === "/api/v1/scans" && route.request().method() === "POST") {
      posts++;
      return route.fulfill({
        status: 202,
        json: { scanId: terminal.id, disposition: "accepted", apiVersion: "v1" },
      });
    }
    if (url.pathname.endsWith("/report.pdf"))
      return route.fulfill({
        status: 200,
        contentType: "application/pdf",
        headers: { "Content-Disposition": 'attachment; filename="report.pdf"' },
        body: Buffer.from(pdf),
      });
    if (url.pathname === `/api/v1/scans/${terminal.id}`) {
      if (processing)
        return route.fulfill({
          json: {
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
          },
        });
      return route.fulfill({ json: terminal });
    }
    return route.continue();
  });
  await page.goto("/");
  await page.getByLabel("URL del sito", { exact: true }).fill("https://example.com");
  await page.getByLabel("Paese della sede legale").selectOption("IT");
  await page.getByLabel("Mercato mondiale (worldwide)").check();
  await page.getByRole("button", { name: "Avvia scansione", exact: true }).click();
  await expect(page).toHaveURL(`/scans/${terminal.id}`);
  await expect(page.getByText("Passaggio corrente")).toBeVisible();
  processing = false;
  await expect(page.getByRole("heading", { name: "Report completo", exact: true })).toBeVisible();
  expect(posts).toBe(1);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Report completo", exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/");
  await expect(page.locator(".nb-report")).toHaveCount(0);
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Report completo", exact: true })).toBeVisible();
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({
      path: join(tmpdir(), `site-compliance-report-${width}.png`),
      fullPage: false,
    });
  }
  await page.getByRole("button", { name: /Senza segnali statici/ }).click();
  await expect(page.getByText("6 controlli visualizzati", { exact: true })).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Scarica report (PDF)", exact: true }).click();
  const download = await downloadPromise;
  const path = await download.path();
  expect(path).not.toBeNull();
  expect((await readFile(path!)).subarray(0, 5).toString()).toBe("%PDF-");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copia prompt", exact: true }).click();
  await expect(page.getByText("Prompt copiato.", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    "INIZIO_DATI_REPORT_JSON",
  );
  await page.getByRole("button", { name: "Nuova scansione", exact: true }).click();
  await expect(page).toHaveURL("/");
  expect(posts).toBe(1);
});

test("direct unavailable scan reveals only the normal 404", async ({ page }) => {
  await page.route("**/api/v1/scans/*", (route) =>
    route.fulfill({ status: 404, json: { code: "scan_not_found" } }),
  );
  await page.goto("/scans/unavailable");
  await expect(page.getByRole("heading", { name: "404", exact: true })).toBeVisible();
  await expect(page.locator(".nb-report")).toHaveCount(0);
});
