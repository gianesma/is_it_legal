/** Node-only static collection; never imported by the web application. */
export { createStaticHtmlCollector } from "./collector.js";
export type { HtmlCollectorDependencies } from "./collector.js";
export {
  ROBOTS_LIMITS,
  fetchRobotsPolicy,
  parseRobotsRules,
  robotsAllows,
  userAgentToken,
} from "./robots.js";
export type {
  FetchRobotsDependencies,
  RobotsBlockReason,
  RobotsErrorReason,
  RobotsPolicy,
  RobotsRule,
} from "./robots.js";
export { parseHtmlDocument } from "./parser.js";
export type { HtmlPageContext, ParsedHtmlPage } from "./parser.js";
export { DOCUMENT_INDICATORS, candidateFor } from "./policy.js";
export { candidateForLink } from "./candidates.js";
export type { CandidateLabel, DocumentCandidateMatch } from "./candidates.js";
export {
  CONTACT_FORM_ATTRIBUTES,
  CONTACT_FORM_VOCABULARY,
  antiAutomationSignals,
  ariaAssociationOf,
  contactCheckboxPurpose,
  contactFieldCategory,
  contactFormPurpose,
  contactFormTermsIn,
  hasAutocompleteHint,
} from "./contact-form.js";
export type {
  ContactCheckboxObservation,
  ContactFieldInput,
  ContactFieldObservation,
  ContactFormPurpose,
  ContactFormSignals,
} from "./contact-form.js";
export {
  CONSENT_ACTION_VOCABULARY,
  CONSENT_HINT_ELEMENTS,
  CONSENT_TOKENS,
  consentActionForLabel,
  consentTokensIn,
} from "./consent.js";
export { buildSiteEvidenceIndex } from "./evidence-index.js";
export type {
  SiteEvidenceIndex,
  SiteEvidenceCategory,
  SiteDocumentCandidate,
} from "./evidence-index.js";
