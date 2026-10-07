import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Source-level guards for the production surface: the real submit flow, the unchanged payload
 * wiring, the report pipeline, the promoted Neo-Brutalist direction, the self-hosted typography
 * and the responsive/print structure. These tests protect the invariants without running the
 * Next runtime.
 *
 * The direction was promoted from the approved experimental preview; the demonstration code of
 * that preview is gone, so every guard below asserts a production surface, never a mock-up.
 */

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

const page = read("page.tsx");
const scanPage = read("../lib/scan-ui/scan-page-client.tsx");
const layout = read("layout.tsx");
const globals = read("globals.css");
const presenter = read("../lib/scan-ui/report-presenter.tsx");
const viewModel = read("../lib/scan-ui/report-view.ts");
const summary = read("../lib/scan-ui/summary.ts");
const ui = read("../../../../packages/ui/src/index.tsx");
const preview = read("preview/page.tsx") + read("preview/preview-report-client.tsx");
const fontsDir = fileURLToPath(new URL("../fonts/", import.meta.url));
const funnel = read("../lib/scan-ui/funnel.ts");
const authClient = read("../lib/scan-ui/auth-client.ts");
const unlockPanel = read("../lib/scan-ui/unlock-panel.tsx");
const authDialog = read("../lib/scan-ui/auth-dialog.tsx");
const preCheckout = read("../lib/scan-ui/pre-checkout.tsx");
const scanPreview = read("../lib/scan-ui/scan-preview.tsx");
const checkoutCapability = read("../lib/scan-ui/checkout-capability.ts");
const checkoutClient = read("../lib/scan-ui/checkout-client.ts");
const checkoutOverlay = read("../lib/scan-ui/checkout-overlay.ts");
const checkoutV1 = read("../../../../packages/shared/src/checkout-v1.ts");
const scanRoute = read("scans/[scanId]/page.tsx");
const checkout = read("../../../../packages/shared/src/checkout.ts");
const commercial = read("../../../../packages/shared/src/commercial.ts");

