import { publicHttpUrlSchema } from "@site-compliance/shared";
import type { ObservedEvidence } from "@site-compliance/shared";
import type { AutomaticDecision, EvaluationContext, RuleEvaluator } from "./index.js";

function decision(
  outcome: AutomaticDecision["outcome"],
  evidenceIds: string[],
  rationale: string,
  risk: AutomaticDecision["risk"] = null,
  confidence: AutomaticDecision["confidence"] = "low",
): AutomaticDecision {
  return {
    outcome,
    evidenceIds,
    rationale,
    risk,
    confidence,
    requiresHumanReview: ["inconclusive", "manual_review_required", "technical_error"].includes(
      outcome,
    ),
  };
}
function origin(value: unknown): string | undefined {
  const parsed = publicHttpUrlSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const redacted = `${new URL(parsed.data).origin}/`;
  return value === redacted ? redacted : undefined;
}
interface Hop {
  url: string;
  redirectTo: string | null;
  complete: boolean;
}
interface Facts {
  item: ObservedEvidence;
  hops: Hop[];
  complete: boolean;
  finalUrl: string | undefined;
  malformed: boolean;
}

function read(
  evidence: readonly ObservedEvidence[],
  context: EvaluationContext,
): Facts | AutomaticDecision {
  const candidates = evidence.filter(
    (item) =>
      item.kind === "transport" &&
      item.collectionMethod === "automatic" &&
      item.collector.id === "http-transport" &&
      item.collector.version === "1.0.0",
  );
  if (!candidates.length)
    return decision("inconclusive", [], "No supported transport collector evidence is available.");
  if (candidates.length !== 1)
    return decision(
      "manual_review_required",
      candidates.map((item) => item.id).sort(),
      "Multiple transport observations require explicit selection; none was selected automatically.",
    );
  const item = candidates[0];
  if (!item) return decision("inconclusive", [], "Transport evidence is unavailable.");
  const data = item.data;
  const requested = origin(data.requestedUrl);
  if (
    !requested ||
    requested !== `${new URL(context.request.url).origin}/` ||
    item.sourceUrl !== requested
  )
    return decision(
      "inconclusive",
      [item.id],
      "Transport observation does not establish the requested origin.",
    );
  const hops: Hop[] = [];
  const indices = Object.keys(data).filter((key) => /^hop\.\d+\.url$/.test(key));
  let malformed = indices.length > 100;
  for (let index = 0; index < Math.min(indices.length, 100); index++) {
    const url = origin(data[`hop.${index}.url`]);
    const rawTarget = data[`hop.${index}.redirectTo`];
    const redirectTo = rawTarget === null ? null : origin(rawTarget);
    const complete = data[`hop.${index}.complete`];
    const status = data[`hop.${index}.statusCode`];
    if (
      !url ||
      redirectTo === undefined ||
      typeof complete !== "boolean" ||
      typeof status !== "number" ||
      !Number.isInteger(status) ||
      status < 100 ||
      status > 599
    ) {
      malformed = true;
      break;
    }
    if (redirectTo !== null && ![301, 302, 303, 307, 308].includes(status)) malformed = true;
    hops.push({ url, redirectTo, complete });
  }
  if (hops[0] && hops[0].url !== requested) malformed = true;
  for (let index = 1; index < hops.length; index++) {
    const previous = hops[index - 1];
    if (!previous?.complete || previous.redirectTo !== hops[index]?.url) malformed = true;
  }
  if (data.redirectCount !== Math.max(0, hops.length - 1)) malformed = true;
  const finalUrl = origin(data.finalUrl);
  const last = hops.at(-1);
  const complete =
    !malformed &&
    data.partial === false &&
    data.errorCode === null &&
    Boolean(
      finalUrl &&
      last?.url === finalUrl &&
      last.redirectTo === null &&
      hops.every((hop) => hop.complete) &&
      data.statusCode === data[`hop.${hops.length - 1}.statusCode`],
    );
  return { item, hops, finalUrl, complete, malformed };
}
function unavailable(facts: Facts): AutomaticDecision | undefined {
  if (facts.malformed)
    return decision(
      "inconclusive",
      [facts.item.id],
      "Transport fields or redirect chain are incomplete or inconsistent.",
    );
  if (facts.item.data.partial === true && typeof facts.item.data.errorCode === "string")
    return decision(
      "technical_error",
      [facts.item.id],
      facts.item.data.errorCode === "tls_error"
        ? "TLS verification or handshake failed; the connection cannot be assessed."
        : "A transport error prevented completion; no positive conclusion is available.",
    );
  if (!facts.complete)
    return decision(
      "inconclusive",
      [facts.item.id],
      "A complete, consistent final transport response is required.",
    );
  return undefined;
}
function forCompleted(check: (facts: Facts) => AutomaticDecision): RuleEvaluator {
  return (evidence, context) => {
    const facts = read(evidence, context);
    if ("outcome" in facts) return facts;
    return unavailable(facts) ?? check(facts);
  };
}
export const evaluateFinalHttps: RuleEvaluator = forCompleted((facts) =>
  facts.finalUrl?.startsWith("https:")
    ? decision(
        "no_concern_observed",
        [facts.item.id],
        "The observed completed final response uses HTTPS; no site-wide or legal conclusion follows.",
        "none_detected",
        "high",
      )
    : decision(
        "potential_concern",
        [facts.item.id],
        "The observed completed final response uses HTTP without transport encryption.",
        "medium",
        "high",
      ),
);

