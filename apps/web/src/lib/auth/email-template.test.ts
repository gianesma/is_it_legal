import { describe, expect, it } from "vitest";
import { AUTH_EMAIL_SUBJECT, isDeliverableCode, renderAuthenticationEmail } from "./email-template";

const APP_NAME = "site-compliance-scanner";
const CODE = "123456";
const IGNORE_SENTENCE = "Se non hai richiesto questo codice, ignora questa email.";

function content(overrides: Partial<Parameters<typeof renderAuthenticationEmail>[0]> = {}) {
  return renderAuthenticationEmail({
    appName: APP_NAME,
    code: CODE,
    expiresInMinutes: 10,
    ...overrides,
  });
}

describe("the authentication code message", () => {
  it("is deterministic: the same issuance always renders the same bytes", () => {
    expect(content()).toEqual(content());
  });

  it("names the service, shows the code, the expiry in minutes, and how to ignore it", () => {
    const { subject, text, html } = content();
    expect(subject).toBe("Il tuo codice di accesso");
    expect(AUTH_EMAIL_SUBJECT).toBe("Il tuo codice di accesso");
    // Every part of the meaning is in both bodies, so neither one is a lesser version.
    const visible = html.replace(/<[^>]+>/g, " ");
    for (const part of [
      APP_NAME,
      CODE,
      "Il codice scade fra 10 minuti e può essere usato una sola volta.",
      IGNORE_SENTENCE,
    ]) {
      expect(text).toContain(part);
      expect(visible).toContain(part);
    }
  });

  it("carries no link, no image, no script and no remote resource of any kind", () => {
    const { text, html } = content();
    for (const forbidden of [
      "http://",
      "https://",
      "<img",
      "<script",
      "<link",
      "<iframe",
      "url(",
      "src=",
      "href=",
      "background-image",
    ]) {
      expect(html).not.toContain(forbidden);
      expect(text).not.toContain(forbidden);
    }
  });

  it("promises nothing commercial and mentions no scan", () => {
    const { text, html } = content();
    for (const forbidden of ["gratis", "sconto", "offerta", "abbonamento", "scansione", "report"]) {
      expect(`${text} ${html}`.toLowerCase()).not.toContain(forbidden);
    }
  });

  it("names no recipient: the address is the provider's business, not the message's", () => {
    const { text, html } = content();
    expect(`${text} ${html}`).not.toContain("@");
  });

  it("escapes every interpolated value, so nothing can inject markup", () => {
    const { html } = content({ appName: '<script>alert("x")</script>' });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("refuses a code it cannot render, a lifetime that is not minutes, and an empty name", () => {
    for (const code of ["12345", "1234567", "abcdef", "", "12 345", "12345\r\n"]) {
      expect(() => content({ code })).toThrow(/six digits/);
      expect(isDeliverableCode(code)).toBe(false);
    }
    expect(isDeliverableCode(CODE)).toBe(true);
    for (const expiresInMinutes of [0, -1, 1.5, Number.NaN]) {
      expect(() => content({ expiresInMinutes })).toThrow(/whole number of minutes/);
    }
    expect(() => content({ appName: "" })).toThrow(/Service name/);
  });

  it("accepts a one-minute lifetime, the shortest the configuration allows", () => {
    const { text } = content({ expiresInMinutes: 1 });
    expect(text).toContain("Il codice scade fra 1 minuto e può essere usato una sola volta.");
  });
});
