import { describe, expect, it } from "vitest";
import {
  createScanBodyV1Schema,
  createScanHeadersV1Schema,
  createScanResponseV1Schema,
  readScanResponseV1Schema,
  scanIdV1Schema,
  scanProblemV1Schema,
} from "./scan-api-v1.js";

const body = {
  url: "https://EXAMPLE.com:443/#fragment",
  operatorCountry: "IT",
  targetMarkets: [{ kind: "worldwide" }],
};
describe("HTTP scan v1 schemas", () => {
  it("reuses canonical requests and supported catalog defaults", () => {
    expect(createScanBodyV1Schema.parse(body)).toEqual({
      request: { ...body, url: "https://example.com/" },
      catalogVersion: "1.4.0",
    });
    expect(createScanBodyV1Schema.parse({ ...body, catalogVersion: "1.0.0" }).catalogVersion).toBe(
      "1.0.0",
    );
    expect(createScanBodyV1Schema.parse({ ...body, catalogVersion: "1.1.0" }).catalogVersion).toBe(
      "1.1.0",
    );
    expect(createScanBodyV1Schema.parse({ ...body, catalogVersion: "1.2.0" }).catalogVersion).toBe(
      "1.2.0",
    );
  });
  it.each([
    null,
    {},
    { ...body, url: "http://localhost" },
    { ...body, operatorCountry: "Italy" },
    { ...body, targetMarkets: [] },
    { ...body, catalogVersion: "9.0.0" },
    { ...body, idempotencyKey: "body-key" },
  ])("rejects malformed bodies and body keys", (input) => {
    expect(createScanBodyV1Schema.safeParse(input).success).toBe(false);
  });
  it("rejects mixed worldwide and explicit markets", () => {
    expect(
      createScanBodyV1Schema.safeParse({
        ...body,
        targetMarkets: [{ kind: "worldwide" }, { kind: "country", countryCode: "IT" }],
      }).success,
    ).toBe(false);
  });
  it("preserves case and punctuation of header keys without normalization", () => {
    for (const key of ["Key-1:_.", "key-1:_.", "a".repeat(128)])
      expect(createScanHeadersV1Schema.parse({ "Idempotency-Key": key })["Idempotency-Key"]).toBe(
        key,
      );
    expect(createScanHeadersV1Schema.parse({})).toEqual({});
  });
  it.each([
    "",
    " ",
    "a".repeat(129),
    "key\r\nvalue",
    "key\t",
    "key\u0000",
    "key\u007f",
    "key\u0085",
    " key",
    "key ",
  ])("rejects unsafe idempotency header %j", (key) => {
    expect(createScanHeadersV1Schema.safeParse({ "Idempotency-Key": key }).success).toBe(false);
  });
  it("rejects duplicated headers and malformed IDs", () => {
    expect(createScanHeadersV1Schema.safeParse({ "Idempotency-Key": ["one", "two"] }).success).toBe(
      false,
    );
    expect(scanIdV1Schema.safeParse("secret/path?token=value").success).toBe(false);
    expect(scanIdV1Schema.parse("scan_1-A")).toBe("scan_1-A");
  });
  it("locks the generic 429 problem with no quota detail", () => {
    const problem = {
      apiVersion: "v1",
      type: "about:blank",
      code: "rate_limited",
      title: "Troppe richieste",
      status: 429,
      detail: "Troppe richieste. Riprova più tardi.",
    };
    expect(scanProblemV1Schema.safeParse(problem).success).toBe(true);
    for (const extra of [
      { detail: "origin quota exceeded" },
      { code: "rate_limited_origin" },
      { status: 500 },
    ])
      expect(scanProblemV1Schema.safeParse({ ...problem, ...extra }).success).toBe(false);
    expect(
      createScanResponseV1Schema.safeParse({
        status: 429,
        contentType: "application/problem+json",
        body: problem,
        retryAfterSeconds: 30,
      }).success,
    ).toBe(true);
    // The Retry-After is mandatory for 429 and forbidden everywhere else.
    expect(
      createScanResponseV1Schema.safeParse({
        status: 429,
        contentType: "application/problem+json",
        body: problem,
      }).success,
    ).toBe(false);
    expect(
      createScanResponseV1Schema.safeParse({
        status: 409,
        contentType: "application/problem+json",
        body: {
          ...problem,
          code: "idempotency_conflict",
          title: "Conflitto di idempotenza",
          detail: "La chiave è già associata a una richiesta diversa.",
          status: 409,
        },
        retryAfterSeconds: 30,
      }).success,
    ).toBe(false);
  });
  it("locks problem text and matching HTTP status without allowing diagnostics", () => {
    const problem = {
      apiVersion: "v1",
      type: "about:blank",
      code: "internal_error",
      title: "Errore interno",
      status: 500,
      detail: "Non è stato possibile completare l'operazione.",
    };
    expect(scanProblemV1Schema.safeParse(problem).success).toBe(true);
    for (const extra of [
      { detail: "SELECT secret" },
      { stack: "secret" },
      { status: 503 },
      { errors: [{ field: "url", code: "invalid" }] },
    ])
      expect(scanProblemV1Schema.safeParse({ ...problem, ...extra }).success).toBe(false);
    expect(
      readScanResponseV1Schema.safeParse({
        status: 503,
        contentType: "application/problem+json",
        body: problem,
      }).success,
    ).toBe(false);
    expect(
      createScanResponseV1Schema.safeParse({
        status: 200,
        contentType: "application/json",
        body: {},
      }).success,
    ).toBe(false);
  });
});
