/** Node-only static collection; never imported by the web application. */
export { createStaticHtmlCollector } from "./collector.js";
export type { HtmlCollectorDependencies } from "./collector.js";
export { parseHtmlDocument } from "./parser.js";
export type { HtmlPageContext, ParsedHtmlPage } from "./parser.js";
export { DOCUMENT_INDICATORS } from "./policy.js";
export { buildSiteEvidenceIndex } from "./evidence-index.js";
export type {
  SiteEvidenceIndex,
  SiteEvidenceCategory,
  SiteDocumentCandidate,
} from "./evidence-index.js";