describe("production homepage keeps the real scan flow", () => {
  it("submits with the unchanged payload and idempotency key", () => {
    expect(page).toContain("submitScan");
    expect(page).toContain("crypto.randomUUID()");
    expect(page).toContain("targetMarkets: selection");
    expect(page).toContain("operatorCountry");
  });

  it("keeps polling, timeout, retry and the failure messages", () => {
    expect(scanPage).toContain("watchScan");
    expect(scanPage).toContain("readScan");
    expect(scanPage).toContain("Aggiorna stato");
    expect(scanPage).toContain(
      "La verifica richiede più tempo del previsto ed è stata interrotta qui.",
    );
    expect(scanPage).toContain("notFound()");
    expect(page).toContain("Servizio temporaneamente non disponibile. Riprova più tardi.");
    expect(page).toContain("Le scansioni non sono ancora disponibili su questa istanza.");
  });

  it("uses the shared market selector with the exact worldwide semantics", () => {
    expect(page).toContain('from "../lib/scan-ui/market-selector"');
    expect(page).toContain("Paesi o mercati di destinazione");
    expect(page).toContain("Avvia scansione");
  });

  it("renders the report from the live resource, never from demonstration data", () => {
    // The scan page polls the free projection and hands the report to the presenter only from the
    // resource the gated route returned; the public fixture is reachable only from the dev-only
    // preview route, and no complete content is ever taken from a fixture.
    expect(scanPage).toMatch(/<ReportView\s+resource=\{report\}/);
    // The projection travels from the live terminal resource and from nowhere else; the locked
    // area it carries is the page's own, never a second source of report content.
    expect(scanPage).toMatch(/<ScanPreview\s+preview=\{terminal\.preview\}/);
    expect(scanPage).toContain("readReport");
    expect(page).not.toContain("ReportView");
    expect(page).toContain("router.push(`/scans/");
    expect(page).not.toContain("preview-fixture");
    expect(presenter).not.toContain("preview-fixture");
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
    expect(presenter).toContain("Scarica dati (JSON)");
  });

  it("keeps the neutral static-absence category and the partial-first notice", () => {
    expect(presenter).toContain("not_observed_static");
    expect(presenter).toContain("presentationCounts");
    expect(presenter).toContain("La raccolta delle osservazioni non è completa");
    // The badge is written in the approved uppercase literals, like every other badge.
    expect(presenter).toContain("RACCOLTA PARZIALE");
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

describe("shared primitives", () => {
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

  it("carries the classification on the DOM so the exclusive counts are assertable", () => {
    // The presentation outcome is a machine-readable attribute, not only a colour or a label.
    expect(ui).toContain("data-outcome={outcomeKey}");
    expect(presenter).toContain("outcomeKey={card.presentationOutcome}");
  });
});

describe("promoted Neo-Brutalist direction", () => {
  it("keeps the approved palette and the hard, blur-less geometry", () => {
    expect(globals).toContain("--nb-yellow: #ffe17c");
    expect(globals).toContain("--nb-charcoal: #171e19");
    expect(globals).toContain("--nb-sage: #b7c6c2");
    expect(globals).toContain("border: 2px solid #000");
    expect(globals).toContain("box-shadow: 4px 4px 0 #000");
    expect(globals).toContain("box-shadow: 8px 8px 0 #000");
    expect(globals).toContain("box-shadow: 12px 12px 0 #000");
    // A blur radius would soften the direction: no shadow may carry a non-zero one.
    expect(globals).not.toMatch(/box-shadow:[^;]*\d+px\s+\d+px\s+(?!0)\d+px/);
  });

  it("gives buttons physical pressure instead of a colour-only change", () => {
    expect(globals).toContain("transform: translate(4px, 4px)");
    expect(globals).toContain("box-shadow: 0 0 0 #000");
  });

  it("keeps the class vocabulary a single global source of truth for both packages", () => {
    // packages/ui is compiled by tsc and cannot consume a CSS Module, so the design system is
    // global and the primitives are styled by it: the contract is one shared stylesheet.
    expect(globals).toContain('@source "../../../../packages/ui/src"');
    for (const cls of ["nb-root", "nb-wrap", "nb-section", "nb-yellow", "nb-sage", "nb-dark"])
      expect(globals).toContain(`.${cls}`);
    expect(page).toContain("nb-root");
    expect(presenter).toContain("nb-report");
  });
});

describe("responsive structure", () => {
  it("collapses the composition at the approved breakpoints instead of scrolling sideways", () => {
    for (const breakpoint of [
      "@media (max-width: 1100px)",
      "@media (max-width: 800px)",
      "@media (max-width: 480px)",
    ])
      expect(globals).toContain(breakpoint);
    // The multi-column compositions become a single column, and the header wraps.
    expect(globals).toContain("grid-template-columns: 1fr");
    expect(globals).toContain("flex-wrap: wrap");
    // The container is fluid at every width, with a narrower gutter on phones.
    expect(globals).toContain("width: min(100% - 80px, 1280px)");
    expect(globals).toContain("inline-size: calc(100% - 56px)");
    expect(globals).toContain("inline-size: calc(100% - 40px)");
  });

  it("lets long hostnames, URLs and country names break instead of widening the page", () => {
    // Long unbroken strings wrap anywhere, and flex/grid children may shrink below content size.
    expect(globals).toContain("overflow-wrap: anywhere");
    expect(globals).toContain("min-width: 0");
    expect(globals).toContain("word-break: break-all");
    // The report body is never clipped into a single unwrappable line.
    expect(ui).not.toContain("truncate");
  });

  it("never hard-codes a fixed pixel width that could overflow a 320px viewport", () => {
    for (const source of [page, layout, globals, presenter, viewModel, ui]) {
      expect(source).not.toMatch(/[ "'](?:min-)?w-\[\d+px\]/);
      // `max-width` and media queries are the tools that *prevent* overflow, so only
      // unconditional and minimum widths are forbidden here.
      expect(source).not.toMatch(/(?<!max-)(?:min-)?width:\s*\d+px/);
    }
  });

  it("keeps every interactive control at a 44px touch target with a visible focus ring", () => {
    expect(globals).toContain("min-height: 44px");
    expect(globals).toContain("min-height: 48px");
    expect(globals).not.toMatch(/min-height:\s*(?:[1-3]\d|4[0-3])px/);
    expect(globals).toContain(".nb-root :focus-visible");
    expect(globals).toContain("outline: 3px solid #000");
    // On the dark surfaces the ring inverts rather than disappearing.
    expect(globals).toContain("outline-color: #fff");
    // Colour is never the only indicator: every row and every segment carries its label.
    expect(presenter).toContain("outcome={card.outcomeLabel}");
    expect(presenter).toContain("label: FILTER_LABELS[key]");
  });
});

describe("self-hosted typography", () => {
  it("ships exactly the two approved WOFF2 files from a production location", () => {
    expect(existsSync(join(fontsDir, "cabinet-grotesk-variable.woff2"))).toBe(true);
    expect(existsSync(join(fontsDir, "satoshi-variable.woff2"))).toBe(true);
  });

  it("keeps the verified bytes and the documented provenance", () => {
    const sha256 = (name: string) =>
      createHash("sha256")
        .update(readFileSync(join(fontsDir, name)))
        .digest("hex");
    expect(sha256("cabinet-grotesk-variable.woff2")).toBe(
      "8d5d1213c3913508dcf8b2c76c8c0a91a559529736fab33ad89a5c7030a1d8d9",
    );
    expect(sha256("satoshi-variable.woff2")).toBe(
      "e739aff9b4d02c264341d6d4872edcda28e79373aeda936f659566a1cd3eb47f",
    );
    const readme = read("../fonts/README.md");
    expect(readme).toContain("8d5d1213c3913508dcf8b2c76c8c0a91a559529736fab33ad89a5c7030a1d8d9");
    expect(readme).toContain("e739aff9b4d02c264341d6d4872edcda28e79373aeda936f659566a1cd3eb47f");
    expect(readme).toContain("ITF Free Font License");
  });

  it("loads them through next/font/local and never from a runtime CDN", () => {
    expect(layout).toContain('from "next/font/local"');
    expect(layout).not.toContain("next/font/google");
    expect(layout).toContain("cabinet-grotesk-variable.woff2");
    expect(layout).toContain("satoshi-variable.woff2");
    expect(layout).toContain('display: "swap"');
    for (const source of [page, layout, globals, presenter, ui])
      expect(source).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.fontshare\.com/);
  });

  it("actually applies the loaded families to the shipped surfaces", () => {
    expect(layout).toContain('variable: "--font-display"');
    expect(layout).toContain('variable: "--font-body"');
    expect(layout).toContain("cabinetGrotesk.variable");
    expect(layout).toContain("satoshi.variable");
    // Titles use the display family, body and interface the body family, with a sans fallback.
    expect(globals).toContain("font-family: var(--font-display)");
    expect(globals).toContain("font-family: var(--font-body)");
    expect(globals).toContain("var(--font-body), ui-sans-serif");
  });
});

describe("motion, focus and print", () => {
  it("honours reduced motion", () => {
    expect(globals).toContain("@media (prefers-reduced-motion: reduce)");
    expect(globals).toContain("animation: none !important");
  });

  it("has no print path and downloads a real PDF", () => {
    expect(presenter).not.toContain("window.print");
    expect(presenter).not.toMatch(/>\s*Stampa\s*</);
    expect(presenter).toContain("Scarica report (PDF)");
    expect(presenter).toContain("/report.pdf");
  });
});

describe("the unlock funnel", () => {
  it("resolves the commercial capability on the server, never inside a component", () => {
    expect(scanRoute).toContain("readCheckoutCapability");
    expect(checkoutCapability).toContain("env.SCAN_CHECKOUT_PROVIDER");
    // The environment is not an input: a preview deployment and a production one answer the same.
    // The check is on the read, not on the word: the module documents why it does not make one.
    expect(checkoutCapability).not.toMatch(/\.NODE_ENV/);
    // The shipped registry is closed and total, and it is the only place a provider is named: the
    // shared contract carries no host, no credential and no environment pairing, so nothing it
    // exports can point a client at a payment endpoint.
    expect(checkout).toContain("CHECKOUT_PROVIDER_REGISTRY");
    expect(checkout).toContain("none: false");
    expect(checkout).toContain("paddle: true");
    // The four states a deployment can be in, and the two halves they are resolved from: a payment
    // needs the server half that creates a transaction and the browser half that opens its
    // checkout, and only both of them light up the control.
    for (const status of ["disabled", "server_only", "browser_only", "available"])
      expect(checkout).toContain(`"${status}"`);
    expect(checkout).toContain("halves.server && halves.browser");
    expect(checkout).toContain('capability.status === "available"');
    expect(checkout).not.toMatch(/https?:\/\//i);
    expect(checkout).not.toMatch(/paddle\.com|api\.paddle|sandbox-api/i);
    expect(checkout).not.toMatch(/\bapiKey\b|\bwebhookSecret\b|\bpriceId\b|\bBearer\b/);
    // The control is inert until a capability says otherwise, and it starts nothing on its own:
    // the capability decides whether there is anything to continue to, and the payment's own phase
    // decides whether the control is live at this instant. Both are derived, neither is a state a
    // component could set, and the screen reaches no network of its own.
    expect(preCheckout).toContain('"Pagamento non ancora disponibile"');
    expect(preCheckout).toContain('"Continua al pagamento"');
    expect(preCheckout).toContain("disabled={!live}");
    expect(preCheckout).toContain("const payable = enabled && onContinue !== undefined");
    expect(preCheckout).not.toMatch(/window\.open|location\.href|fetch\(/);
    // One module may name the provider, and it is the seam that loads it and nothing else: the
    // page, the paywall, the dialog and the funnel speak of a checkout, which is all any of them
    // needs to know about it.
    expect(checkoutOverlay).toContain('import("@paddle/paddle-js")');
    for (const source of [preCheckout, scanPage, unlockPanel, authDialog, checkoutClient])
      expect(source).not.toMatch(/paddle|stripe|paypal/i);
  });

  it("sends the empty body the checkout contract requires, and no purchase detail at all", () => {
    // Every input of a purchase is server-side, so the request carries nothing: no price, no
    // currency, no product code, no address, no account and no custom data — and the contract
    // refuses a body with any field rather than ignoring one.
    expect(checkoutClient).toContain('body: "{}"');
    expect(checkoutClient).toContain("checkoutResponseV1Schema.safeParse");
    expect(checkoutClient).not.toContain("priceId");
    expect(checkoutClient).not.toMatch(/customData|custom_data|accountId|email/i);
    // The answer is parsed with the contract's own closed schema before anything downstream sees
    // it: a 200 that does not parse is unavailability, never a transaction identifier.
    expect(checkoutV1).toContain("z.strictObject");
    expect(checkoutV1).toContain("checkoutReadyV1Schema");
    expect(checkoutV1).toContain("checkoutAlreadyUnlockedV1Schema");
  });

  it("treats every event from the checkout as information the interface may act on, not as a grant", () => {
    // The overlay is opened with the transaction the server created and with nothing else: no
    // items, no price, no customer, no custom data, and no success URL that could imply this page
    // can acknowledge a payment.
    expect(checkoutOverlay).toContain('displayMode: "overlay"');
    expect(checkoutOverlay).toContain('variant: "one-page"');
    expect(checkoutOverlay).toContain('const CHECKOUT_LOCALE = "it"');
    expect(checkoutOverlay).toContain("locale: CHECKOUT_LOCALE");
    expect(checkoutOverlay).toContain('environment: options.environment === "sandbox"');
    // The open call carries the transaction and the display settings, and no key of a purchase this
    // page could describe on its own.
    expect(checkoutOverlay).toMatch(
      /instance\.Checkout\.open\(\{ transactionId, settings: CHECKOUT_SETTINGS \}\)/,
    );
    expect(checkoutOverlay).not.toMatch(/successUrl:|items:|customData:|customerId:|customer:/);
    // The library is not imported at module scope: it is loaded by a dynamic import evaluated
    // inside a function, so nothing about it is fetched while the page is open, during a scan or
    // while the preview is read.
    expect(checkoutOverlay).toMatch(/return \(\) => import\("@paddle\/paddle-js"\)/);
    // What the page does with those events: it asks its own server and nothing else. The wait is
    // the existing bounded poller over the existing projection — no new endpoint, no second scan,
    // no provider call — and the entitlement it ends on is one the server verified for itself.
    expect(scanPage).toContain("ENTITLEMENT_POLL_SCHEDULE");
    expect(scanPage).toContain("readScanStatus");
    expect(scanPage).toContain('type: "payment_received"');
    expect(scanPage).toContain('type: "entitlement_active"');
    expect(scanPage).toContain('dispatch({ type: "entitlement_pending" })');
    // A browser event never unlocks anything: the only transition to the report is the one the
    // server's own answer causes, and the report itself is read from the gated route.
    expect(scanPage).toMatch(
      /setReport\(read\.resource\);\s*\n\s*dispatch\(\{ type: "entitlement_active" \}\)/,
    );
  });

  it("never stores the address, the code or the session in the browser", () => {
    for (const source of [authClient, authDialog, scanPage, unlockPanel, funnel]) {
      // The check is on the access, not on the word: each module documents what it never writes,
      // and a comment cannot store anything.
      expect(source).not.toMatch(/localStorage\s*[.[]|sessionStorage\s*[.[]/);
      expect(source).not.toMatch(/document\.cookie/);
    }
  });

  it("claims the scan with the session alone, and never with an identity", () => {
    // The body is empty on purpose: the account comes from the session cookie and the anonymous
    // proof from the scoped cookie, so neither is ever composed by this code.
    expect(authClient).toMatch(/\/claim`,\s*\{\},/);
    for (const source of [authClient, authDialog, scanPage, unlockPanel]) {
      expect(source).not.toContain("accountId");
      expect(source).not.toContain("clientScopeHash");
      expect(source).not.toMatch(/\bsubject\b/);
    }
  });

  it("keeps the locked area decorative and free of report content", () => {
    // The placeholders are empty elements with percentage widths: a bar has no text to leak, and
    // the paragraph that explains the block to a screen reader is the only sentence in the area.
    expect(unlockPanel).toContain('aria-hidden="true"');
    expect(unlockPanel).toContain("nb-skeleton");
    expect(unlockPanel).toContain("sr-only");
    expect(globals).toContain(".nb-skeleton-wide");
    expect(globals).toContain("inline-size: 64%");
    // The blur is not a filter over delivered content: no blur, and no blurred shadow anywhere.
    expect(globals).not.toMatch(/filter:\s*blur/);
    expect(globals).not.toMatch(/backdrop-filter/);
    expect(unlockPanel).not.toContain("dangerouslySetInnerHTML");
  });

  it("composes the price and the durations from the shared commercial contract", () => {
    expect(unlockPanel).toContain("FULL_REPORT_PRODUCT.priceDisplay");
    expect(unlockPanel).toContain("REPORT_UNLOCKED_AVAILABILITY_DAYS");
    expect(scanPreview).toContain("REPORT_FREE_PREVIEW_DAYS");
    expect(commercial).toContain('PRODUCT_PRICE_DISPLAY = "€8,90"');
    // The page and the dialog compose no amount and no duration of their own.
    expect(scanPage).not.toContain("€8,90");
    expect(authDialog).not.toContain("€");
  });

  it("prints the projection as a projection, never as the complete report", () => {
    expect(globals).toContain("@media print");
    expect(globals).toContain(".nb-locked-fade,\n  .nb-locked-rows");
    expect(globals).toContain(".nb-dialog-backdrop {\n    display: none;");
  });
});

describe("the experimental preview is gone", () => {
  it("has no /neo-preview route left to serve", () => {
    expect(existsSync(fileURLToPath(new URL("neo-preview", import.meta.url)))).toBe(false);
  });

  it("keeps no preview component, gate or direction toggle in the production surfaces", () => {
    for (const source of [page, layout, globals, presenter, viewModel, summary, preview, ui])
      expect(source).not.toMatch(/neo-preview|neoPreview|SCAN_NEO_PREVIEW/);
  });

  it("keeps /preview development-only, behind the explicit opt-in", () => {
    expect(preview).toContain('process.env.NODE_ENV !== "development"');
    expect(preview).toContain('process.env.SCAN_PREVIEW_REPORT !== "1"');
    expect(preview).toContain("notFound()");
  });

  it("has no design-lab route left to serve", () => {
    expect(existsSync(fileURLToPath(new URL("design-lab", import.meta.url)))).toBe(false);
  });

  it("keeps no lab gate, direction or fixture in the sources", () => {
    for (const source of [page, layout, globals, presenter, viewModel, summary, preview, ui])
      expect(source).not.toMatch(/design-lab|designLab|SCAN_DESIGN_LAB/);
  });
});
