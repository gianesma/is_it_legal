import { describe, expect, it } from "vitest";
import {
  CONSENT_COLLECTION_LIMITS as consentLimits,
  consentEvidenceSchema,
  HTML_COLLECTION_LIMITS as limits,
  htmlEvidenceSchema,
  observedEvidenceSchema,
} from "@site-compliance/shared";
import type { ConsentEvidenceData, HtmlEvidenceData } from "@site-compliance/shared";
import { SecureHttpUrl } from "../transport/contracts.js";
import type { SecureHttpDocument } from "../transport/contracts.js";
import { parseHtmlDocument } from "./parser.js";
import { candidateFor, redactHtmlUrl, redactText, resolveHtmlUrl, sha256 } from "./policy.js";

const context = {
  scanJobId: "scan",
  pageId: "page",
  transportEvidenceId: "transport",
  requestedUrl: "https://example.com/",
  observedAt: "2026-09-18T09:00:00Z",
  scanOrigin: "https://example.com",
};
function parse(body: string, overrides: Partial<SecureHttpDocument> = {}) {
  const bytes = Buffer.from(body);
  return parseHtmlDocument(
    {
      finalUrl: SecureHttpUrl.parse(context.requestedUrl),
      statusCode: 200,
      contentType: "text/html",
      charset: "utf-8",
      bytesRead: bytes.length,
      bodySha256: sha256(bytes),
      body: bytes,
      ...overrides,
    },
    context,
  );
}
const html = (body: string, head = "") =>
  `<!doctype html><html lang="it"><head><title>Audit &amp; contatti</title>${head}</head><body>${body}</body></html>`;
function records<T extends HtmlEvidenceData["recordType"]>(
  result: ReturnType<typeof parse>,
  kind: T,
) {
  return result.evidence
    .map((item) => item.data)
    .filter(
      (item): item is Extract<HtmlEvidenceData, { recordType: T }> => item.recordType === kind,
    );
}
/** The additive stream is projected separately: no locked record type can reach it. */
function consentRecords<T extends ConsentEvidenceData["recordType"]>(
  result: ReturnType<typeof parse>,
  kind: T,
) {
  return result.consent
    .map((item) => item.data)
    .filter(
      (item): item is Extract<ConsentEvidenceData, { recordType: T }> => item.recordType === kind,
    );
}

