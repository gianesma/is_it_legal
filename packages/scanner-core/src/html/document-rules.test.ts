import { describe, expect, it } from "vitest";
import { scanReportSchema } from "@site-compliance/shared";
import type { ObservedEvidence, ScanRequest } from "@site-compliance/shared";
import { evaluateScanEvidence } from "../index.js";
import { collectOfflinePages } from "./fixtures/offline-collection.js";
import { buildSiteEvidenceIndex } from "./evidence-index.js";

const time = "2026-09-19T09:00:00Z";
const base = "https://example.com/";
const request: ScanRequest = {
  url: base,
  operatorCountry: "IT",
  targetMarkets: [{ kind: "country", countryCode: "IT" }],
};
const wrap = (body: string) =>
  `<!doctype html><html lang="it"><head><title>Fixture</title></head><body>${body}</body></html>`;
const privacyLink = '<a href="/privacy">Informativa privacy</a>';
const contact =
  '<form method="post" action="/process"><label>Email<input type="email" name="email"></label><label>Messaggio<textarea name="message"></textarea></label></form>';

async function collect(
  home: string,
  extra: Record<string, string> = {},
  failure?: "tls_error" | "response_too_large",
) {
  return collectOfflinePages(
    { id: "documents", request, status: "queued", createdAt: time },
    { [base]: home, ...extra },
    time,
    failure,
  );
}
function report(
  evidence: readonly ObservedEvidence[],
  geography: ScanRequest = request,
  catalogVersion: "1.0.0" | "1.1.0" = "1.1.0",
) {
  return evaluateScanEvidence({
    job: {
      id: "documents",
      request: geography,
      status: "partial",
      createdAt: time,
      startedAt: time,
      finishedAt: time,
    },
    evidence,
    evaluatedAt: time,
    catalogVersion,
  });
}
function check(
  evidence: readonly ObservedEvidence[],
  suffix = "privacy-discovery",
  geography = request,
  region = "eu",
) {
  const result = report(evidence, geography).evaluations.find(
    (item) => item.ruleId === `document.${region}.${suffix}`,
  );
  if (!result) throw new Error("Missing documentary evaluation");
  return result;
}

