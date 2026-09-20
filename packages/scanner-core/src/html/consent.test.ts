import { describe, expect, it } from "vitest";
import {
  CONSENT_ACTION_VOCABULARY,
  CONSENT_TOKENS,
  consentActionForLabel,
  consentContainerSignals,
  consentTokensIn,
  hasConsentTokenSignal,
  isConsentSettingsControl,
} from "./consent.js";

describe("conservative IT/EN consent vocabulary", () => {
  it("returns only canonical vocabulary tokens", () => {
    expect(consentTokensIn("Questo sito usa i cookie")).toEqual(["cookie"]);
    expect(consentTokensIn("Informativa sul consenso e sul GDPR")).toEqual(["consent", "gdpr"]);
    expect(consentTokensIn("Nessun indicatore qui")).toEqual([]);
    for (const token of consentTokensIn("cookie banner cmp consent gdpr cookiebanner"))
      expect(CONSENT_TOKENS).toContain(token);
  });
  it("accepts only concatenations of vocabulary words", () => {
    expect(consentTokensIn("CookieConsent")).toEqual(["consent", "cookie"]);
    expect(consentTokensIn("cookiebanner")).toEqual(["banner", "cookie"]);
    // "cookieshop" is not a concatenation of vocabulary words, unlike "cookiebanner".
    expect(consentTokensIn("cookieshop")).toEqual([]);
    expect(consentTokensIn("biscottishop")).toEqual([]);
  });
  it("classifies every vocabulary term as its own action, preferring opt-out", () => {
    for (const [action, terms] of Object.entries(CONSENT_ACTION_VOCABULARY))
      for (const term of terms) expect(consentActionForLabel(term)?.action, term).toBe(action);
    // An opt-out label that contains "accetta" must never be read as acceptance.
    expect(consentActionForLabel("Accetta solo i cookie necessari")?.action).toBe("reject");
    expect(consentActionForLabel("Use necessary cookies only")?.action).toBe("reject");
  });
  it("keeps generic single words and unclassified copy out", () => {
    expect(consentActionForLabel("Continua")?.action).toBe("accept");
    // "continua" is a banner word, but a longer sentence using it is not acceptance.
    expect(consentActionForLabel("Continua a leggere")).toBeNull();
    expect(consentActionForLabel("Maggiori informazioni")).toBeNull();
    expect(consentActionForLabel("")).toBeNull();
    expect(consentActionForLabel("Rifiuta tutti i cookie")?.terms).toContain(
      "rifiuta tutti i cookie",
    );
  });
  it("separates a settings control from a policy document", () => {
    expect(isConsentSettingsControl("Preferenze cookie")).toBe(true);
    expect(isConsentSettingsControl("Gestisci il consenso")).toBe(true);
    expect(isConsentSettingsControl("Cookie Policy")).toBe(false);
    expect(isConsentSettingsControl("Biscotti della casa")).toBe(false);
  });
  it("reports structural signals and never an attribute value", () => {
    expect(
      consentContainerSignals({
        tagName: "div",
        role: "dialog",
        ariaModal: true,
        // A recognisable but unrelated value must not survive as a signal.
        attributes: [{ name: "class", value: "my-own-widget-and-cookie" }],
      }),
    ).toEqual(["aria:modal", "class:cookie", "role:dialog"]);
    expect(
      consentContainerSignals({
        tagName: "dialog",
        role: undefined,
        ariaModal: false,
        attributes: [],
      }),
    ).toEqual(["element:dialog"]);
    expect(hasConsentTokenSignal(["class:cc", "element:dialog"])).toBe(false);
    expect(hasConsentTokenSignal(["class:cc", "id:cookie"])).toBe(true);
  });
});