describe("bounded pure HTML parsing", () => {
  it("produces valid existing evidence plus versioned HTML payloads", () => {
    const result = parse(html('<a href="/privacy">Informativa privacy</a>'));
    expect(records(result, "page")[0]).toMatchObject({
      analysisStatus: "complete",
      title: "Audit & contatti",
      language: "it",
      transportEvidenceId: "transport",
      bodySha256: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    for (const item of result.evidence) {
      expect(htmlEvidenceSchema.safeParse(item).success).toBe(true);
      expect(observedEvidenceSchema.safeParse(item).success).toBe(true);
    }
    // The additive stream is valid ObservedEvidence that the locked schema rejects by collector id.
    for (const item of result.consent) {
      expect(consentEvidenceSchema.safeParse(item).success).toBe(true);
      expect(observedEvidenceSchema.safeParse(item).success).toBe(true);
      expect(htmlEvidenceSchema.safeParse(item).success).toBe(false);
    }
    expect(result.page.id).toBe(result.evidence[0]?.id);
    expect(parse(html('<a href="/privacy">Informativa privacy</a>'))).toEqual(result);
  });
  it("explicitly reports malformed HTML recovery", () => {
    expect(
      records(
        parse('<html><head><title>x</title></head><body><div a="one" a="two"><p>broken'),
        "page",
      )[0],
    ).toMatchObject({ analysisStatus: "partial", reason: "html_recovered" });
  });
  it.each(["application/json", "application/xhtml+xml", "text/plain", null])(
    "does not parse non-supported MIME %s",
    (contentType) => {
      const result = parse(html('<a href="/privacy">privacy</a>'), { contentType });
      expect(records(result, "page")[0]?.reason).toBe("unsupported_content_type");
      expect(result.discovered).toEqual([]);
    },
  );
  it.each(["utf-8", "us-ascii"])("supports charset %s", (charset) =>
    expect(records(parse(html("text"), { charset }), "page")[0]?.analysisStatus).toBe("complete"),
  );
  it("rejects unsupported header/meta encodings and invalid bytes", () => {
    expect(records(parse(html("text"), { charset: "unsupported" }), "page")[0]?.reason).toBe(
      "unsupported_charset",
    );
    expect(
      records(parse(html("text", '<meta charset="iso-8859-1">'), { charset: null }), "page")[0]
        ?.reason,
    ).toBe("unsupported_charset");
    const body = Uint8Array.from([0xc3, 0x28]);
    expect(
      records(parse("", { body, bytesRead: 2, bodySha256: sha256(body) }), "page")[0]?.reason,
    ).toBe("invalid_charset_bytes");
    expect(records(parse(html("città"), { charset: "us-ascii" }), "page")[0]?.reason).toBe(
      "invalid_charset_bytes",
    );
  });
  it("uses UTF-8 meta/default with header precedence", () => {
    expect(
      records(parse(html("città", '<meta charset="utf-8">'), { charset: null }), "page")[0]
        ?.charset,
    ).toBe("utf-8");
    expect(records(parse(html("città"), { charset: null }), "page")[0]?.charset).toBe("utf-8");
    expect(
      records(parse(html("città", '<meta charset="iso-8859-1">')), "page")[0]?.analysisStatus,
    ).toBe("complete");
  });
  it.each(["", "  \n "])("reports empty documents", (body) =>
    expect(records(parse(body), "page")[0]?.reason).toBe("empty_document"),
  );
  it("does not parse blocks/login responses or incomplete bodies", () => {
    expect(records(parse(html("blocked"), { statusCode: 403 }), "page")[0]?.reason).toBe(
      "http_status_not_analyzed",
    );
    expect(records(parse(html("truncated"), { bytesRead: 100000 }), "page")[0]?.reason).toBe(
      "inconsistent_body",
    );
  });
  it("bounds DOM depth and parser operations", () => {
    expect(records(parse(html("<div>".repeat(limits.parserDepth + 1))), "page")[0]?.reason).toBe(
      "parser_limit",
    );
    expect(records(parse(html("<br>".repeat(limits.parserNodes + 1))), "page")[0]?.reason).toBe(
      "parser_limit",
    );
  });
  it("resolves relative, absolute, protocol-relative URLs and removes fragments", () => {
    const result = parse(
      html(
        '<a href="privacy#one">Privacy</a><a href="https://example.com:443/cookie#two">Cookie</a><a href="//outside.example/legal">Legal notice</a>',
      ),
    );
    expect(records(result, "link").map((item) => item.url)).toEqual([
      "https://example.com/privacy",
      "https://example.com/cookie",
      "https://outside.example/legal",
    ]);
    expect(result.discovered.map((item) => item.url.href)).toEqual([
      "https://example.com/privacy",
      "https://example.com/cookie",
    ]);
  });
  it("honors only the first base href, including external bases without visiting them", () => {
    const result = parse(
      html(
        '<a href="privacy">Privacy</a>',
        '<base href="https://outside.example/"><base href="https://example.com/">',
      ),
    );
    expect(records(result, "link")[0]).toMatchObject({
      url: "https://outside.example/privacy",
      relation: "external",
      eligible: false,
    });
    expect(result.discovered).toEqual([]);
    const blocked = parse(
      html('<a href="/privacy">Privacy</a>', '<base href="http://localhost/">'),
    );
    expect(records(blocked, "page")[0]?.baseIgnored).toBe(true);
    expect(records(blocked, "link")[0]?.url).toBe("https://example.com/privacy");
  });
  it.each([
    "mailto:a@example.com",
    "tel:12345",
    "javascript:alert(1)",
    "data:text/html,a",
    "blob:https://example.com/abc",
    "https://user:pass@example.com/",
    "https://example.com:8443/",
    "http://127.0.0.1/",
    "",
    "https://[bad",
  ])("ignores unsafe or empty href %s", (href) => {
    expect(parse(html(`<a href="${href}">Privacy</a>`)).discovered).toEqual([]);
    expect(resolveHtmlUrl(href, context.requestedUrl)).toBeUndefined();
  });
  it.each([
    "/logout",
    "/auth/login",
    "/cart",
    "/checkout",
    "/search",
    "/delete",
    "/privacy?token=secret",
    "/%256cogout",
    "/guide.pdf",
  ])("never schedules action/query/download %s", (href) =>
    expect(parse(html(`<a href="${href}">Privacy</a>`)).discovered).toEqual([]),
  );
  it.each([
    ["Informativa privacy", "privacy"],
    ["Cookie policy", "cookie"],
    ["Note legali", "legal"],
    ["Legal notice", "legal"],
    ["Impressum", "legal"],
    ["Terms and conditions", "terms"],
    ["Termini", "terms"],
    ["Contatti", "contact"],
    ["Contact", "contact"],
  ])("classifies candidate %s only as %s", (text, category) => {
    const result = candidateFor(text ?? "", "https://example.com/");
    expect(result.candidate).toBe(category);
    expect(result.terms.length).toBeGreaterThan(0);
  });
  it.each(["privacylab", "cookieshop", "contactless", "terminal", "termsheet", "legalize"])(
    "avoids substring false positive %s",
    (text) => expect(candidateFor(text, "https://example.com/").candidate).toBeNull(),
  );
  it("records GET and POST forms, never schedules their actions or collects values", () => {
    const result = parse(
      html(
        `<form id="f" method="post" action="https://outside.example/upload?token=secret"><label for="agree">Privacy a@example.com</label><input id="agree" type="checkbox" name="consent" required value="VALUE_SECRET"><label>Terms<input type="checkbox"></label><input type="password" value="PASSWORD_SECRET"><input type="file"><input type="hidden" name="csrf_secret" value="TOKEN_SECRET"><textarea>TEXTAREA_SECRET</textarea><a href="/privacy">Privacy policy</a></form><form method="get" action="/process"><input name="query_token" value="AUTOFILL_SECRET"></form><a href="/process">Go</a><input form="f" type="email" name="email">`,
      ),
    );
    const forms = records(result, "form");
    expect(forms[0]).toMatchObject({
      method: "post",
      relation: "external",
      hasPassword: true,
      hasFile: true,
      hiddenFields: 1,
      fieldsObserved: 7,
    });
    expect(forms[1]?.method).toBe("get");
    const fields = records(result, "field");
    expect(fields.filter((item) => item.checkbox).map((item) => item.labelAssociation)).toEqual([
      "explicit",
      "wrapping",
    ]);
    expect(fields[0]).toMatchObject({ required: true, name: "consent", label: "Privacy [email]" });
    expect(JSON.stringify(result)).not.toMatch(
      /VALUE_SECRET|PASSWORD_SECRET|TOKEN_SECRET|TEXTAREA_SECRET|AUTOFILL_SECRET|csrf_secret|a@example.com/,
    );
    expect(forms[0]?.nearbyPolicyLinkIds).toContain("page:link:");
    expect(result.discovered).toEqual([]);
  });
  it("does not invent associations for duplicate IDs or multiple labels", () => {
    const result = parse(
      html(
        '<form><label for="x">A</label><input id="x" type="checkbox"><input id="x" type="checkbox"></form>',
      ),
    );
    expect(
      records(result, "field").every(
        (field) => field.labelAssociation === "ambiguous" && !field.label,
      ),
    ).toBe(true);
  });
  it("captures short adjacent form notices and their candidate link references", () => {
    const result = parse(
      html(
        '<form><input type="email"></form><p>Read <a href="/privacy">Privacy policy</a>. Contact user@example.com</p>',
      ),
    );
    expect(records(result, "form")[0]).toMatchObject({
      snippet: "Read Privacy policy . Contact [email]",
      nearbyPolicyLinkIds: "page:link:0",
    });
  });
  it("masks company identifiers and retains only logical position and explicit indicators", () => {
    const result = parse(
      html(
        "<footer>Partita IVA 12345678901; VAT ID IT12345678901; REA 87654321; Sede legale Via Persona 19</footer><p>creative area</p>",
      ),
    );
    const recordsFound = records(result, "company_indicator");
    expect(
      recordsFound.some((item) => item.indicator === "partita iva" && item.position === "footer"),
    ).toBe(true);
    expect(recordsFound.every((item) => item.valueMasked === "[not_collected]")).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/12345678901|87654321|Via Persona/);
  });
  it("records script/iframe/resources without evaluating or retaining inline source", () => {
    const source = 'globalThis.UNEXPECTED_EXECUTION = "SECRET_SCRIPT";';
    const result = parse(
      html(
        `<script src="//cdn.example/code.js?token=secret"></script><iframe src="https://frame.example/embed"></iframe><img src="//img.example/a.png"><link rel="preconnect" href="https://cdn.example"><script>${source}</script>`,
      ),
    );
    const resources = records(result, "resource");
    expect(resources).toHaveLength(5);
    expect(resources.find((item) => item.inline)).toMatchObject({
      sha256: sha256(source),
      bytes: Buffer.byteLength(source),
      url: null,
    });
    expect(JSON.stringify(result)).not.toMatch(/SECRET_SCRIPT|UNEXPECTED_EXECUTION|token=secret/);
    expect(result.discovered).toEqual([]);
  });
  it("redacts query values, emails, tokens, unknown path segments and bounded text", () => {
    expect(
      redactHtmlUrl(
        "https://example.com/person@example.com/private?email=a@example.com&token=secret",
      ),
    ).not.toMatch(/person@|email=|token=|secret|private/);
    expect(redactText("Call a@example.com token=abc123 Phone 123456789", 200).text).toBe(
      "Call [email] [secret] Phone [number]",
    );
    const result = parse(
      html(`<a href="/privacy?email=a%40example.com&amp;token=secret">${"x ".repeat(150)}</a>`),
    );
    expect(records(result, "link")[0]).toMatchObject({
      textTruncated: true,
      eligible: false,
      url: "https://example.com/privacy?redacted",
    });
    expect(JSON.stringify(result)).not.toContain("secret");
  });
  it("bounds retained links/forms/fields/resources and records totals/truncation", () => {
    const result = parse(
      html(
        `${Array.from({ length: limits.links + 3 }, (_, i) => `<a href="/item-${i}">Link ${i}</a>`).join("")}${"<form><input><input type=hidden></form>".repeat(limits.forms + 1)}${"<img src=/image.png>".repeat(limits.resources + 1)}`,
      ),
    );
    expect(records(result, "page")[0]).toMatchObject({
      linksObserved: 203,
      linksRetained: 200,
      formsObserved: 21,
      formsRetained: 20,
      resourcesObserved: 101,
      resourcesRetained: 100,
      truncated: true,
      analysisStatus: "partial",
    });
    const fields = parse(html(`<form>${"<input>".repeat(51)}</form>`));
    expect(records(fields, "form")[0]).toMatchObject({
      fieldsObserved: 51,
      fieldsRetained: 50,
      truncated: true,
    });
  });
  it("bounds consent candidates, retained containers and standalone actions", () => {
    const banner = (index: number) =>
      `<div id="cookie-banner-${index}"><button>Accetta</button></div>`;
    const containers = parse(
      html(
        Array.from({ length: consentLimits.containerScan + 5 }, (_, index) => banner(index)).join(
          "",
        ),
      ),
    );
    // The locked page record carries no consent counter; the summary record declares the bound.
    expect(records(containers, "page")[0]).toMatchObject({
      truncated: true,
      analysisStatus: "partial",
    });
    expect(consentRecords(containers, "consent_page")[0]).toMatchObject({
      containersObserved: consentLimits.containerScan + 1,
      containersRetained: consentLimits.containers,
      truncated: true,
    });
    expect(consentRecords(containers, "consent_container")).toHaveLength(consentLimits.containers);
    expect(consentRecords(containers, "consent_action")).toHaveLength(consentLimits.containers);
    // Distinct labels: identical controls are deduplicated to a single observation.
    const standalone = parse(
      html(
        Array.from(
          { length: consentLimits.standaloneActions + 5 },
          (_, index) => `<button>Accetta tutti i cookie ${index}</button>`,
        ).join(""),
      ),
    );
    expect(consentRecords(standalone, "consent_action")).toHaveLength(
      consentLimits.standaloneActions,
    );
    expect(consentRecords(standalone, "consent_page")[0]).toMatchObject({
      containersObserved: 0,
      standaloneObserved: consentLimits.standaloneActions + 5,
      standaloneRetained: consentLimits.standaloneActions,
      truncated: true,
    });
  });
  it("does not retain the full HTML body or hidden text", () => {
    const source = html(
      "<div hidden>HIDDEN_SECRET</div><textarea>USER_SECRET</textarea><p>UNRETAINED_PARAGRAPH</p><a href=/privacy>Privacy</a>",
    );
    const output = JSON.stringify(parse(source));
    expect(output).not.toContain(source);
    expect(output).not.toMatch(/HIDDEN_SECRET|USER_SECRET|UNRETAINED_PARAGRAPH|<!doctype|<html/);
  });
});