describe("documentary catalog through real offline HTML collection and orchestration", () => {
  it.each([
    ["EU operator", "IT", "GB", "eu", "operator"],
    ["EU market", "GB", "FR", "eu", "target_market"],
    ["GB operator", "GB", "IT", "gb", "operator"],
    ["GB market", "IT", "GB", "gb", "target_market"],
  ])(
    "resolves %s using the existing registry",
    async (_, operatorCountry, countryCode, region, reason) => {
      const collected = await collect(wrap(privacyLink), {
        [`${base}privacy`]: wrap("Privacy candidata"),
      });
      const result = report(collected.evidence, {
        ...request,
        operatorCountry: operatorCountry ?? "IT",
        targetMarkets: [{ kind: "country", countryCode: countryCode ?? "IT" }],
      });
      expect(
        result.evaluationRun?.applicability.find(
          (item) => item.ruleId === `document.${region}.privacy-discovery`,
        ),
      ).toMatchObject({ status: "applicable", reason });
    },
  );
  it("worldwide expands only EU and GB with a retained coverage warning", async () => {
    const result = report((await collect(wrap("Home"))).evidence, {
      ...request,
      targetMarkets: [{ kind: "worldwide" }],
    });
    expect(
      result.evaluationRun?.appliedRules.filter((key) => key.startsWith("document.")),
    ).toHaveLength(4);
    expect(result.evaluationRun?.coverageWarnings.join(" ")).toContain("Worldwide");
  });
  it("does not activate documentary checks for unsupported jurisdictions", async () => {
    const result = report((await collect(wrap("Home"))).evidence, {
      ...request,
      operatorCountry: "US",
      targetMarkets: [{ kind: "country", countryCode: "US" }],
    });
    expect(
      result.evaluationRun?.appliedRules.filter((key) => key.startsWith("document.")),
    ).toHaveLength(0);
    expect(
      result.evaluations
        .filter((item) => item.ruleId.startsWith("document."))
        .every((item) => item.outcome === "manual_review_required"),
    ).toBe(true);
  });
  it("records a fully analyzed internal candidate without claiming document adequacy", async () => {
    const collected = await collect(wrap(privacyLink), {
      [`${base}privacy`]: wrap("Privacy candidata"),
    });
    const result = check(collected.evidence);
    expect(result).toMatchObject({
      outcome: "no_concern_observed",
      risk: "none_detected",
      confidence: "medium",
      requiresHumanReview: true,
    });
    expect(result.rationale).toContain("non sono stati verificati");
    const candidate = buildSiteEvidenceIndex(collected.evidence).categories.find(
      (category) => category.category === "privacy",
    )?.preferred;
    expect(result.evidenceIds).toEqual(expect.arrayContaining(candidate?.evidenceIds ?? []));
  });
  it.each([
    ["internal", '<a href="/privacy?lang=it">Privacy</a>'],
    ["external", '<a href="https://external.example/privacy">Privacy</a>'],
  ])("requests manual review for a reference-only %s candidate", async (_, link) => {
    const collected = await collect(wrap(link));
    expect(collected.visited).toEqual([base]);
    expect(check(collected.evidence).outcome).toBe("manual_review_required");
  });
  it("reports a low-confidence possible concern only after a complete bounded collection", async () => {
    expect(check((await collect(wrap("Home"))).evidence)).toMatchObject({
      outcome: "potential_concern",
      risk: "low",
      confidence: "low",
      requiresHumanReview: true,
    });
  });
  it.each(["missing doctype", "long title"])("keeps %s collection incomplete", async (mode) => {
    const html =
      mode === "missing doctype"
        ? "<html><body>Home</body></html>"
        : wrap("Home").replace("Fixture", "titolo ".repeat(40));
    expect(check((await collect(html)).evidence).outcome).toBe("inconclusive");
  });
  it("does not convert exhausted page budgets into a missing-document finding", async () => {
    const collected = await collect(wrap("Home"));
    const partial = collected.evidence.map((item) =>
      item.data.recordType === "scan"
        ? {
            ...item,
            data: { ...item.data, status: "partial", reason: "page_limit", pendingUrls: 1 },
          }
        : item,
    );
    expect(check(partial).outcome).toBe("inconclusive");
  });
  it.each([
    ["tls_error", "technical_error"],
    ["response_too_large", "inconclusive"],
  ] as const)("handles %s without false negative documents", async (failure, outcome) => {
    expect(check((await collect(wrap("Home"), {}, failure)).evidence).outcome).toBe(outcome);
  });
  it("preserves technical errors while collecting a referenced candidate", async () => {
    expect(check((await collect(wrap(privacyLink))).evidence).outcome).toBe("technical_error");
  });
  it("keeps alternative candidates and stable output across input orders, without mutation", async () => {
    const collected = await collect(
      wrap(`${privacyLink}<a href="/privacy-policy">Privacy policy</a>`),
      { [`${base}privacy`]: wrap("One"), [`${base}privacy-policy`]: wrap("Two") },
    );
    const before = JSON.stringify(collected.evidence);
    const result = report(collected.evidence);
    expect(report([...collected.evidence].reverse())).toEqual(result);
    expect(JSON.stringify(collected.evidence)).toBe(before);
    const category = buildSiteEvidenceIndex(collected.evidence).categories.find(
      (item) => item.category === "privacy",
    );
    expect(category?.alternatives).toHaveLength(1);
    expect(check(collected.evidence).evidenceIds).toEqual(
      expect.arrayContaining(category?.alternatives[0]?.evidenceIds ?? []),
    );
  });
  it.each(["get", "post"])(
    "observes a %s contact form with a same-page privacy reference without submitting it",
    async (method) => {
      const collected = await collect(
        wrap(contact.replace('method="post"', `method="${method}"`) + privacyLink),
        { [`${base}privacy`]: wrap("Privacy") },
      );
      expect(collected.visited).toEqual([base, `${base}privacy`]);
      expect(check(collected.evidence, "contact-privacy-access")).toMatchObject({
        outcome: "no_concern_observed",
        requiresHumanReview: true,
      });
      expect(check(collected.evidence, "contact-privacy-access").rationale).toContain(
        "stessa pagina",
      );
    },
  );
  it("does not assume that a privacy candidate on another page is associated with the form", async () => {
    const collected = await collect(wrap(`${contact}<a href="/contact">Contact</a>`), {
      [`${base}contact`]: wrap(privacyLink),
      [`${base}privacy`]: wrap("Privacy"),
    });
    expect(check(collected.evidence).outcome).toBe("no_concern_observed");
    expect(check(collected.evidence, "contact-privacy-access")).toMatchObject({
      outcome: "potential_concern",
      risk: "low",
      confidence: "low",
    });
  });
  it("keeps an ambiguous form manual instead of a missing-privacy failure", async () => {
    const collected = await collect(wrap('<form><input type="text"></form>'));
    expect(check(collected.evidence, "contact-privacy-access").outcome).toBe(
      "manual_review_required",
    );
  });
  it.each([
    '<input type="search">',
    '<input type="password"><input type="email">',
    '<input type="hidden" value="secret"><input type="checkbox">',
  ])("excludes search, login and technical-only fields: %s", async (fields) => {
    expect(
      check((await collect(wrap(`<form>${fields}</form>`))).evidence, "contact-privacy-access")
        .outcome,
    ).toBe("not_applicable");
  });
  it("does not interpret a preselected checkbox as consent evidence", async () => {
    const evaluate = async (checked: string) =>
      check(
        (
          await collect(
            wrap(
              contact.replace(
                "</form>",
                `<input type="checkbox" name="consent" ${checked}></form>`,
              ) + privacyLink,
            ),
            { [`${base}privacy`]: wrap("Privacy") },
          )
        ).evidence,
        "contact-privacy-access",
      );
    expect(await evaluate("checked")).toEqual(await evaluate(""));
    expect((await evaluate("checked")).rationale).toContain("non prova consenso valido");
  });
  it("keeps truncated form text inconclusive", async () => {
    const collected = await collect(wrap(contact));
    const partial = collected.evidence.map((item) =>
      item.data.recordType === "form"
        ? { ...item, data: { ...item.data, snippetTruncated: true } }
        : item,
    );
    expect(check(partial, "contact-privacy-access").outcome).toBe("inconclusive");
  });
  it("keeps partially analyzed privacy candidates inconclusive", async () => {
    const collected = await collect(wrap(privacyLink), {
      [`${base}privacy`]: "<html><body>Privacy</body></html>",
    });
    expect(check(collected.evidence).outcome).toBe("inconclusive");
  });
  it("requires manual review for an external privacy reference on a contact page", async () => {
    const collected = await collect(
      wrap(`${contact}<a href="https://external.example/privacy">Privacy</a>`),
    );
    expect(check(collected.evidence, "contact-privacy-access").outcome).toBe(
      "manual_review_required",
    );
  });
  it("does not infer complete form data from missing fields", async () => {
    const collected = await collect(wrap(contact + privacyLink), {
      [`${base}privacy`]: wrap("Privacy"),
    });
    const missing = collected.evidence.filter((item) => item.data.fieldType !== "textarea");
    expect(check(missing, "contact-privacy-access").outcome).toBe("inconclusive");
  });
  it("does not hide ambiguous forms behind an observed privacy reference for another form", async () => {
    const collected = await collect(
      wrap(`${contact}<form><input type="text"></form>${privacyLink}`),
      { [`${base}privacy`]: wrap("Privacy") },
    );
    const result = report(collected.evidence);
    expect(check(collected.evidence, "contact-privacy-access").outcome).toBe(
      "manual_review_required",
    );
    expect(result.evaluationRun?.summary.hasUndetermined).toBe(true);
  });
  it("leaves cookie candidates as evidence without introducing cookie outcomes", async () => {
    const result = report(
      (await collect(wrap('<a href="https://external.example/cookie">Cookie policy</a>'))).evidence,
    );
    expect(result.rules).toHaveLength(8);
    expect(result.rules.some((rule) => /cookie|banner/.test(rule.id))).toBe(false);
  });
  it("keeps transport-only documentary evaluations inconclusive, and all technical behavior unchanged", async () => {
    const evidence = (await collect(wrap("Home"))).evidence.filter(
      (item) => item.kind === "transport",
    );
    const previous = report(evidence, request, "1.0.0");
    const current = report(evidence);
    expect(current.evaluations.filter((item) => item.ruleId.startsWith("transport."))).toEqual(
      previous.evaluations,
    );
    expect(current.rules.filter((rule) => rule.id.startsWith("transport."))).toEqual(
      previous.rules,
    );
    expect(check(evidence).outcome).toBe("inconclusive");
    expect(scanReportSchema.parse(previous)).toEqual(previous);
    expect(previous.evaluationRun?.catalogVersion).toBe("1.0.0");
    expect(current.evaluationRun?.catalogVersion).toBe("1.1.0");
  });
  it("does not claim absence when retained link records are missing", async () => {
    const collected = await collect(wrap('<a href="/privacy?lang=it">Privacy</a>'));
    const missing = collected.evidence.filter((item) => item.data.recordType !== "link");
    expect(check(missing).outcome).toBe("inconclusive");
  });
});
