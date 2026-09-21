import { parse, defaultTreeAdapter } from "parse5";
import type { DefaultTreeAdapterTypes as Tree } from "parse5";
import {
  BUSINESS_COLLECTION_LIMITS as businessLimits,
  businessEvidenceSchema,
  CONSENT_COLLECTION_LIMITS as consentLimits,
  consentEvidenceSchema,
  CONTACT_FORM_COLLECTION_LIMITS as contactLimits,
  contactFormEvidenceSchema,
  HTML_COLLECTION_LIMITS as limits,
  htmlEvidenceSchema,
} from "@site-compliance/shared";
import type {
  BusinessEvidence,
  BusinessEvidenceData,
  BusinessExclusion,
  BusinessPageRole,
  ConsentAction,
  ConsentEvidence,
  ConsentEvidenceData,
  ContactFieldCategory,
  ContactFormEvidence,
  ContactFormEvidenceData,
  ContactFormSource,
  ContactPolicySource,
  HtmlEvidence,
  HtmlEvidenceData,
  ObservedEvidence,
  DocumentCandidate,
} from "@site-compliance/shared";
import type { SecureHttpDocument } from "../transport/contracts.js";
import { SecureHttpUrl } from "../transport/contracts.js";
import { DEFAULT_SCAN_LIMITS } from "../security.js";
import { documentType } from "../transport/document.js";
import {
  businessAddressSignals,
  businessContactSignals,
  businessIdentifierSignals,
  businessLegalNoticeMatch,
  businessOrganisationSignals,
  businessRegistryMatch,
  businessRegistryTerms,
  businessTextExclusion,
} from "./business.js";
import { candidateForLink } from "./candidates.js";
import type { CandidateLabel } from "./candidates.js";
import {
  CONTACT_FORM_ATTRIBUTES,
  antiAutomationSignals,
  ariaAssociationOf,
  contactCheckboxPurpose,
  contactFieldCategory,
  contactFormPurpose,
  hasAutocompleteHint,
} from "./contact-form.js";
import {
  CONSENT_HINT_ELEMENTS,
  consentActionForLabel,
  consentContainerSignals,
  consentTokensIn,
  hasConsentTokenSignal,
} from "./consent.js";
import type { ConsentAttribute } from "./consent.js";
import {
  CANDIDATE_PRIORITY,
  COMPANY_INDICATORS,
  candidateFor,
  navigationExclusion,
  normalizeWords,
  redactHtmlUrl,
  redactText,
  resolveHtmlUrl,
  safeFieldName,
  sha256,
  stableCompare,
} from "./policy.js";

export interface HtmlPageContext {
  scanJobId: string;
  pageId: string;
  transportEvidenceId: string | null;
  requestedUrl: string;
  observedAt: string;
  scanOrigin: string;
}
export interface DiscoveredPage {
  url: SecureHttpUrl;
  priority: number;
}
export interface ParsedHtmlPage {
  /** Locked `html-static` records only: the published catalog reads exactly this stream. */
  evidence: HtmlEvidence[];
  /** Additive `html-consent` records; no locked consumer reads them. */
  consent: ConsentEvidence[];
  /** Additive `html-business` records; presence-only observations, no locked consumer reads them. */
  business: BusinessEvidence[];
  /** Additive `html-contact-form` records; categorized observations, no locked consumer reads them. */
  contactForm: ContactFormEvidence[];
  page: HtmlEvidence;
  discovered: DiscoveredPage[];
  formActions: SecureHttpUrl[];
}
const attr = (element: Tree.Element, name: string) =>
  element.attrs.find((item) => item.name === name)?.value;
const isElement = defaultTreeAdapter.isElementNode;
const suppressed = new Set([
  "script",
  "style",
  "template",
  "noscript",
  "textarea",
  "select",
  "option",
]);

function invisible(node: Tree.Node): boolean {
  let current: Tree.Node | null = node;
  while (current) {
    if (
      isElement(current) &&
      (attr(current, "hidden") !== undefined ||
        attr(current, "aria-hidden") === "true" ||
        ["template", "noscript"].includes(current.tagName))
    )
      return true;
    current = "parentNode" in current ? current.parentNode : null;
  }
  return false;
}
function textOf(node: Tree.Node): { raw: string; truncated: boolean } {
  const stack = [node];
  let raw = "";
  while (stack.length && raw.length < 4096) {
    const current = stack.pop();
    if (!current) break;
    if (
      isElement(current) &&
      (suppressed.has(current.tagName) ||
        attr(current, "hidden") !== undefined ||
        attr(current, "aria-hidden") === "true")
    )
      continue;
    if (defaultTreeAdapter.isTextNode(current))
      raw += current.value.slice(0, 4096 - raw.length) + " ";
    if ("childNodes" in current) stack.push(...[...current.childNodes].reverse());
  }
  // Avoid retaining a token/email cut in the middle at the raw inspection boundary.
  const truncated = stack.length > 0 || raw.length >= 4096;
  return { raw: truncated ? raw.slice(0, raw.lastIndexOf(" ", 4000)) : raw, truncated };
}
function snippetOf(node: Tree.Node, max: number) {
  const raw = textOf(node);
  const safe = redactText(raw.raw, max);
  return { text: safe.text, truncated: raw.truncated || safe.truncated };
}
function ancestor(node: Tree.Node, tag: string): Tree.Element | undefined {
  let current = "parentNode" in node ? node.parentNode : null;
  while (current) {
    if (isElement(current) && current.tagName === tag) return current;
    current = "parentNode" in current ? current.parentNode : null;
  }
  return undefined;
}
function adjacent(node: Tree.Node, form: Tree.Element): boolean {
  const parent = form.parentNode;
  if (!parent) return false;
  let current: Tree.Node | null = node;
  while (current && "parentNode" in current && current.parentNode !== parent)
    current = current.parentNode;
  if (!current || current === form || !("parentNode" in current)) return false;
  const siblings = parent.childNodes.filter(isElement);
  return isElement(current) && Math.abs(siblings.indexOf(current) - siblings.indexOf(form)) === 1;
}

const CONTAINER_ELEMENTS = [
  "article",
  "aside",
  "dialog",
  "div",
  "footer",
  "form",
  "header",
  "nav",
  "section",
  "span",
] as const;
type ConsentContainerElement = Extract<
  ConsentEvidenceData,
  { recordType: "consent_container" }
>["element"];
type ConsentActionElement = Extract<
  ConsentEvidenceData,
  { recordType: "consent_action" }
