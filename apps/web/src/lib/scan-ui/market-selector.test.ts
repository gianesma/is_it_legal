import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SUPPORTED_COUNTRIES } from "./countries";
import { filterMarketCountries, toggleMarketCode } from "./market-selector";

const read = (relative: string) =>
  readFileSync(fileURLToPath(new URL(relative, import.meta.url)), "utf8");

describe("shared market selector helpers", () => {
  it("returns every supported country for an empty or blank query", () => {
    expect(filterMarketCountries("")).toEqual(SUPPORTED_COUNTRIES);
    expect(filterMarketCountries("   ")).toEqual(SUPPORTED_COUNTRIES);
  });

  it("searches case-insensitively over name and code", () => {
    const germany = filterMarketCountries("germ");
    expect(germany.some((country) => country.code === "DE")).toBe(true);
    for (const country of germany)
      expect(`${country.name} ${country.code}`.toLowerCase()).toContain("germ");
    expect(filterMarketCountries("fr").some((country) => country.code === "FR")).toBe(true);
    expect(filterMarketCountries("FRANCIA").some((country) => country.code === "FR")).toBe(true);
    expect(filterMarketCountries("QZXQZX")).toEqual([]);
  });

  it("toggles a selection without duplicates and without inventing codes", () => {
    expect(toggleMarketCode([], "DE", true)).toEqual(["DE"]);
    expect(toggleMarketCode(["DE"], "DE", true)).toEqual(["DE"]);
    expect(toggleMarketCode(["DE", "FR"], "FR", false)).toEqual(["DE"]);
    expect(toggleMarketCode(["DE"], "XX", false)).toEqual(["DE"]);
  });

  it("keeps the exact production semantics: worldwide, supported values, no network", () => {
    const source = read("market-selector.tsx");
    expect(source).toContain("SUPPORTED_COUNTRIES");
    expect(source).toContain("Mercato mondiale (worldwide)");
    expect(source).toContain("onMarketsChange([])");
    expect(source).not.toContain("fetch(");
    expect(SUPPORTED_COUNTRIES.length).toBeGreaterThan(20);
    expect(SUPPORTED_COUNTRIES.some((country) => country.code === "DE")).toBe(true);
  });
});
