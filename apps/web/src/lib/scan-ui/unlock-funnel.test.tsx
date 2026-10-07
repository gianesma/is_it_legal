// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_API_VERSION, authProblemDefinitionsV1 } from "@site-compliance/shared/auth-api-v1";
import type { AuthProblemCodeV1 } from "@site-compliance/shared/auth-api-v1";
import {
  ENTITLEMENT_PRODUCT_CODE,
  NO_CHECKOUT_CAPABILITY,
  PRODUCT_CURRENCY,
  PRODUCT_PRICE_DISPLAY,
  PRODUCT_PRICE_MINOR_UNITS,
  REPORT_FREE_PREVIEW_DAYS,
  managedScanJobSchema,
  projectReportPreview,
} from "@site-compliance/shared";
import {
  SCAN_API_VERSION,
  scanResourceV1Schema,
  scanStatusV1Schema,
} from "@site-compliance/shared/scan-api-v1";
import type { ScanResourceV1, ScanStatusV1 } from "@site-compliance/shared/scan-api-v1";
import { ScanPageClient } from "./scan-page-client";
import { PreCheckout } from "./pre-checkout";
import { buildPreviewResource } from "./preview-fixture";
import { FUNNEL_NOTICES } from "./funnel";
import { UNLOCK_CTA_LABEL, UNLOCK_CTA_SUPPORT } from "./unlock-panel";

/**
 * The whole unlock funnel, driven through the page a visitor actually gets.
 *
 * Every test below mounts the real page with a stubbed `fetch` and nothing else: no endpoint was
 * added for testing, no runtime bypass exists, and the routes are the documented ones. What is
 * asserted is what the browser can see — the DOM — so the two rules that matter here are checked
 * where they hold: the complete report is never in the document of a caller who does not own it,
 * and no address, code or token is ever written to storage.
 *
 * The one thing a test cannot show is what the server did not send; the route mocks therefore also
 * assert on the requests themselves — which calls happen, in what order, and with what body — so
 * "never fetched" is verified rather than assumed.
 */

const { push, missing } = vi.hoisted(() => ({ push: vi.fn(), missing: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), notFound: missing }));

/* ------------------------------------------------------------------- Fixture */

const fixture = buildPreviewResource();
if (fixture.status !== "partial" && fixture.status !== "completed") throw new Error("fixture");
const terminal: Extract<ScanResourceV1, { status: "completed" | "partial" }> = fixture;
const report = terminal.report;
if (report === undefined) throw new Error("fixture");

type TerminalStatus = Extract<ScanStatusV1, { status: "completed" | "partial" }>;

/** The terminal payload of `GET /api/v1/scans/{id}`, built by the same shared projector. */
function terminalStatus(commercial: "locked" | "unlocked"): TerminalStatus {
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
 * Every string that exists only inside the stored report: the identifiers of the controls and the
 * reasoning behind each one. None of them may appear in a document that has not unlocked the
 * report, and that is asserted against the serialized DOM rather than against a rendered node.
 */
const REPORT_ONLY = [
  ...report.evaluations.map((entry) => entry.ruleId),
  ...report.evaluations.map((entry) => entry.rationale),
];

const scanHref = `/api/v1/scans/${terminal.id}`;
const reportHref = `${scanHref}/report`;
const claimHref = `${scanHref}/claim`;

/* ------------------------------------------------------------------ The stub */

/** The answers this fake server knows, by exact path. Anything else throws: no hidden call. */
type Answer = (init: RequestInit | undefined) => Response | Promise<Response>;

/**
 * A canned response is read once, here, and re-created for every call that serves it. Handing the
 * same `Response` out twice — even by cloning it — leaves the second reader with a body it cannot
 * parse, and a page that is reloaded, or a route that answers three attempts in a row, reads the
 * same route more than once.
 */
const TEMPLATES = new WeakMap<Response, Promise<ResponseInit & { body: string }>>();
function templateOf(response: Response) {
  let template = TEMPLATES.get(response);
  if (template === undefined) {
    template = response
      .text()
      .then((body) => ({ status: response.status, headers: response.headers, body }));
    TEMPLATES.set(response, template);
  }
  return template;
}

function server(routes: Record<string, Answer | Response>) {
  const calls: { readonly href: string; readonly init: RequestInit | undefined }[] = [];
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = String(input);
    calls.push({ href, init });
    const answer = routes[href];
    if (answer === undefined) throw new TypeError(`unexpected request: ${href}`);
    if (typeof answer === "function") return await answer(init);
    const template = await templateOf(answer);
    return new Response(template.body, template);
  });
  vi.stubGlobal("fetch", fetchFn);
  return {
    calls,
    count: (href: string) => calls.filter((call) => call.href === href).length,
    method: (href: string) => calls.find((call) => call.href === href)?.init?.method ?? "GET",
    body: (href: string) =>
      JSON.parse(String(calls.find((call) => call.href === href)?.init?.body)),
    posts: () => calls.filter((call) => call.init?.method === "POST").map((call) => call.href),
  };
}