>["element"];
const CONTROL_TAGS = new Set(["button", "a", "input", "select", "textarea"]);
const CONTROL_ROLES = new Set(["button", "checkbox", "radio", "switch"]);
const CHECKBOX_ROLES = new Set(["checkbox", "switch"]);
const SUPPRESSED_CONTAINERS = ["template", "noscript"];
/** Bounded scan of the raw subtree; the alt attribute is a label, never retained verbatim. */
function imageAlt(node: Tree.Node): string | undefined {
  if (!("childNodes" in node)) return undefined;
  const stack: Tree.Node[] = [...node.childNodes].reverse();
  let visited = 0;
  while (stack.length && visited < 200) {
    const current = stack.pop();
    if (!current) break;
    visited++;
    if (isElement(current)) {
      const alt = current.tagName === "img" ? attr(current, "alt") : undefined;
      if (alt?.trim()) return alt.trim().slice(0, 512);
      if (CONTROL_TAGS.has(current.tagName)) continue;
    }
    if ("childNodes" in current) stack.push(...[...current.childNodes].reverse());
  }
  return undefined;
}
function isControl(element: Tree.Element): boolean {
  if (CONTROL_TAGS.has(element.tagName)) return true;
  const role = attr(element, "role")?.toLowerCase();
  return role !== undefined && CONTROL_ROLES.has(role);
}
function controlElement(element: Tree.Element): ConsentActionElement {
  const tag = element.tagName;
  return tag === "a" ||
    tag === "button" ||
    tag === "input" ||
    tag === "select" ||
    tag === "textarea"
    ? tag
    : "other";
}
function containerElement(element: Tree.Element): ConsentContainerElement {
  return CONTAINER_ELEMENTS.find((tag) => tag === element.tagName) ?? "other";
}
/** Only elements that can load or preload an external consent component produce a hint. */
function consentHintElement(tag: string): "script" | "iframe" | "link" | null {
  return tag === "script" || tag === "iframe" || tag === "link" ? tag : null;
}
function isContainerCandidateElement(element: Tree.Element): boolean {
  // Custom elements are hyphenated by specification; a tag signal still gates the record.
  return containerElement(element) !== "other" || element.tagName.includes("-");
}
/** Visible text, then accessible name, then image alt, then an input value. */
function controlLabel(element: Tree.Element): { raw: string; truncated: boolean } | null {
  const text = textOf(element);
  if (text.raw.trim()) return { raw: text.raw, truncated: text.truncated };
  for (const name of ["aria-label", "title"]) {
    const value = attr(element, name);
    if (value?.trim()) return { raw: value, truncated: false };
  }
  const alt = imageAlt(element);
  if (alt) return { raw: alt, truncated: false };
  const value = element.tagName === "input" ? attr(element, "value") : undefined;
  if (value?.trim()) return { raw: value, truncated: false };
  return null;
}
/** Statically hidden subtrees are never read: only visible controls are classified. */
function staticallyHidden(element: Tree.Element): boolean {
  return (
    SUPPRESSED_CONTAINERS.includes(element.tagName) ||
    attr(element, "hidden") !== undefined ||
    attr(element, "aria-hidden") === "true"
  );
}
function visibleControls(root: Tree.Element, limit: number) {
  const controls: Tree.Element[] = [];
  let truncated = false;
  const stack: Tree.Node[] = [...root.childNodes].reverse();
  while (stack.length) {
    const node = stack.pop();
    if (!node) break;
    if (isElement(node)) {
      if (staticallyHidden(node)) continue;
      if (isControl(node)) {
        if (controls.length >= limit) {
          truncated = true;
          continue;
        }
        controls.push(node);
      }
    }
    if ("childNodes" in node) stack.push(...[...node.childNodes].reverse());
  }
  return { controls, truncated };
}
function hasCheckbox(controls: readonly Tree.Element[]): boolean {
  return controls.some(
    (control) =>
      (control.tagName === "input" &&
        ["checkbox", "radio"].includes((attr(control, "type") ?? "text").toLowerCase())) ||
      CHECKBOX_ROLES.has(attr(control, "role")?.toLowerCase() ?? ""),
  );
}

export function makeHtmlEvidence(
  context: HtmlPageContext,
  suffix: string,
  data: HtmlEvidenceData,
  kind: ObservedEvidence["kind"] = "other",
): HtmlEvidence {
  return htmlEvidenceSchema.parse({
    id: suffix ? `${context.pageId}:${suffix}` : context.pageId,
    scanJobId: context.scanJobId,
    kind,
    sourceUrl: redactHtmlUrl(context.requestedUrl),
    observedAt: context.observedAt,
    observation:
      "Static HTML observation or candidate only; no legal assessment or browser execution.",
    collectionMethod: "automatic",
    collector: { id: "html-static", version: "1.0.0" },
    data,
  });
}
/**
 * The additive stream: same page context, separate collector identity, so nothing the published
 * catalog validates is extended. Observations only, never a consent validity or compliance claim.
 */
export function makeConsentEvidence(
  context: HtmlPageContext,
  suffix: string,
  data: ConsentEvidenceData,
  kind: ObservedEvidence["kind"] = "other",
): ConsentEvidence {
  return consentEvidenceSchema.parse({
    id: `${context.pageId}:${suffix}`,
    scanJobId: context.scanJobId,
    kind,
    sourceUrl: redactHtmlUrl(context.requestedUrl),
    observedAt: context.observedAt,
    observation:
      "Static consent markup observation or candidate only; no legal assessment, no browser execution and no proof of valid consent.",
    collectionMethod: "automatic",
    collector: { id: "html-consent", version: "1.0.0" },
    data,
  });
}
/**
 * The additive business stream: same page context, separate collector identity, so nothing the
 * published catalog validates is extended. Presence, category, format and redacted provenance
 * only; never a company identity, ownership, authenticity or availability finding.
 */
export function makeBusinessEvidence(
  context: HtmlPageContext,
  suffix: string,
  data: BusinessEvidenceData,
): BusinessEvidence {
  return businessEvidenceSchema.parse({
    id: `${context.pageId}:${suffix}`,
    scanJobId: context.scanJobId,
    kind: "company_details",
    sourceUrl: redactHtmlUrl(context.requestedUrl),
    observedAt: context.observedAt,
    observation:
      "Static business-signal observation or candidate only; no legal assessment, no registry lookup and no proof of company identity, ownership or authenticity.",
    collectionMethod: "automatic",
    collector: { id: "html-business", version: "1.0.0" },
    data,
  });
}
/**
 * The additive contact-form stream: same page context, separate collector identity, so nothing the
 * published catalog validates is extended. Categories, booleans, counts and closed-vocabulary names
 * only; an observed field, a static `checked` attribute or an apparent purpose is never a consent.
 */
export function makeContactFormEvidence(
  context: HtmlPageContext,
  suffix: string,
  data: ContactFormEvidenceData,
  kind: ObservedEvidence["kind"] = "form",
): ContactFormEvidence {
  return contactFormEvidenceSchema.parse({
    id: `${context.pageId}:${suffix}`,
    scanJobId: context.scanJobId,
    kind,
    sourceUrl: redactHtmlUrl(context.requestedUrl),
    observedAt: context.observedAt,
    observation:
      "Static contact-form markup observation only; no form is submitted, no JavaScript is executed, no label, name, value or message text is retained and an observed checkbox is never a valid consent.",
    collectionMethod: "automatic",
    collector: { id: "html-contact-form", version: "1.0.0" },
    data,
  });
}
export function emptyPageData(
  context: HtmlPageContext,
): Extract<HtmlEvidenceData, { recordType: "page" }> {
  return {
    recordType: "page",
    transportEvidenceId: context.transportEvidenceId,
    requestedUrl: redactHtmlUrl(context.requestedUrl),
    finalUrl: null,
    origin: null,
    statusCode: null,
    contentType: null,
    charset: null,
    bytesRead: 0,
    bodySha256: null,
    title: "",
    titleTruncated: false,
    language: null,
    analysisStatus: "not_analyzable",
    reason: null,
    parseErrors: 0,
    linksObserved: 0,
    linksRetained: 0,
    formsObserved: 0,
    formsRetained: 0,
    resourcesObserved: 0,
    resourcesRetained: 0,
    indicatorsObserved: 0,
    indicatorsRetained: 0,
    truncated: false,
    baseIgnored: false,
  };
}

