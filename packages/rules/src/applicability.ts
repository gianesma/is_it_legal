import { catalogRuleSchema, scanRequestSchema, evaluationRunSchema } from "@site-compliance/shared";
import type { ApplicabilityDecision, CatalogRule, ScanRequest } from "@site-compliance/shared";

/** Scope matching support, NOT legal coverage. Snapshot reviewed 2026-09-18. */
export const JURISDICTION_REGISTRY_VERSION = "1.0.0";
export const JURISDICTION_GROUPS = Object.freeze({
  EU: Object.freeze([
    "AT",
    "BE",
    "BG",
    "HR",
    "CY",
    "CZ",
    "DK",
    "EE",
    "FI",
    "FR",
    "DE",
    "GR",
    "HU",
    "IE",
    "IT",
    "LV",
    "LT",
    "LU",
    "MT",
    "NL",
    "PL",
    "PT",
    "RO",
    "SK",
    "SI",
    "ES",
    "SE",
  ]),
});
export const SUPPORTED_COUNTRIES: readonly string[] = Object.freeze([
  ...JURISDICTION_GROUPS.EU,
  "GB",
]);

function groupCountries(code: string): readonly string[] | undefined {
  return code === "EU" ? JURISDICTION_GROUPS.EU : undefined;
}

export function jurisdictionWarnings(input: ScanRequest): string[] {
  const request = scanRequestSchema.parse(input);
  const warnings = new Set<string>();
  if (!SUPPORTED_COUNTRIES.includes(request.operatorCountry))
    warnings.add(
      `Operator jurisdiction ${request.operatorCountry} is not supported for geographic matching.`,
    );
  for (const market of request.targetMarkets) {
    if (market.kind === "worldwide")
      warnings.add(
        "Worldwide expands supported scopes only; other jurisdictions require manual review.",
      );
    if (market.kind === "country" && !SUPPORTED_COUNTRIES.includes(market.countryCode))
      warnings.add(
        `Target jurisdiction ${market.countryCode} is not supported for geographic matching.`,
      );
    if (market.kind === "region" && !groupCountries(market.code))
      warnings.add("An unsupported target region requires manual review.");
  }
  return [...warnings].sort();
}

export function resolveApplicability(
  definition: CatalogRule,
  input: ScanRequest,
  scannedAt: string,
): ApplicabilityDecision {
  const rule = catalogRuleSchema.parse(definition);
  const request = scanRequestSchema.parse(input);
  evaluationRunSchema.shape.evaluatedAt.parse(scannedAt);
  const date = new Date(scannedAt).toISOString().slice(0, 10);
  const result = (
    status: ApplicabilityDecision["status"],
    reason: ApplicabilityDecision["reason"],
    rationale: string,
  ): ApplicabilityDecision => ({
    ruleId: rule.id,
    ruleVersion: rule.version,
    status,
    reason,
    rationale,
  });
  if (rule.status !== "active")
    return result("not_applicable", "inactive", "Rule is not active in this catalog.");
  if (date < rule.validFrom || (rule.validUntil && date > rule.validUntil))
    return result(
      "not_applicable",
      "outside_validity",
      "Rule version is outside the scan-date validity interval.",
    );
  if (rule.scope.kind === "global")
    return result(
      "applicable",
      "global",
      "Global technical baseline; no legal applicability is inferred.",
    );
  const scope = rule.scope;
  const countries = new Set([
    ...scope.countries,
    ...scope.groups.flatMap((group) => groupCountries(group) ?? []),
  ]);
  if (
    scope.countries.some((country) => !SUPPORTED_COUNTRIES.includes(country)) ||
    scope.groups.some((group) => !groupCountries(group))
  )
    return result(
      "unknown",
      "unsupported_scope",
      "Rule scope includes unsupported jurisdictions; review is required.",
    );
  if (request.targetMarkets.some((market) => market.kind === "worldwide"))
    return result(
      "applicable",
      "worldwide",
      "Worldwide selects this supported scope for review, not a legal conclusion.",
    );
  if (scope.basis !== "target_market" && countries.has(request.operatorCountry))
    return result(
      "applicable",
      "operator",
      "The declared operator country matches the rule scope.",
    );
  const targets = request.targetMarkets.flatMap((market) =>
    market.kind === "country"
      ? [market.countryCode]
      : market.kind === "region"
        ? [...(groupCountries(market.code) ?? [])]
        : [],
  );
  if (scope.basis !== "operator" && targets.some((country) => countries.has(country)))
    return result(
      "applicable",
      "target_market",
      "A declared target market matches the rule scope.",
    );
  const unknownOperator =
    scope.basis !== "target_market" && !SUPPORTED_COUNTRIES.includes(request.operatorCountry);
  const unknownMarket =
    scope.basis !== "operator" &&
    request.targetMarkets.some((market) =>
      market.kind === "country"
        ? !SUPPORTED_COUNTRIES.includes(market.countryCode)
        : market.kind === "region" && !groupCountries(market.code),
    );
  if (unknownOperator || unknownMarket)
    return result(
      "unknown",
      "unsupported_scope",
      "Relevant declared jurisdictions cannot be resolved by this registry.",
    );
  return result(
    "not_applicable",
    "outside_scope",
    "No relevant declared operator country or target market matches this scope.",
  );
}