const session = (status: "authenticated" | "anonymous") =>
  Response.json({ apiVersion: AUTH_API_VERSION, status });

/** The published 402 body: it carries the product and the price, and no reason whatsoever. */
const lockedReport = () =>
  Response.json(
    {
      apiVersion: SCAN_API_VERSION,
      code: "report_locked",
      status: 402,
      productCode: ENTITLEMENT_PRODUCT_CODE,
      price: {
        currency: PRODUCT_CURRENCY,
        minorUnits: PRODUCT_PRICE_MINOR_UNITS,
        display: PRODUCT_PRICE_DISPLAY,
      },
    },
    { status: 402 },
  );

/** An RFC 7807 refusal in the shape the shared contract accepts, so nothing here is invented. */
const problem = (code: AuthProblemCodeV1, headers: Record<string, string> = {}) => {
  const definition = authProblemDefinitionsV1[code];
  return Response.json(
    {
      apiVersion: AUTH_API_VERSION,
      type: "about:blank",
      code,
      title: definition.title,
      status: definition.status,
      detail: definition.detail,
    },
    { status: definition.status, headers },
  );
};

/* ----------------------------------------------------------------- Presentation */

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

async function mount(element: React.ReactNode) {
  await act(async () => {
    root.render(element);
  });
}

/** Waits for a rendered condition, flushing React between attempts. */
async function until(predicate: () => boolean, label = "condition") {
  for (let round = 0; round < 60; round += 1) {
    if (predicate()) return;
    await act(async () => {});
  }
  throw new Error(`never became true: ${label} — saw "${text().slice(-220)}"`);
}

const text = () => container.textContent ?? "";
const html = () => container.innerHTML;

function button(label: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find(
    (node) => node.textContent === label,
  );
  if (!found) throw new Error(`Button missing: ${label}`);
  return found;
}

async function click(node: Element) {
  await act(async () => {
    (node as HTMLElement).click();
  });
}

