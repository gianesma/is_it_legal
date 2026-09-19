import { parse, defaultTreeAdapter } from "parse5";
import type { DefaultTreeAdapterTypes as Tree } from "parse5";
import { HTML_COLLECTION_LIMITS as limits, htmlEvidenceSchema } from "@site-compliance/shared";
import type {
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
  evidence: HtmlEvidence[];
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
  const discovered: DiscoveredPage[] = [];
  const formActions: SecureHttpUrl[] = [];
  const finish = (
    reason: string | null = null,
    status: typeof page.analysisStatus = "not_analyzable",
  ): ParsedHtmlPage => {
    page.reason = reason;
    page.analysisStatus = status;
    return {
      evidence: [makeHtmlEvidence(context, "", page), ...evidence],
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
  const links: {
    node: Tree.Element;
    url: string;
    text: string;
    textTruncated: boolean;
    candidate: DocumentCandidate | null;
    terms: string[];
    ordinal: number;
  }[] = [];
  for (const element of elements) {
    if (element.tagName !== "a" || attr(element, "href") === undefined || invisible(element))
      continue;
    page.linksObserved++;
    const url = resolveHtmlUrl(attr(element, "href") ?? "", baseUrl);
    if (!url) continue;
    const text = snippetOf(element, limits.anchorText);
    const candidate = candidateFor(textOf(element).raw, url);
    links.push({
      node: element,
      url,
      text: text.text,
      textTruncated: text.truncated,
      ...candidate,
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
    const record = makeHtmlEvidence(context, `link:${page.linksRetained++}`, {
      recordType: "link",
      pageEvidenceId: context.pageId,
      url: redactHtmlUrl(link.url),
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
    if (!exclusion)
      discovered.push({ url: SecureHttpUrl.parse(link.url), priority: priority(link.candidate) });
  }
  if (links.length > limits.links) page.truncated = true;

  const forms = elements.filter((element) => element.tagName === "form" && !invisible(element));
  const controls = elements.filter((element) =>
    ["input", "textarea", "select", "button"].includes(element.tagName),
  );
  page.formsObserved = forms.length;
  for (const form of forms.slice(0, limits.forms)) {
    const id = `${context.pageId}:form:${page.formsRetained++}`;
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
    const retained = fields
      .filter((field) => types(field) !== "hidden")
      .slice(0, limits.fieldsPerForm);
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
    }
  }
  if (forms.length > limits.forms) page.truncated = true;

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
      const position = ancestor(text, "footer")
        ? "footer"
        : ancestor(text, "header")
          ? "header"
          : ancestor(text, "main")
            ? "main"
            : "body";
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
    evidence.push(
      makeHtmlEvidence(context, `resource:${page.resourcesRetained++}`, {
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
  }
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