interface ConsentCollection {
  records: ConsentEvidence[];
  containersObserved: number;
  containersRetained: number;
  standaloneObserved: number;
  standaloneRetained: number;
  truncated: boolean;
}

/**
 * Static consent observations only: no JavaScript, no CSS, no cookie reading and no verdict.
 * Containers must carry a consent vocabulary token and at least one visible control; nested
 * candidates are covered by the outermost retained container. Standalone controls outside a
 * container are reported only when the label itself names consent ("Preferenze cookie").
 */
function collectConsent(
  context: HtmlPageContext,
  elements: readonly Tree.Element[],
): ConsentCollection {
  const records: ConsentEvidence[] = [];
  const candidates: { element: Tree.Element; signals: string[] }[] = [];
  let containersObserved = 0;
  let truncated = false;
  for (const element of elements) {
    if (!isContainerCandidateElement(element)) continue;
    const signals = consentContainerSignals({
      tagName: element.tagName,
      role: attr(element, "role")?.toLowerCase(),
      ariaModal: attr(element, "aria-modal")?.toLowerCase() === "true",
      attributes: element.attrs.map((item): ConsentAttribute => ({
        name: item.name,
        value: item.value,
      })),
    });
    if (!hasConsentTokenSignal(signals)) continue;
    candidates.push({ element, signals });
    // The candidate scan is statically bounded so adversarial markup cannot force quadratic work.
    if (candidates.length > consentLimits.containerScan) {
      truncated = true;
      break;
    }
  }
  const retained = new Set<Tree.Element>();
  for (const candidate of candidates) {
    if (ancestorIn(candidate.element, retained)) continue;
    const scan = visibleControls(candidate.element, consentLimits.controlsPerContainer);
    if (!scan.controls.length) continue;
    containersObserved++;
    if (retained.size >= consentLimits.containers) {
      truncated = true;
      continue;
    }
    const index = retained.size;
    const id = `${context.pageId}:consent:${index}`;
    retained.add(candidate.element);
    const actions = new Set<ConsentAction>();
    const seen = new Set<string>();
    let actionIndex = 0;
    for (const control of scan.controls) {
      const label = controlLabel(control);
      if (!label) continue;
      const match = consentActionForLabel(label.raw);
      if (!match) continue;
      const safe = redactText(label.raw, limits.anchorText);
      const key = `${match.action}\n${safe.text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      actions.add(match.action);
      records.push(
        makeConsentEvidence(
          context,
          `consent:${index}:action:${actionIndex++}`,
          {
            recordType: "consent_action",
            pageEvidenceId: context.pageId,
            containerEvidenceId: id,
            action: match.action,
            element: controlElement(control),
            label: safe.text,
            labelTruncated: label.truncated || safe.truncated,
            matchedTerms: match.terms.join(", "),
            relation: linkRelation(control, context.scanOrigin),
          },
          "consent_banner",
        ),
      );
    }
    truncated ||= scan.truncated;
    records.push(
      makeConsentEvidence(
        context,
        `consent:${index}`,
        {
          recordType: "consent_container",
          pageEvidenceId: context.pageId,
          element: containerElement(candidate.element),
          visible: !invisible(candidate.element),
          signals: candidate.signals.slice(0, consentLimits.signals).join(","),
          actions: [...actions].sort(stableCompare).join(","),
          controlsObserved: scan.controls.length,
          controlsRetained: seen.size,
          hasCheckbox: hasCheckbox(scan.controls),
          truncated: scan.truncated,
        },
        "consent_banner",
      ),
    );
  }
  const containersRetained = retained.size;
  let standaloneObserved = 0;
  let standaloneRetained = 0;
  const standaloneSeen = new Set<string>();
  for (const element of elements) {
    // Hidden subtrees are never read here either: unlike a container root, no visibility is reported.
    if (!isControl(element) || invisible(element) || ancestorIn(element, retained)) continue;
    const label = controlLabel(element);
    if (!label) continue;
    // Outside a container the label itself must name consent, not only an action verb.
    const match = consentActionForLabel(label.raw);
    if (!match || !consentTokensIn(label.raw).length) continue;
    const safe = redactText(label.raw, limits.anchorText);
    const key = `${match.action}\n${safe.text}`;
    if (standaloneSeen.has(key)) continue;
    standaloneSeen.add(key);
    standaloneObserved++;
    if (standaloneRetained >= consentLimits.standaloneActions) {
      truncated = true;
      continue;
    }
    records.push(
      makeConsentEvidence(
        context,
        `consent-action:${standaloneRetained++}`,
        {
          recordType: "consent_action",
          pageEvidenceId: context.pageId,
          containerEvidenceId: null,
          action: match.action,
          element: controlElement(element),
          label: safe.text,
          labelTruncated: label.truncated || safe.truncated,
          matchedTerms: match.terms.join(", "),
          relation: linkRelation(element, context.scanOrigin),
        },
        "consent_banner",
      ),
    );
  }
  return {
    records,
    containersObserved,
    containersRetained,
    standaloneObserved,
    standaloneRetained,
    truncated,
  };
}

function ancestorIn(node: Tree.Node, elements: ReadonlySet<Tree.Element>): boolean {
  let current = "parentNode" in node ? node.parentNode : null;
  while (current) {
    if (isElement(current) && elements.has(current)) return true;
    current = "parentNode" in current ? current.parentNode : null;
  }
  return false;
}
function linkRelation(element: Tree.Element, scanOrigin: string): "internal" | "external" | null {
  if (element.tagName !== "a") return null;
  const href = resolveHtmlUrl(attr(element, "href") ?? "", scanOrigin);
  return href ? (new URL(href).origin === scanOrigin ? "internal" : "external") : null;
}

type BusinessCategory =
  "legal" | "organisation" | "identifier" | "address" | "contact" | "registry";
interface BusinessCounter {
  observed: number;
  retained: number;
  limit: number;
}
/** Bounded join of closed-vocabulary names only: page text never enters a business record. */
function joinBusinessTerms(values: readonly string[], max: number): string {
  return values.slice(0, businessLimits.terms).join(", ").slice(0, max);
}
/** Source names are joined without spaces, exactly like the additive consent stream. */
function joinBusinessSources(values: readonly string[]): string {
  return values.slice(0, businessLimits.sources).join(",");
}
function positionOf(node: Tree.Node): "header" | "footer" | "main" | "body" {
  return ancestor(node, "footer")
    ? "footer"
    : ancestor(node, "header")
      ? "header"
      : ancestor(node, "main")
        ? "main"
        : "body";
}
/**
 * Additive business signals from page text. Every record keeps presence, category, format,
 * observed components and redacted provenance only: no company name, identifier value,
 * registration number, address, email or phone is read out, stored or hashed, and copyright,
 * order/customer, placeholder and Privacy Policy wording is recorded as an exclusion instead.
 */
function collectBusiness(
  context: HtmlPageContext,
  pageRole: BusinessPageRole,
  texts: readonly Tree.TextNode[],
  push: (category: BusinessCategory, data: BusinessEvidenceData) => void,
): void {
  for (const text of texts) {
    if (
      invisible(text) ||
      ancestor(text, "script") ||
      ancestor(text, "style") ||
      ancestor(text, "textarea") ||
      ancestor(text, "select")
    )
      continue;
    const raw = text.value.slice(0, 4096);
    if (!raw.trim()) continue;
    // A Privacy Policy body describes a policy, not a company: those signals stay presence-only.
    const exclusion =
      businessTextExclusion(raw) ?? (pageRole === "privacy_policy" ? "privacy_policy_scope" : null);
    const position = positionOf(text);
    for (const signal of businessOrganisationSignals(raw))
      push("organisation", {
        recordType: "organisation_signal",
        pageEvidenceId: context.pageId,
        signal: signal.signal,
        matchedTerms: joinBusinessTerms(signal.terms, 200),
        position,
        sources: "text",
        exclusion,
      });
    for (const identifier of businessIdentifierSignals(raw))
      push("identifier", {
        recordType: "identifier_signal",
        pageEvidenceId: context.pageId,
        identifierType: identifier.identifierType,
        countryPrefix: identifier.countryPrefix,
        tokenLength: identifier.tokenLength,
        formatValid: identifier.formatValid,
        position,
        sources: "text",
        exclusion,
      });
    for (const address of businessAddressSignals(raw))
      push("address", {
        recordType: "address_signal",
        pageEvidenceId: context.pageId,
        signal: address.signal,
        components: joinBusinessTerms(address.components, 120),
        position,
        sources: "text",
        exclusion,
      });
    for (const contact of businessContactSignals(raw))
      push("contact", {
        recordType: "contact_signal",
        pageEvidenceId: context.pageId,
        kind: contact.kind,
        format: contact.format,
        position,
        sources: "text",
        exclusion,
      });
    const registryTerms = businessRegistryTerms(raw);
    if (registryTerms.length)
      push("registry", {
        recordType: "registry_reference",
        pageEvidenceId: context.pageId,
        linkEvidenceId: null,
        url: null,
        relation: null,
        matchedTerms: joinBusinessTerms(registryTerms, 200),
        sources: "text",
        position,
        exclusion,
      });
  }
}

/** Pure, bounded parser. No body, DOM or unredacted text escapes the function. */
export function parseHtmlDocument(
  document: SecureHttpDocument,
  context: HtmlPageContext,
): ParsedHtmlPage {
  const page = {
    ...emptyPageData(context),
    finalUrl: redactHtmlUrl(document.finalUrl.href),
    origin: `${new URL(document.finalUrl.href).origin}/`,
    statusCode: document.statusCode,
    contentType: document.contentType,
    charset: document.charset,
    bytesRead: document.bytesRead,
    bodySha256: document.bodySha256,
  };
  const evidence: HtmlEvidence[] = [];
  const consentRecords: ConsentEvidence[] = [];
  const businessRecords: BusinessEvidence[] = [];
  const contactFormRecords: ContactFormEvidence[] = [];
  const discovered: DiscoveredPage[] = [];
  const formActions: SecureHttpUrl[] = [];
  const finish = (
    reason: string | null = null,
    status: typeof page.analysisStatus = "not_analyzable",
  ): ParsedHtmlPage => {
    page.reason = reason;
    page.analysisStatus = status;
    const pageRecord = makeHtmlEvidence(context, "", page);
    return {
      evidence: [pageRecord, ...evidence],
      consent: consentRecords,
      business: businessRecords,
      contactForm: contactFormRecords,
      page: pageRecord,
      discovered,
      formActions,
    };
  };
  if (document.statusCode < 200 || document.statusCode >= 300)
    return finish("http_status_not_analyzed");
  if (document.contentType !== "text/html") return finish("unsupported_content_type");
  if (!document.body || document.body.byteLength === 0) return finish("empty_document");
  if (document.body.byteLength > DEFAULT_SCAN_LIMITS.maxResponseBytes)
    return finish("response_too_large", "partial");
  if (
    document.body.byteLength !== document.bytesRead ||
    sha256(document.body) !== document.bodySha256
  )
    return finish("inconsistent_body", "partial");
  if (document.charset && !["utf-8", "us-ascii"].includes(document.charset))
    return finish("unsupported_charset");
  let html: string;
  try {
    if (document.charset === "us-ascii" && document.body.some((byte) => byte > 127))
      return finish("invalid_charset_bytes");
    html = new TextDecoder("utf-8", { fatal: true }).decode(document.body);
  } catch {
    return finish("invalid_charset_bytes");
  }
  if (!html.trim()) return finish("empty_document");
  let nodes = 0;
  let depth = 0;
  let dom: Tree.Document;
  const tick = () => {
    if (++nodes > limits.parserNodes) throw new Error("parser_limit");
  };
  try {
    dom = parse(html, {
      scriptingEnabled: false,
      onParseError: () => {
        page.parseErrors++;
      },
      treeAdapter: {
        ...defaultTreeAdapter,
        createElement(...args) {
          tick();
          return defaultTreeAdapter.createElement(...args);
        },
        createCommentNode(...args) {
          tick();
          return defaultTreeAdapter.createCommentNode(...args);
        },
        insertText(...args) {
          tick();
          defaultTreeAdapter.insertText(...args);
        },
        insertTextBefore(...args) {
          tick();
          defaultTreeAdapter.insertTextBefore(...args);
        },
        onItemPush() {
          if (++depth > limits.parserDepth) throw new Error("parser_limit");
        },
        onItemPop() {
          depth--;
        },
      },
    });
  } catch {
    page.truncated = true;
    return finish("parser_limit", "partial");
  }
  // A missing doctype is reported too: recovered HTML is explicitly partial, never certified valid.
  const elements: Tree.Element[] = [];
  const texts: Tree.TextNode[] = [];
  const stack: Tree.Node[] = [dom];
  while (stack.length) {
    const node = stack.pop();
    if (!node) break;
    if (isElement(node)) elements.push(node);
    if (defaultTreeAdapter.isTextNode(node)) texts.push(node);
    if ("childNodes" in node) stack.push(...[...node.childNodes].reverse());
  }
  const meta = elements.find(
    (element) =>
      element.tagName === "meta" &&
      (attr(element, "charset") !== undefined ||
        attr(element, "http-equiv")?.toLowerCase() === "content-type"),
  );
  if (!document.charset && meta) {
    const charset = attr(meta, "charset");
    page.charset = documentType(
      charset !== undefined ? `text/html;charset=${charset}` : attr(meta, "content"),
    ).charset;
    if (page.charset && !["utf-8", "us-ascii"].includes(page.charset))
      return finish("unsupported_charset");
    if (page.charset === "us-ascii" && document.body.some((byte) => byte > 127))
      return finish("invalid_charset_bytes");
  }
  page.charset ??= "utf-8";
  const title = elements.find((element) => element.tagName === "title");
  if (title) {
    const value = snippetOf(title, limits.title);
    page.title = value.text;
    page.titleTruncated = value.truncated;
    page.truncated ||= value.truncated;
  }
  const lang = elements.find((element) => element.tagName === "html");
  const language = lang ? attr(lang, "lang") : undefined;
  page.language =
    language && /^[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}$/i.test(language)
      ? language.slice(0, 35)
      : null;
  let baseUrl = document.finalUrl.href;
  const base = elements.find(
    (element) => element.tagName === "base" && attr(element, "href") !== undefined,
  );
  if (base) {
    const resolved = resolveHtmlUrl(attr(base, "href") ?? "", baseUrl);
    if (resolved) baseUrl = resolved;
    else page.baseIgnored = true;
  }
  const actionUrls = new Set(
    elements
      .filter((element) => element.tagName === "form")
      .map((form) =>
        attr(form, "action")?.trim()
          ? resolveHtmlUrl(attr(form, "action") ?? "", baseUrl)
          : document.finalUrl.href,
      )
      .filter((value): value is string => Boolean(value)),
  );
  formActions.push(...[...actionUrls].sort(stableCompare).map((url) => SecureHttpUrl.parse(url)));
  let cookieCandidatesObserved = 0;
  let cookieCandidatesRetained = 0;
  let cmpHintsObserved = 0;
  let cmpHintsRetained = 0;
  let consentTruncated = false;
  // The collected page's own role, from the locked document candidate of its title and URL.
  const pageCandidate = candidateFor(page.title, document.finalUrl.href).candidate;
  const pageRole: BusinessPageRole =
    pageCandidate === "legal"
      ? "legal_notice"
      : pageCandidate === "privacy"
        ? "privacy_policy"
        : pageCandidate === "contact"
          ? "contact"
          : "other";
  const businessCounters: Record<BusinessCategory, BusinessCounter> = {
    legal: { observed: 0, retained: 0, limit: businessLimits.legalReferences },
    organisation: { observed: 0, retained: 0, limit: businessLimits.organisationSignals },
    identifier: { observed: 0, retained: 0, limit: businessLimits.identifierSignals },
    address: { observed: 0, retained: 0, limit: businessLimits.addressSignals },
    contact: { observed: 0, retained: 0, limit: businessLimits.contactSignals },
    registry: { observed: 0, retained: 0, limit: businessLimits.registryReferences },
  };
  let businessTruncated = false;
  const pushBusiness = (category: BusinessCategory, data: BusinessEvidenceData): void => {
    const counter = businessCounters[category];
    counter.observed++;
    if (counter.retained >= counter.limit) {
      businessTruncated = true;
      return;
    }
    businessRecords.push(makeBusinessEvidence(context, `${category}:${counter.retained++}`, data));
  };
  /**
   * A Privacy Policy candidate is policy scope, not a company reference; copyright, order and
   * placeholder wording in the same label is recorded as an exclusion instead of a fact.
   */
  const businessLinkExclusion = (link: {
    node: Tree.Element;
    candidate: DocumentCandidate | null;
  }): BusinessExclusion | null =>
    link.candidate === "privacy"
      ? "privacy_policy_scope"
      : businessTextExclusion(textOf(link.node).raw.slice(0, 4096));
  const links: {
    node: Tree.Element;
    url: string;
    text: string;
    textTruncated: boolean;
    candidate: DocumentCandidate | null;
    terms: string[];
    labels: CandidateLabel[];
    ordinal: number;
  }[] = [];
  for (const element of elements) {
    if (element.tagName !== "a" || attr(element, "href") === undefined || invisible(element))
      continue;
    page.linksObserved++;
    const url = resolveHtmlUrl(attr(element, "href") ?? "", baseUrl);
    if (!url) continue;
    const text = snippetOf(element, limits.anchorText);
    // The locked link record keeps the locked matcher: text plus href path only.
    const candidate = candidateFor(textOf(element).raw, url);
    // The additive stream also reads an accessible name or an image alt, so an icon-only
    // Cookie Policy link is observed as a candidate without changing the locked records.
    const labels: CandidateLabel[] = [{ source: "text", value: textOf(element).raw }];
    for (const name of ["aria-label", "title"]) {
      const value = attr(element, name);
      if (value?.trim()) labels.push({ source: name === "title" ? "title" : "aria_label", value });
    }
    const alt = imageAlt(element);
    if (alt) labels.push({ source: "image_alt", value: alt });
    links.push({
      node: element,
      url,
      text: text.text,
      textTruncated: text.truncated,
      ...candidate,
      labels,
      ordinal: page.linksObserved,
    });
  }
  const priority = (category: DocumentCandidate | null) =>
    category ? CANDIDATE_PRIORITY.indexOf(category) : CANDIDATE_PRIORITY.length;
  links.sort(
    (a, b) =>
      priority(a.candidate) - priority(b.candidate) ||
      stableCompare(a.url, b.url) ||
      a.ordinal - b.ordinal,
  );
  const linkReferences = new Map<Tree.Element, string>();
  const linkRecords: {
    id: string;
    node: Tree.Element;
    candidate: DocumentCandidate | null;
    url: string;
    relation: "internal" | "external";
    terms: string[];
    sources: ContactPolicySource[];
  }[] = [];
  for (const link of links.slice(0, limits.links)) {
    page.truncated ||= link.textTruncated;
    const internal = new URL(link.url).origin === context.scanOrigin;
    const rel = (attr(link.node, "rel") ?? "")
      .toLowerCase()
      .split(/\s+/)
      .filter((token) =>
        [
          "nofollow",
          "noopener",
          "noreferrer",
          "external",
          "ugc",
          "sponsored",
          "privacy-policy",
          "terms-of-service",
        ].includes(token),
      )
      .sort()
      .join(" ")
      .slice(0, 100);
    const exclusion = !internal
      ? "external_origin"
      : actionUrls.has(link.url)
        ? "form_action"
        : attr(link.node, "download") !== undefined
          ? "download"
          : ancestor(link.node, "form")
            ? "form_link_not_followed"
            : navigationExclusion(link.url);
    const redactedUrl = redactHtmlUrl(link.url);
    const record = makeHtmlEvidence(context, `link:${page.linksRetained++}`, {
      recordType: "link",
      pageEvidenceId: context.pageId,
      url: redactedUrl,
      relation: internal ? "internal" : "external",
      text: link.text,
      textTruncated: link.textTruncated,
      rel,
      candidate: link.candidate,
      matchedTerms: link.terms.join(", "),
      eligible: exclusion === null,
      exclusion,
    });
    evidence.push(record);
    linkReferences.set(link.node, record.id);
    const candidateMatch = candidateForLink(link.labels, link.url);
    // Provenance of the additive contact-form stream only: the locked link record is never widened.
    linkRecords.push({
      id: record.id,
      node: link.node,
      candidate: candidateMatch.candidate,
      url: redactedUrl,
      relation: internal ? "internal" : "external",
      terms: candidateMatch.terms,
      sources: candidateMatch.matchedSources,
    });
    if (candidateMatch.candidate === "cookie") {
      cookieCandidatesObserved++;
      if (cookieCandidatesRetained >= consentLimits.cookieCandidates) consentTruncated = true;
      else
        consentRecords.push(
          makeConsentEvidence(
            context,
            `cookie:${cookieCandidatesRetained++}`,
            {
              recordType: "cookie_policy_candidate",
              pageEvidenceId: context.pageId,
              linkEvidenceId: record.id,
              url: redactedUrl,
              relation: internal ? "internal" : "external",
              candidate: "cookie",
              matchedTerms: candidateMatch.terms.join(", "),
              sources: candidateMatch.matchedSources.join(","),
              exclusion,
            },
            "cookie",
          ),
        );
    }
    const legalNotice = businessLegalNoticeMatch(link.labels, link.url);
    if (legalNotice)
      pushBusiness("legal", {
        recordType: "legal_reference",
        pageEvidenceId: context.pageId,
        linkEvidenceId: record.id,
        url: redactedUrl,
        relation: internal ? "internal" : "external",
        matchedTerms: joinBusinessTerms(legalNotice.terms, 200),
        sources: joinBusinessSources(legalNotice.sources),
        exclusion: businessLinkExclusion(link),
      });
    const registry = businessRegistryMatch(link.labels, link.url);
    if (registry)
      pushBusiness("registry", {
        recordType: "registry_reference",
        pageEvidenceId: context.pageId,
        linkEvidenceId: record.id,
        url: redactedUrl,
        relation: internal ? "internal" : "external",
        matchedTerms: joinBusinessTerms(registry.terms, 200),
        sources: joinBusinessSources(registry.sources),
        position: positionOf(link.node),
        exclusion: businessLinkExclusion(link),
      });
    if (!exclusion)
      discovered.push({ url: SecureHttpUrl.parse(link.url), priority: priority(link.candidate) });
  }
  if (links.length > limits.links) page.truncated = true;

  const forms = elements.filter((element) => element.tagName === "form" && !invisible(element));
  const controls = elements.filter((element) =>
    ["input", "textarea", "select", "button"].includes(element.tagName),
  );
  page.formsObserved = forms.length;
  const retainedForms = forms.slice(0, limits.forms);
  let contactFormTruncated = false;
  let contactFieldsObserved = 0;
  let contactFieldsRetained = 0;
  let checkboxesObserved = 0;
  let checkboxesRetained = 0;
  const contactFormSources = new Set<ContactFormSource>();
  const formPolicyLinkIds = new Set<string>();
  /**
   * Anti-automation hints, read transiently in a single pass: only the generic category names
   * survive into evidence, never a vendor, a key, a resource URL or a control value.
   */
  const antiAutomationByForm = new Map<Tree.Element, string[]>();
  {
    const scopedForms = new Set(retainedForms);
    const signals = new Map<Tree.Element, Set<string>>();
    for (const element of elements) {
      const owner = element.tagName === "form" ? element : ancestor(element, "form");
      if (!owner || !scopedForms.has(owner)) continue;
      const values = [
        ...CONTACT_FORM_ATTRIBUTES.map((name) => attr(element, name) ?? ""),
        element.tagName === "script" || element.tagName === "iframe"
          ? (attr(element, "src") ?? "")
          : "",
      ];
      for (const value of values)
        for (const signal of antiAutomationSignals(value)) {
          const found = signals.get(owner) ?? new Set<string>();
          found.add(signal);
          signals.set(owner, found);
        }
    }
    for (const [owner, found] of signals)
      antiAutomationByForm.set(
        owner,
        [...found].sort(stableCompare).slice(0, contactLimits.antiAutomationSignals),
      );
  }
  for (const form of retainedForms) {
    const id = `${context.pageId}:form:${page.formsRetained++}`;
    // The additive stream never reuses a locked evidence id: its ordinals are its own.
    const contactSuffix = `contact:form:${page.formsRetained - 1}`;
    const formId = attr(form, "id");
    const fields = controls.filter((field) =>
      attr(field, "form") !== undefined
        ? Boolean(
            formId &&
            attr(field, "form") === formId &&
            forms.filter((item) => attr(item, "id") === formId).length === 1,
          )
        : ancestor(field, "form") === form,
    );
    const types = (field: Tree.Element) =>
      field.tagName === "input" ? (attr(field, "type") ?? "text").toLowerCase() : field.tagName;
    // A submit control declares the form's purpose; it is not a data field of its own.
    const submitLike = (field: Tree.Element) =>
      field.tagName === "button" ||
      (field.tagName === "input" && ["submit", "image"].includes(types(field)));
    const retained = fields
      .filter((field) => types(field) !== "hidden")
      .slice(0, limits.fieldsPerForm);
    const pending: { suffix: string; data: ContactFormEvidenceData }[] = [];
    const fieldCategories: ContactFieldCategory[] = [];
    let dataFieldIndex = 0;
    let requiredDataFields = 0;
    let autocompleteDataFields = 0;
    let retainedCheckboxes = 0;
    const action = attr(form, "action")?.trim()
      ? resolveHtmlUrl(attr(form, "action") ?? "", baseUrl)
      : document.finalUrl.href;
    const declared = (attr(form, "method") ?? "get").toLowerCase();
    const method =
      declared === "get" || declared === "post" || declared === "dialog" ? declared : "other";
    const rawSnippets = [
      textOf(form),
      ...elements
        .filter(
          (element) =>
            ["p", "small"].includes(element.tagName) &&
            element.parentNode === form.parentNode &&
            adjacent(element, form),
        )
        .map(textOf),
    ];
    const safeSnippet = redactText(rawSnippets.map((value) => value.raw).join(" "), limits.snippet);
    const snippet = {
      text: safeSnippet.text,
      truncated: safeSnippet.truncated || rawSnippets.some((value) => value.truncated),
    };
    page.truncated ||= snippet.truncated;
    const nearbyLinks = links
      .filter(
        (link) =>
          link.candidate && (ancestor(link.node, "form") === form || adjacent(link.node, form)),
      )
      .map((link) => linkReferences.get(link.node))
      .filter((value): value is string => Boolean(value))
      .slice(0, 20);
    const hiddenFields = fields.filter((field) => types(field) === "hidden").length;
    const truncated = fields.length - hiddenFields > retained.length;
    page.truncated ||= truncated;
    const antiAutomation = antiAutomationByForm.get(form) ?? [];
    const submitLabels = retained
      .filter(
        (field) =>
          field.tagName === "button" ||
          (field.tagName === "input" && ["submit", "image"].includes(types(field))),
      )
      .map((field) => controlLabel(field)?.raw ?? "")
      .join(" ");
    evidence.push(
      makeHtmlEvidence(
        context,
        `form:${page.formsRetained - 1}`,
        {
          recordType: "form",
          pageEvidenceId: context.pageId,
          method,
          action: action ? redactHtmlUrl(action) : null,
          relation: action
            ? new URL(action).origin === context.scanOrigin
              ? "internal"
              : "external"
            : null,
          fieldsObserved: fields.length,
          fieldsRetained: retained.length,
          hiddenFields,
          hasPassword: fields.some((field) => types(field) === "password"),
          hasFile: fields.some((field) => types(field) === "file"),
          snippet: snippet.text,
          snippetTruncated: snippet.truncated,
          truncated,
          nearbyPolicyLinkIds: nearbyLinks.join(","),
        },
        "form",
      ),
    );
    for (const [index, field] of retained.entries()) {
      const fieldId = attr(field, "id");
      const explicit = fieldId
        ? elements.filter(
            (element) =>
              element.tagName === "label" &&
              attr(element, "for") === fieldId &&
              !invisible(element),
          )
        : [];
      const duplicateId =
        fieldId && elements.filter((element) => attr(element, "id") === fieldId).length > 1;
      const wrapping = ancestor(field, "label");
      const label = duplicateId
        ? undefined
        : explicit.length === 1
          ? explicit[0]
          : explicit.length === 0
            ? wrapping
            : undefined;
      const labelAssociation =
        duplicateId || explicit.length > 1
          ? "ambiguous"
          : explicit.length === 1
            ? "explicit"
            : wrapping
              ? "wrapping"
              : "none";
      const safeLabel = label ? snippetOf(label, limits.label) : { text: "", truncated: false };
      page.truncated ||= safeLabel.truncated;
      const type = types(field);
      const fieldType = [
        "text",
        "email",
        "tel",
        "url",
        "search",
        "number",
        "date",
        "datetime-local",
        "month",
        "week",
        "time",
        "password",
        "file",
        "checkbox",
        "radio",
        "submit",
        "reset",
        "button",
        "color",
        "range",
        "textarea",
        "select",
        "image",
      ].includes(type)
        ? type
        : "other";
      evidence.push(
        makeHtmlEvidence(
          context,
          `form:${page.formsRetained - 1}:field:${index}`,
          {
            recordType: "field",
            pageEvidenceId: context.pageId,
            formEvidenceId: id,
            fieldType,
            name: safeFieldName(attr(field, "name")),
            required: attr(field, "required") !== undefined,
            checkbox: type === "checkbox",
            label: safeLabel.text,
            labelTruncated: safeLabel.truncated,
            labelAssociation,
          },
          "form",
        ),
      );
      // Additive contact-form stream: derived in the same traversal from the same values, so no
      // second DOM pass, no duplicated field discovery and no change to the locked records above.
      // The label the locked record already resolved is read transiently for classification only:
      // a wrapping `<label>` carries its text outside the control, where no attribute is visible.
      const rawLabel = label ? textOf(label).raw : (controlLabel(field)?.raw ?? "");
      if (type === "checkbox" || type === "radio") {
        if (retainedCheckboxes >= contactLimits.checkboxesPerForm) contactFormTruncated = true;
        else {
          const purpose = contactCheckboxPurpose({
            label: rawLabel,
            identifier: [attr(field, "id"), attr(field, "class"), attr(field, "name")]
              .filter((value): value is string => Boolean(value))
              .join(" "),
          });
          for (const source of purpose.sources) contactFormSources.add(source);
          pending.push({
            suffix: `${contactSuffix}:checkbox:${retainedCheckboxes++}`,
            data: {
              recordType: "contact_checkbox",
              pageEvidenceId: context.pageId,
              formEvidenceId: id,
              element: type === "radio" ? "radio" : "checkbox",
              required: attr(field, "required") !== undefined,
              checkedStatically: attr(field, "checked") !== undefined,
              purpose: purpose.purpose,
              matchedPurposes: purpose.purposes.join(","),
              combinedPurposes: purpose.purposes.length > 1,
              sources: purpose.sources.join(","),
            },
          });
        }
      } else if (!submitLike(field)) {
        const autocomplete = attr(field, "autocomplete");
        const category = contactFieldCategory({
          fieldType,
          safeName: safeFieldName(attr(field, "name")),
          autocomplete: autocomplete ?? null,
          label: rawLabel,
        });
        fieldCategories.push(category.category);
        for (const source of category.sources) contactFormSources.add(source);
        if (attr(field, "required") !== undefined) requiredDataFields++;
        if (hasAutocompleteHint(autocomplete)) autocompleteDataFields++;
        pending.push({
          suffix: `${contactSuffix}:field:${dataFieldIndex++}`,
          data: {
            recordType: "contact_field",
            pageEvidenceId: context.pageId,
            formEvidenceId: id,
            category: category.category,
            required: attr(field, "required") !== undefined,
            hasAutocomplete: hasAutocompleteHint(autocomplete),
            labelAssociation,
            ariaAssociation: ariaAssociationOf({
              ariaLabel: attr(field, "aria-label"),
              ariaLabelledby: attr(field, "aria-labelledby"),
            }),
            sources: category.sources.join(","),
          },
        });
      }
    }
    for (const linkId of nearbyLinks) formPolicyLinkIds.add(linkId);
    // The classification is computed after the fields are observed, so an observed message or
    // address field counts as a declared signal and never as an inference from page text.
    const purpose = contactFormPurpose(
      {
        actionPath: action ? new URL(action).pathname : "",
        identifier: [attr(form, "id"), attr(form, "class"), attr(form, "name")]
          .filter((value): value is string => Boolean(value))
          .join(" "),
        submitLabels,
        hasMessageField: fieldCategories.includes("message"),
        hasEmailField: fieldCategories.includes("email"),
      },
      fields.some((field) => types(field) === "password"),
    );
    for (const source of purpose.sources) contactFormSources.add(source);
    const choiceFields = retained.filter((field) =>
      ["checkbox", "radio"].includes(types(field)),
    ).length;
    checkboxesObserved += choiceFields;
    checkboxesRetained += retainedCheckboxes;
    contactFieldsObserved += fields.length;
    contactFieldsRetained += retained.length;
    contactFormRecords.push(
      makeContactFormEvidence(context, contactSuffix, {
        recordType: "contact_form",
        pageEvidenceId: context.pageId,
        formEvidenceId: id,
        classification: purpose.classification,
        exclusion: purpose.exclusion,
        method,
        actionRelation: action
          ? new URL(action).origin === context.scanOrigin
            ? "same_origin"
            : "external"
          : "absent",
        fieldsObserved: fields.length,
        fieldsRetained: retained.length,
        requiredFields: requiredDataFields,
        autocompleteFields: autocompleteDataFields,
        antiAutomation: antiAutomation.join(","),
        checkboxesObserved: choiceFields,
        checkboxesRetained: retainedCheckboxes,
        matchedTerms: purpose.terms.join(", "),
        sources: purpose.sources.join(","),
        truncated,
      }),
    );
    for (const item of pending)
      contactFormRecords.push(makeContactFormEvidence(context, item.suffix, item.data));
  }
  if (forms.length > limits.forms) page.truncated = true;

  /**
   * Privacy Policy and terms references observed on this page, whether they sit inside a retained
   * form or elsewhere on the page. The locked link record is reused by id, the target is never
   * followed and the full action URL, its query and its fragment are never retained here.
   */
  let policyReferencesObserved = 0;
  let policyReferencesRetained = 0;
  if (retainedForms.length)
    for (const link of linkRecords) {
      const kind =
        link.candidate === "privacy"
          ? "privacy_policy"
          : link.candidate === "terms"
            ? "terms"
            : null;
      if (kind === null) continue;
      policyReferencesObserved++;
      if (policyReferencesRetained >= contactLimits.policyReferences) {
        contactFormTruncated = true;
        continue;
      }
      // The provenance of a reference stays on its own record: the page summary vocabulary is the
      // contact-form one, and the two closed lists are deliberately never mixed.
      contactFormRecords.push(
        makeContactFormEvidence(context, `contact:reference:${policyReferencesRetained++}`, {
          recordType: "contact_policy_reference",
          pageEvidenceId: context.pageId,
          linkEvidenceId: link.id,
          url: link.url,
          relation: link.relation,
          kind,
          location: formPolicyLinkIds.has(link.id) ? "form" : "page",
          matchedTerms: link.terms.join(", "),
          sources: link.sources.join(","),
        }),
      );
    }

  for (const text of texts) {
    if (
      invisible(text) ||
      ancestor(text, "script") ||
      ancestor(text, "style") ||
      ancestor(text, "textarea") ||
      ancestor(text, "select")
    )
      continue;
    const words = ` ${normalizeWords(text.value)} `;
    for (const indicator of COMPANY_INDICATORS) {
      if (!words.includes(` ${normalizeWords(indicator)} `)) continue;
      page.indicatorsObserved++;
      if (page.indicatorsRetained >= limits.companyIndicators) {
        page.truncated = true;
        continue;
      }
      const position = positionOf(text);
      evidence.push(
        makeHtmlEvidence(
          context,
          `company:${page.indicatorsRetained++}`,
          {
            recordType: "company_indicator",
            pageEvidenceId: context.pageId,
            indicator,
            position,
            valueMasked: "[not_collected]",
            context: `${indicator}: [redacted]`,
          },
          "company_details",
        ),
      );
    }
  }
  const consent = collectConsent(context, elements);
  consentRecords.push(...consent.records);
  consentTruncated ||= consent.truncated;
  collectBusiness(context, pageRole, texts, pushBusiness);

  for (const element of elements) {
    const tag = element.tagName;
    if (
      tag !== "script" &&
      tag !== "iframe" &&
      tag !== "img" &&
      tag !== "link" &&
      tag !== "source" &&
      tag !== "video" &&
      tag !== "audio"
    )
      continue;
    const rawUrl = attr(element, tag === "link" ? "href" : "src");
    const inline = tag === "script" && rawUrl === undefined;
    const url = rawUrl ? resolveHtmlUrl(rawUrl, baseUrl) : undefined;
    if (!inline && !url) continue;
    page.resourcesObserved++;
    if (page.resourcesRetained >= limits.resources) {
      page.truncated = true;
      continue;
    }
    const inlineText = inline
      ? element.childNodes
          .filter(defaultTreeAdapter.isTextNode)
          .map((node) => node.value)
          .join("")
      : null;
    const resourceIndex = page.resourcesRetained++;
    evidence.push(
      makeHtmlEvidence(context, `resource:${resourceIndex}`, {
        recordType: "resource",
        pageEvidenceId: context.pageId,
        element: tag,
        url: url ? redactHtmlUrl(url) : null,
        host: url ? new URL(url).hostname : null,
        relation: url
          ? new URL(url).origin === context.scanOrigin
            ? "internal"
            : "external"
          : null,
        inline,
        bytes: inlineText === null ? null : Buffer.byteLength(inlineText),
        sha256: inlineText === null ? null : sha256(inlineText),
      }),
    );
    // Generic consent tokens in the resource URL only: inline script text is never inspected.
    const hint = url ? consentHintElement(tag) : null;
    if (!url || !hint || !CONSENT_HINT_ELEMENTS.includes(hint)) continue;
    const parsedUrl = new URL(url);
    const tokens = consentTokensIn(`${parsedUrl.hostname} ${parsedUrl.pathname}`);
    if (!tokens.length) continue;
    cmpHintsObserved++;
    if (cmpHintsRetained >= consentLimits.cmpHints) {
      consentTruncated = true;
      continue;
    }
    consentRecords.push(
      makeConsentEvidence(
        context,
        `cmp:${cmpHintsRetained++}`,
        {
          recordType: "cmp_hint",
          pageEvidenceId: context.pageId,
          resourceEvidenceId: `${context.pageId}:resource:${resourceIndex}`,
          element: hint,
          relation: parsedUrl.origin === context.scanOrigin ? "internal" : "external",
          inline,
          tokens: tokens.slice(0, consentLimits.tokens).join(","),
        },
        "other",
      ),
    );
  }
  consentRecords.unshift(
    makeConsentEvidence(context, "consent", {
      recordType: "consent_page",
      pageEvidenceId: context.pageId,
      candidatesObserved: cookieCandidatesObserved,
      candidatesRetained: cookieCandidatesRetained,
      containersObserved: consent.containersObserved,
      containersRetained: consent.containersRetained,
      standaloneObserved: consent.standaloneObserved,
      standaloneRetained: consent.standaloneRetained,
      cmpHintsObserved,
      cmpHintsRetained,
      truncated: consentTruncated,
    }),
  );
  // A truncated consent collection is a truncated page collection: declared, never silent.
  page.truncated ||= consentTruncated;
  // Same rule for the business stream; the per-page summary carries every observed/retained pair.
  businessRecords.unshift(
    makeBusinessEvidence(context, "business", {
      recordType: "business_page",
      pageEvidenceId: context.pageId,
      pageRole,
      legalReferencesObserved: businessCounters.legal.observed,
      legalReferencesRetained: businessCounters.legal.retained,
      organisationSignalsObserved: businessCounters.organisation.observed,
      organisationSignalsRetained: businessCounters.organisation.retained,
      identifierSignalsObserved: businessCounters.identifier.observed,
      identifierSignalsRetained: businessCounters.identifier.retained,
      addressSignalsObserved: businessCounters.address.observed,
      addressSignalsRetained: businessCounters.address.retained,
      contactSignalsObserved: businessCounters.contact.observed,
      contactSignalsRetained: businessCounters.contact.retained,
      registryReferencesObserved: businessCounters.registry.observed,
      registryReferencesRetained: businessCounters.registry.retained,
      sources: joinBusinessSources(
        [
          ...new Set(
            businessRecords.flatMap((record) =>
              record.data.sources
                .split(",")
                .map((source) => source.trim())
                .filter(Boolean),
            ),
          ),
        ].sort(stableCompare),
      ),
      truncated: businessTruncated,
    }),
  );
  page.truncated ||= businessTruncated;
  // The per-page summary of the additive stream. It declares its own truncation and completeness
  // without touching the locked page record: a stream-specific limit never rewrites published
  // semantics, and `complete` here describes this collection, not the real site.
  contactFormRecords.unshift(
    makeContactFormEvidence(context, "contact", {
      recordType: "contact_form_page",
      pageEvidenceId: context.pageId,
      formsObserved: page.formsObserved,
      formsRetained: page.formsRetained,
      fieldsObserved: contactFieldsObserved,
      fieldsRetained: contactFieldsRetained,
      checkboxesObserved,
      checkboxesRetained,
      policyReferencesObserved,
      policyReferencesRetained,
      sources: [...contactFormSources].sort(stableCompare).join(","),
      truncated: contactFormTruncated,
      coverage: contactFormTruncated ? "partial" : "complete",
    }),
  );
  return finish(
    page.truncated
      ? "collection_truncated"
      : page.parseErrors
        ? "html_recovered"
        : page.baseIgnored
          ? "unsafe_base_ignored"
          : null,
    page.truncated || page.parseErrors > 0 || page.baseIgnored ? "partial" : "complete",
  );
}