async function submit(form: HTMLFormElement) {
  await act(async () => {
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

async function type(selector: string, value: string) {
  await act(async () => {
    container.querySelector<HTMLInputElement>(selector)!.value = value;
  });
}

const cta = () => button(`${UNLOCK_CTA_LABEL}`);

/** Opens the dialog and asks for a code for this address, the way a visitor does. */
async function requestCodeFor(address: string) {
  await click(cta());
  await type("#nb-auth-email", address);
  await submit(container.querySelector("form")!);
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

/* ------------------------------------------------------------------ The tests */

describe("the free projection of an anonymous visitor", () => {
  it("renders the free answer and never the report the caller does not own", async () => {
    const status = terminalStatus("locked");
    const api = server({
      [scanHref]: Response.json(status),
      "/api/v1/auth/session": session("anonymous"),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");

    // The free answer is complete in itself: the summary, the risk, the human review, the
    // exclusive counts and the limitations all come from the projection alone.
    expect(text()).toContain(status.preview.message);
    expect(text()).toContain("Rischio tecnico massimo osservato");
    expect(text()).toContain("Verifica umana");
    expect(text()).toContain("Controlli per categoria");
    expect(text()).toContain(String(status.preview.totalChecks));
    expect(text()).toContain("Limiti di questa proiezione");
    for (const limitation of status.preview.limitations) expect(text()).toContain(limitation);

    // The complete report is a different route, and this caller never reaches it.
    expect(api.count(reportHref)).toBe(0);
    expect(container.querySelector(".nb-report")).toBeNull();
    for (const secret of REPORT_ONLY) expect(html()).not.toContain(secret);
    expect(html()).not.toContain("INIZIO_DATI_REPORT_JSON");
    expect(api.posts()).toEqual([]);
  });

  it("composes the locked area out of generic sections and empty decorative bars", async () => {
    const status = terminalStatus("locked");
    server({ [scanHref]: Response.json(status), "/api/v1/auth/session": session("anonymous") });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");

    const locked = container.querySelector(".nb-locked")!;
    expect(
      [...locked.querySelectorAll(".nb-locked-item h3")].map((node) => node.textContent),
    ).toEqual([
      "Controlli che richiedono attenzione",
      "Aspetti tecnici positivi",
      "Suggerimenti prioritari",
      "Fonti",
      "Limitazioni",
      "Dettagli tecnici",
      "Report in PDF",
      "Dati JSON",
      "Prompt correttivo",
    ]);

    // Four sections carry a decorative bar, and every bar is empty: no text to hide, because
    // there is no text. The whole locked area is a picture of content, not content.
    const rows = [...locked.querySelectorAll(".nb-locked-rows")];
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.getAttribute("aria-hidden") === "true")).toBe(true);
    expect(
      [...locked.querySelectorAll(".nb-skeleton")].every((bar) => bar.textContent === ""),
    ).toBe(true);
    for (const secret of REPORT_ONLY) expect(locked.textContent).not.toContain(secret);

    // A screen reader is told what is blocked instead of being left with nine silent boxes.
    const explanation = locked.querySelector(".sr-only")!.textContent!;
    expect(explanation).toContain("non sono stati inviati a questo browser");
    expect(explanation).toContain("non testo nascosto");
  });

  it("states the price, what one payment includes and how long the projection lasts", async () => {
    const status = terminalStatus("locked");
    server({ [scanHref]: Response.json(status), "/api/v1/auth/session": session("anonymous") });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");

    // Verbatim, and equal to the shared commercial contract: the sentence on screen and the
    // record a future webhook would write cannot disagree.
    expect(cta().textContent).toBe("Sblocca il report completo — €8,90");
    expect(cta().textContent).toBe(UNLOCK_CTA_LABEL);
    expect(text()).toContain(UNLOCK_CTA_SUPPORT);
    expect(text()).toContain("Pagamento una tantum.");
    expect(text()).toContain("365 giorni");

    expect(text()).toContain(
      `La proiezione gratuita di questa scansione resta consultabile per ${REPORT_FREE_PREVIEW_DAYS} giorni dalla conclusione. Il report completo non è compreso in questo periodo.`,
    );

    // The invitation sells one report. It never promises a conformity, a certification, a legal
    // outcome or an automatic correction.
    const selling = container.querySelector(".nb-cta")!.textContent!;
    expect(selling).not.toMatch(/garant|certific|conform|a norma di legge|correzione automatica/i);

    // The retention note is the last thing on the page, after the locked area and the invitation.
    const shell = [...container.querySelectorAll(".nb-wrap > *")].map((node) => node.className);
    expect(shell.at(-1)).toBe("nb-fine nb-preview-retention");
  });

  it("explains a deployment where authentication is switched off instead of offering it", async () => {
    const status = terminalStatus("locked");
    server({
      [scanHref]: Response.json(status),
      "/api/v1/auth/session": new Response(null, { status: 404 }),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");
    await until(() => text().includes(FUNNEL_NOTICES.auth_unavailable), "notice");

    expect(cta().disabled).toBe(true);
    await click(cta());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("offers a retry when the session could not be read, and never a sign-in form", async () => {
    const status = terminalStatus("locked");
    server({
      [scanHref]: Response.json(status),
      "/api/v1/auth/session": () => Promise.reject(new TypeError("network")),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes(FUNNEL_NOTICES.auth_unavailable), "notice");
    await click(cta());
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe("the sign-in dialog", () => {
  function lockedServer(extra: Record<string, Answer | Response> = {}) {
    const status = terminalStatus("locked");
    return server({
      [scanHref]: Response.json(status),
      "/api/v1/auth/session": session("anonymous"),
      ...extra,
    });
  }

  it("opens inside the page and hands over from the address to the code", async () => {
    const api = lockedServer({
      "/api/v1/auth/code": Response.json(
        { apiVersion: AUTH_API_VERSION, disposition: "accepted" },
        { status: 202, headers: { "Retry-After": "2" } },
      ),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");

    await click(cta());
    const dialog = container.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("nb-auth-title");
    // A dialog on this page, not a detour: the preview is still behind it and no navigation ran.
    expect(text()).toContain("PROIEZIONE GRATUITA DEL REPORT");
    expect(push).not.toHaveBeenCalled();

    const email = container.querySelector<HTMLInputElement>("#nb-auth-email")!;
    expect(email.getAttribute("autocomplete")).toBe("email");
    expect(email.type).toBe("email");
    expect(container.querySelector('label[for="nb-auth-email"]')!.textContent).toBe(
      "Indirizzo email",
    );
    expect(text()).toContain("Non serve una password");
    expect(text()).toContain("Usiamo l'indirizzo solo per inviarti il codice di accesso");

    await type("#nb-auth-email", "person@example.com");
    await submit(container.querySelector("form")!);
    await until(() => text().includes("Inserisci il codice"), "code step");

    expect(api.method("/api/v1/auth/code")).toBe("POST");
    expect(api.body("/api/v1/auth/code")).toEqual({ email: "person@example.com" });

    const code = container.querySelector<HTMLInputElement>("#nb-auth-code")!;
    expect(code.getAttribute("inputmode")).toBe("numeric");
    expect(code.getAttribute("autocomplete")).toBe("one-time-code");
    expect(code.getAttribute("pattern")).toBe("[0-9]{6}");
    expect(code.maxLength).toBe(6);
    // The field of the second step starts empty: the address belongs to the sentence above it, not
    // to the control that is submitted as a code.
    expect(code.value).toBe("");
    expect(container.querySelector<HTMLInputElement>("#nb-auth-email")).toBeNull();
    expect(text()).toContain("person@example.com");
  });

  it("gives the same answer for an address that exists and one that does not", async () => {
    const accepted = Response.json(
      { apiVersion: AUTH_API_VERSION, disposition: "accepted" },
      { status: 202 },
    );
    const seen: string[] = [];
    for (const address of ["nuovo@example.com", "esistente@example.com"]) {
      const api = lockedServer({ "/api/v1/auth/code": accepted });
      await mount(
        <ScanPageClient key={address} scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />,
      );
      await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");
      await requestCodeFor(address);
      await until(() => text().includes("Inserisci il codice"), "code step");
      expect(api.body("/api/v1/auth/code")).toEqual({ email: address });
      // The address itself is the only difference: the copy is otherwise identical, and says
      // nothing about whether an account exists.
      seen.push(container.querySelector('[role="dialog"]')!.textContent!.split(address).join("·"));
      await act(async () => {
        root.unmount();
      });
      root = createRoot(container);
    }
    expect(seen[0]).toBe(seen[1]);
    expect(seen[0]).not.toMatch(/non esiste|sconosciut|già registrat|account nuovo/i);
  });

  it("holds the resend control for exactly the cooldown the server stated", async () => {
    vi.useFakeTimers();
    const api = lockedServer({
      "/api/v1/auth/code": Response.json(
        { apiVersion: AUTH_API_VERSION, disposition: "accepted" },
        { status: 202, headers: { "Retry-After": "2" } },
      ),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");
    await requestCodeFor("person@example.com");
    await until(() => text().includes("Inserisci il codice"), "code step");

    const held = button("Nuovo codice fra 2s");
    expect(held.disabled).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(button("Nuovo codice fra 1s").disabled).toBe(true);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    const released = button("Invia un nuovo codice");
    expect(released.disabled).toBe(false);

    await click(released);
    await until(() => api.count("/api/v1/auth/code") === 2, "second send");
    expect(api.body("/api/v1/auth/code")).toEqual({ email: "person@example.com" });
    // A fresh cooldown, again from the server's own header, and the code step stays where it is.
    await until(() => text().includes("Nuovo codice fra 2s"), "cooldown restarted");
    expect(text()).toContain("Inserisci il codice");
  });

  it("answers one sentence for a wrong, an expired and an already used code", async () => {
    const api = server({
      [scanHref]: Response.json(terminalStatus("locked")),
      "/api/v1/auth/session": (init) =>
        init?.method === "POST" ? problem("invalid_code") : session("anonymous"),
      "/api/v1/auth/code": Response.json(
        { apiVersion: AUTH_API_VERSION, disposition: "accepted" },
        { status: 202 },
      ),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");
    await requestCodeFor("person@example.com");
    await until(() => text().includes("Inserisci il codice"), "code step");

    for (const code of ["000000", "123456", "999999"]) {
      await type("#nb-auth-code", code);
      await submit(container.querySelector("form")!);
      await until(() => text().includes(FUNNEL_NOTICES.invalid_code), "refusal");
      // The three refusals are one sentence, because they are one answer on the wire.
      expect(container.querySelector('[role="dialog"]')!.textContent).toContain(
        "Il codice non è valido o è scaduto.",
      );
      expect(html()).not.toContain(code);
      expect(text()).toContain("Inserisci il codice");
    }
    expect(api.posts()).toEqual([
      "/api/v1/auth/code",
      "/api/v1/auth/session",
      "/api/v1/auth/session",
      "/api/v1/auth/session",
    ]);
  });

  it("closes on Escape, returns the focus to the call to action and reopens", async () => {
    lockedServer();
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");

    await click(cta());
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();
    expect(document.activeElement).toBe(container.querySelector("#nb-auth-email"));

    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(cta());
    // Closing is not losing: the preview is still there, and the invitation reopens.
    expect(text()).toContain("PROIEZIONE GRATUITA DEL REPORT");
    await click(cta());
    expect(container.querySelector('[role="dialog"]')).not.toBeNull();

    await click(button("✕"));
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(cta());
  });

  it("keeps the keyboard inside the panel", async () => {
    lockedServer();
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");
    await click(cta());

    const panel = container.querySelector('[role="dialog"]')!;
    const focusable = [...panel.querySelectorAll<HTMLElement>("button:not([disabled]), input")];
    const first = focusable[0]!;
    const last = focusable.at(-1)!;

    last.focus();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    });
    expect(document.activeElement).toBe(first);

    first.focus();
    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }),
      );
    });
    expect(document.activeElement).toBe(last);
  });
});

describe("the claim", () => {
  it("claims automatically for a signed-in visitor, without ever showing the address form", async () => {
    const api = server({
      [scanHref]: Response.json(terminalStatus("locked")),
      "/api/v1/auth/session": session("authenticated"),
      [claimHref]: Response.json({ status: "claimed" }),
      [reportHref]: lockedReport(),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("Manca solo lo sblocco"), "pre-checkout");

    // One read of the session, one claim, and no form in between: a visitor who is already
    // signed in is never asked for an address again.
    expect(api.count("/api/v1/auth/session")).toBe(1);
    expect(container.querySelector("#nb-auth-email")).toBeNull();
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(api.body(claimHref)).toEqual({});
    expect(JSON.stringify(api.body(claimHref))).not.toMatch(/account|email|token|scope/i);
  });

  it("claims once per visit, however often the page re-renders", async () => {
    let claims = 0;
    const api = server({
      [scanHref]: Response.json(terminalStatus("locked")),
      "/api/v1/auth/session": session("authenticated"),
      [claimHref]: () => {
        claims += 1;
        return Response.json({ status: "claimed" });
      },
      [reportHref]: lockedReport(),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("Manca solo lo sblocco"), "pre-checkout");
    // Re-rendering — a poll arriving late, a resize, another pass — cannot start a second claim:
    // the step is the machine's, and it has already moved on.
    await until(() => api.count(claimHref) === 1, "single claim");
    for (let pass = 0; pass < 3; pass += 1)
      await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await act(async () => {});
    expect(api.count(claimHref)).toBe(1);
    expect(claims).toBe(1);
    // The session read is a read: the only write the whole flow makes is the claim itself.
    expect(api.method("/api/v1/auth/session")).toBe("GET");
    expect(api.posts()).toEqual([claimHref]);
  });

  it("reports another account's scan as one sentence, and never as a report", async () => {
    const api = server({
      [scanHref]: Response.json(terminalStatus("locked")),
      "/api/v1/auth/session": session("authenticated"),
      [claimHref]: new Response(null, { status: 404 }),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes(FUNNEL_NOTICES.scan_not_found), "notice");

    expect(api.count(reportHref)).toBe(0);
    expect(container.querySelector(".nb-report")).toBeNull();
    expect(container.querySelector(".nb-locked")).not.toBeNull();
    // The sentence is the same for a scan that does not exist and for one that belongs to
    // someone else, because the route answers the same way for both.
    expect(text()).not.toMatch(/altro account|non autorizzato|permesso|proprietario/i);
  });

  it("throws away a session that expired before the claim and keeps the scan", async () => {
    const api = server({
      [scanHref]: Response.json(terminalStatus("locked")),
      "/api/v1/auth/session": (init) =>
        init?.method === "POST" ? session("authenticated") : session("anonymous"),
      "/api/v1/auth/code": Response.json(
        { apiVersion: AUTH_API_VERSION, disposition: "accepted" },
        { status: 202 },
      ),
      [claimHref]: new Response(null, { status: 401 }),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");
    await requestCodeFor("person@example.com");
    await until(() => text().includes("Inserisci il codice"), "code step");
    await type("#nb-auth-code", "123456");
    await submit(container.querySelector("form")!);
    await until(() => text().includes(FUNNEL_NOTICES.session_expired), "expired");

    // Back to the address step, with the scan untouched: no new scan was ever created, and the
    // preview is still the same one.
    expect(container.querySelector("#nb-auth-email")).not.toBeNull();
    expect(text()).toContain("PROIEZIONE GRATUITA DEL REPORT");
    expect(api.calls.every((call) => call.href !== "/api/v1/scans")).toBe(true);
    expect(api.count(scanHref)).toBe(1);
  });

  it("refreshes the projection after the claim and lands on the pre-checkout", async () => {
    let claimed = false;
    const api = server({
      [scanHref]: () => Response.json(terminalStatus("locked")),
      "/api/v1/auth/session": session("authenticated"),
      [claimHref]: () => {
        claimed = true;
        return Response.json({ status: "claimed" });
      },
      [reportHref]: () => lockedReport(),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("Manca solo lo sblocco"), "pre-checkout");
    expect(claimed).toBe(true);
    // The projection is read again after the claim, so a reload shows the same screen, and the
    // complete report is read exactly once — the refusal decides the screen, not the flag.
    expect(api.count(scanHref)).toBe(2);
    expect(api.count(reportHref)).toBe(1);
    expect(api.count(claimHref)).toBe(1);
    expect(container.querySelector(".nb-locked")).toBeNull();
    expect(container.querySelector(".nb-report")).toBeNull();
  });

  it("answers a report that cannot be read with one sentence and no infrastructure detail", async () => {
    const api = server({
      [scanHref]: Response.json(terminalStatus("locked")),
      "/api/v1/auth/session": session("authenticated"),
      [claimHref]: Response.json({ status: "claimed" }),
      [reportHref]: new Response(null, { status: 500 }),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes(FUNNEL_NOTICES.temporary_error), "notice");
    expect(api.count(claimHref)).toBe(1);
    expect(text()).not.toMatch(/stack|500|localhost|http:\/\/|postgres|paddle/i);
  });
});

describe("the pre-checkout screen", () => {
  const reach = () =>
    server({
      [scanHref]: Response.json(terminalStatus("locked")),
      "/api/v1/auth/session": session("authenticated"),
      [claimHref]: Response.json({ status: "claimed" }),
      [reportHref]: lockedReport(),
    });

  it("states the amount, the one-time nature, the single report and the availability window", async () => {
    reach();
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("Manca solo lo sblocco"), "pre-checkout");

    const checkout = container.querySelector(".nb-checkout")!;
    const copy = checkout.textContent!;
    expect(copy).toContain("Report completo");
    expect(copy).toContain("€8,90");
    expect(copy).toContain("Una tantum");
    expect(copy).toContain("365 giorni");
    expect(copy).toContain("IVA inclusa dove applicabile");
    expect(copy).toContain("nessun abbonamento, nessun rinnovo automatico");
    expect(copy).toContain("Report in PDF e dati in JSON");
    expect(copy).toContain("Prompt correttivo deterministico");
    // The delivered account is never told why it has no access: absent, expired and revoked are
    // one state here, exactly as the 402 body is one body.
    expect(copy).not.toMatch(/non attivo|scadut|revocat|assente/i);
    expect(container.querySelector("#checkout-title")!.textContent).toBe("Report completo");
  });

  it("offers no payment while no provider exists, and cannot fake one", async () => {
    const api = reach();
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("Pagamento non ancora disponibile"), "disabled control");

    const control = button("Pagamento non ancora disponibile");
    expect(control.disabled).toBe(true);
    expect(control.getAttribute("aria-describedby")).toBe("checkout-unavailable");
    expect(text()).toContain("Non è stato addebitato nulla");
    // Nothing announces a success, and nothing was created: the only write in the whole flow is
    // the claim, and the page never claims the report was unlocked.
    expect(text()).not.toMatch(
      /pagamento completato|pagamento riuscito|grazie|successo|hai sbloccato/i,
    );
    expect(api.posts()).toEqual([claimHref]);
    expect(text()).not.toMatch(/paddle|stripe|paypal|provider|non configurato/i);

    // Pressing it anyway changes nothing at all.
    await click(control);
    expect(api.posts()).toEqual([claimHref]);
    expect(container.querySelector(".nb-report")).toBeNull();
  });

  it("takes its copy from the capability and from a destination, never from the environment", async () => {
    // The page passes no destination — there is nothing to continue to — so the control stays
    // unavailable even if a capability said otherwise. The seam exists; nothing crosses it.
    await mount(<PreCheckout enabled />);
    expect(button("Pagamento non ancora disponibile").disabled).toBe(true);
    expect(text()).toContain("Il pagamento non è ancora attivabile da questa pagina.");

    await mount(<PreCheckout enabled onContinue={vi.fn()} />);
    expect(button("Continua al pagamento").disabled).toBe(false);
  });
});

describe("a caller who already holds the report", () => {
  it("shows the complete report with its exports, and nothing about a payment", async () => {
    const api = server({
      [scanHref]: Response.json(terminalStatus("unlocked")),
      [reportHref]: Response.json(terminal),
      "/api/v1/auth/session": session("authenticated"),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => container.querySelector(".nb-report") !== null, "report");

    expect(api.count(reportHref)).toBe(1);
    expect(button("Scarica report (PDF)")).toBeDefined();
    expect(button("Scarica dati (JSON)")).toBeDefined();
    expect(button("Mostra prompt")).toBeDefined();
    // An entitled caller is never shown a paywall, a price or an invitation.
    expect(container.querySelector(".nb-locked")).toBeNull();
    expect(text()).not.toContain("Sblocca il report completo");
    expect(text()).not.toContain("Pagamento non ancora disponibile");
    expect(api.posts()).toEqual([]);
  });

  it("keeps the correction prompt out of the document until it is asked for", async () => {
    server({
      [scanHref]: Response.json(terminalStatus("unlocked")),
      [reportHref]: Response.json(terminal),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => container.querySelector(".nb-report") !== null, "report");

    expect(container.querySelector("#correction-prompt")).toBeNull();
    expect(html()).not.toContain("INIZIO_DATI_REPORT_JSON");
    await click(button("Mostra prompt"));
    expect(container.querySelector("#correction-prompt")!.textContent).toContain(
      "INIZIO_DATI_REPORT_JSON",
    );
  });
});

describe("what the browser keeps", () => {
  it("writes no address, no code and no session to browser storage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    server({
      [scanHref]: Response.json(terminalStatus("locked")),
      "/api/v1/auth/session": (init) =>
        init?.method === "POST" ? session("authenticated") : session("anonymous"),
      "/api/v1/auth/code": Response.json(
        { apiVersion: AUTH_API_VERSION, disposition: "accepted" },
        { status: 202 },
      ),
      [claimHref]: Response.json({ status: "claimed" }),
      [reportHref]: lockedReport(),
    });
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview");
    await requestCodeFor("person@example.com");
    await until(() => text().includes("Inserisci il codice"), "code step");
    await type("#nb-auth-code", "123456");
    await submit(container.querySelector("form")!);
    await until(() => text().includes("Manca solo lo sblocco"), "pre-checkout");

    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(html()).not.toContain("person@example.com");
    expect(html()).not.toContain("123456");
    for (const secret of REPORT_ONLY) expect(html()).not.toContain(secret);
    setItem.mockRestore();
  });

  it("returns to the same screen after a reload at every phase", async () => {
    vi.useFakeTimers();
    let terminalNow: ScanStatusV1 | null = null;
    const api = server({
      [scanHref]: () => Response.json(terminalNow ?? running),
      "/api/v1/auth/session": () => session("anonymous"),
    });

    // 1. Mid-scan: a reload reads the same job and never creates a second one.
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("Passaggio corrente"), "running");
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => api.count(scanHref) >= 2, "second read");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800);
    });
    expect(text()).toContain("Passaggio corrente");

    // 2. Terminal and locked: a reload shows the projection again, and asks nothing else.
    terminalNow = terminalStatus("locked");
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview again");
    expect(cta().disabled).toBe(false);

    // 3. A reload with the dialog open simply loses the dialog: the preview is still readable and
    //    the invitation is still there.
    await click(cta());
    await act(async () => {
      root.unmount();
    });
    root = createRoot(container);
    await mount(<ScanPageClient scanId={terminal.id} checkout={NO_CHECKOUT_CAPABILITY} />);
    await until(() => text().includes("PROIEZIONE GRATUITA DEL REPORT"), "preview after reload");
    expect(container.querySelector('[role="dialog"]')).toBeNull();
    expect(api.calls.every((call) => call.href !== "/api/v1/scans")).toBe(true);
    expect(api.posts()).toEqual([]);
  });
});
