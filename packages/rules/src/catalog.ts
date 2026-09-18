import { catalogRuleSchema, versionSchema } from "@site-compliance/shared";
import type { CatalogRule } from "@site-compliance/shared";
import type { RuleEvaluator } from "./index.js";
import { evaluateFinalHttps, evaluateTls, evaluateDowngrade, evaluateHsts } from "./technical.js";
import { immutable } from "./immutable.js";

export interface RuleDefinition {
  metadata: CatalogRule;
  evaluate: RuleEvaluator;
}
export interface RuleCatalog {
  version: string;
  rules: readonly RuleDefinition[];
}

/** Reject duplicate IDs even across versions: one selected version per catalog. */
export function defineCatalog(input: RuleCatalog): RuleCatalog {
  const version = versionSchema.parse(input.version);
  const seen = new Set<string>();
  const rules = input.rules
    .map((entry) => {
      const metadata = catalogRuleSchema.parse(entry.metadata);
      if (seen.has(metadata.id)) throw new Error("Duplicate rule identifier or version");
      seen.add(metadata.id);
      if (typeof entry.evaluate !== "function") throw new Error("Missing rule evaluator");
      return { metadata, evaluate: entry.evaluate };
    })
    .sort((left, right) =>
      left.metadata.id < right.metadata.id ? -1 : left.metadata.id > right.metadata.id ? 1 : 0,
    );
  return immutable({ version, rules });
}

function definition(
  id: string,
  title: string,
  description: string,
  reference: string,
  requiredData: string[],
  defaultRisk: CatalogRule["defaultRisk"],
  suggestedCorrection: string,
  evaluate: RuleEvaluator,
): RuleDefinition {
  const hsts = id === "transport.hsts-presence";
  return {
    metadata: {
      id,
      version: "1.0.0",
      title,
      description,
      category: "technical_baseline",
      status: "active",
      jurisdiction: { code: "GLOBAL", kind: "global", name: "Global technical baseline" },
      scope: { kind: "global" },
      normativeSources: [
        {
          kind: "technical_reference",
          title: hsts ? "RFC 6797: HTTP Strict Transport Security" : "RFC 9110: HTTP Semantics",
          url: hsts
            ? "https://datatracker.ietf.org/doc/html/rfc6797"
            : "https://www.rfc-editor.org/rfc/rfc9110.html",
          reference,
          retrievedAt: "2026-09-18T00:00:00Z",
        },
      ],
      validFrom: "2026-09-18",
      checkMode: "automatic",
      requiredEvidenceKinds: ["transport"],
      requiredData,
      applicabilityNotes:
        "Technical observation only. Legal obligations and their applicability are not determined.",
      limitations:
        "One transport request chain only; no content, browser, revocation or site-wide assessment. Possible compliance relevance requires separate human review.",
      defaultRisk,
      suggestedCorrection,
    },
    evaluate,
  };
}

export const technicalCatalog = defineCatalog({
  version: "1.0.0",
  rules: [
    definition(
      "transport.final-https",
      "Final destination uses HTTPS",
      "Checks the scheme of the completed final response, not legal compliance.",
      "Section 4.2.2: https URI scheme",
      ["finalUrl", "partial", "errorCode", "hop chain"],
      "medium",
      "Serve the final destination over HTTPS and review HTTP redirects.",
      evaluateFinalHttps,
    ),
    definition(
      "transport.tls-connection",
      "Verified TLS connection observed",
      "Checks successful verified transport and recorded certificate validity; does not audit all TLS configuration.",
      "Section 4.3.4: https certificate verification",
      [
        "finalUrl",
        "tlsProtocol",
        "certificateValidFrom",
        "certificateValidTo",
        "certificateValidAtObservation",
      ],
      null,
      "Investigate TLS handshake failures and certificate deployment; repeat the technical check.",
      evaluateTls,
    ),
    definition(
      "transport.no-downgrade",
      "No observed HTTPS to HTTP redirect",
      "Checks recorded redirect hops for loss of transport encryption.",
      "Sections 4.2.2 and 15.4: HTTPS and redirection",
      ["requestedUrl", "redirectCount", "hop chain", "partial"],
      "high",
      "Keep every redirect destination on HTTPS; review the complete redirect chain.",
      evaluateDowngrade,
    ),
    definition(
      "transport.hsts-presence",
      "HSTS header presence on HTTPS",
      "Security recommendation based only on header presence; policy values and effectiveness are not collected.",
      "Sections 6.1 and 7.1: header and secure response",
      ["finalUrl", "hstsPresent", "partial"],
      "low",
      "Review an appropriate HSTS policy before deployment; test subdomains and rollout. Presence alone does not establish an effective policy.",
      evaluateHsts,
    ),
  ],
});

/** Compatibility export: metadata only, with no normative rules. */
export const ruleCatalog: readonly CatalogRule[] = Object.freeze(
  technicalCatalog.rules.map((rule) => rule.metadata),
);