export const evaluateHsts: RuleEvaluator = forCompleted((facts) => {
  if (!facts.finalUrl?.startsWith("https:"))
    return decision(
      "not_applicable",
      [facts.item.id],
      "This presence check only applies to a completed HTTPS response.",
      null,
      "high",
    );
  const present = facts.item.data.hstsPresent;
  if (typeof present !== "boolean")
    return decision("inconclusive", [facts.item.id], "HSTS presence was not recorded reliably.");
  return present
    ? decision(
        "no_concern_observed",
        [facts.item.id],
        "An HSTS header was present. Its value, effectiveness and legal relevance were not assessed.",
        "none_detected",
        "high",
      )
    : decision(
        "potential_concern",
        [facts.item.id],
        "No HSTS header was observed on the final HTTPS response. This is a security recommendation, not an established legal breach.",
        "low",
        "high",
      );
});

export const evaluateTls: RuleEvaluator = forCompleted((facts) => {
  if (!facts.finalUrl?.startsWith("https:"))
    return decision(
      "not_applicable",
      [facts.item.id],
      "The final response is HTTP; no final TLS connection exists to assess.",
      null,
      "high",
    );
  const data = facts.item.data;
  const from =
    typeof data.certificateValidFrom === "string" ? Date.parse(data.certificateValidFrom) : NaN;
  const to =
    typeof data.certificateValidTo === "string" ? Date.parse(data.certificateValidTo) : NaN;
  const observedAt = Date.parse(facts.item.observedAt);
  if (
    !["TLSv1.2", "TLSv1.3"].includes(String(data.tlsProtocol)) ||
    data.certificateValidAtObservation !== true ||
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    from > observedAt ||
    to < observedAt ||
    from > to
  )
    return decision(
      "inconclusive",
      [facts.item.id],
      "TLS protocol and consistent certificate validity evidence are required.",
    );
  return decision(
    "no_concern_observed",
    [facts.item.id],
    "Collector 1.0.0 completed its mandatory TLS identity verification and recorded a certificate valid at observation. Revocation and overall TLS posture were not assessed.",
    "none_detected",
    "high",
  );
});

export const evaluateDowngrade: RuleEvaluator = (evidence, context) => {
  const facts = read(evidence, context);
  if ("outcome" in facts) return facts;
  if (
    !facts.malformed &&
    facts.hops.some(
      (hop, index) =>
        index > 0 && facts.hops[index - 1]?.url.startsWith("https:") && hop.url.startsWith("http:"),
    )
  )
    return decision(
      "potential_concern",
      [facts.item.id],
      "A recorded redirect connected from HTTPS to HTTP. Later failure does not erase this observed downgrade.",
      "high",
      "high",
    );
  return (
    unavailable(facts) ??
    decision(
      "no_concern_observed",
      [facts.item.id],
      "No HTTPS to HTTP transition was observed in the complete recorded redirect chain; this does not cover other pages.",
      "none_detected",
      "high",
    )
  );
};
