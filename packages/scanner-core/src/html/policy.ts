import { createHash } from "node:crypto";
import { parsePublicHttpUrl } from "@site-compliance/shared";
import type { DocumentCandidate } from "@site-compliance/shared";
import { redactTransportUrl } from "../transport/contracts.js";

export const DOCUMENT_INDICATORS: Readonly<Record<DocumentCandidate, readonly string[]>> =
  Object.freeze({
    privacy: Object.freeze(["privacy", "privacy policy", "informativa privacy"]),
    cookie: Object.freeze(["cookie", "cookie policy"]),
    legal: Object.freeze(["note legali", "legal notice", "impressum", "informazioni societarie"]),
    terms: Object.freeze(["termini", "terms", "terms and conditions"]),
    contact: Object.freeze(["contatti", "contact", "contacts"]),
  });
export const CANDIDATE_PRIORITY: readonly DocumentCandidate[] = Object.freeze([
  "privacy",
  "cookie",
  "legal",
  "terms",
  "contact",
]);
export const COMPANY_INDICATORS = Object.freeze([
  "partita iva",
  "p. iva",
  "vat id",
  "vat",
  "rea",
  "codice fiscale",
  "company number",
  "registered office",
  "sede legale",
]);
export const sha256 = (value: string | Uint8Array) =>
  createHash("sha256").update(value).digest("hex");
export const stableCompare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const normalizeWords = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");

export function candidateFor(
  text: string,
  href: string,
): { candidate: DocumentCandidate | null; terms: string[] } {
  let path = "";
  try {
    path = decodeURIComponent(new URL(href).pathname);
  } catch {
    /* malformed escapes are not indicators */
  }
  const words = ` ${normalizeWords(`${text} ${path}`)} `;
  for (const candidate of CANDIDATE_PRIORITY) {
    const terms = DOCUMENT_INDICATORS[candidate].filter((term) =>
      words.includes(` ${normalizeWords(term)} `),
    );
    if (terms.length) return { candidate, terms: [...terms].sort(stableCompare) };
  }
  return { candidate: null, terms: [] };
}

export function resolveHtmlUrl(raw: string, base: string): string | undefined {
  const value = raw.trim();
  if (!value || /[\\\u0000-\u001f\u007f]/u.test(value)) return undefined;
  try {
    return parsePublicHttpUrl(new URL(value, base).href);
  } catch {
    return undefined;
  }
}

/** Never follow queries, authenticated/action paths, non-document downloads or encoded evasions. */
export function navigationExclusion(href: string): string | null {
  const url = new URL(href);
  if (url.search) return "query_not_followed";
  let path = url.pathname;
  try {
    for (let i = 0; i < 3; i++) path = decodeURIComponent(path);
  } catch {
    return "ambiguous_path";
  }
  if (/[%;\\\u0000-\u001f]/u.test(path)) return "ambiguous_path";
  const action =
    /(?:^|[^a-z0-9])(logout|logoff|log-out|signout|sign-out|login|log-in|signin|sign-in|auth|oauth|account|admin|wp-admin|wp-login|register|registration|cart|basket|checkout|search|delete|remove|unsubscribe|subscribe|add|update|save|submit|action|accedi|esci|registrati|carrello|ricerca|elimina|cancella|aggiungi|iscriviti)(?:$|[^a-z0-9])/i;
  if (action.test(path)) return "action_path";
  if (/\.[a-z0-9]{1,8}$/i.test(path) && !/\.(html?|php|aspx?)$/i.test(path))
    return "non_document_path";
  return null;
}

/** The network URL is transient; evidence keeps only reviewed path words and no query values. */
export function redactHtmlUrl(input: string): string {
  const url = new URL(parsePublicHttpUrl(input));
  const readable =
    /^(?:privacy|cookie|cookies|policy|informativa|note|legali|legal|notice|impressum|termini|terms|conditions|contatti|contact|contacts|about|company|index|home|en|it|fr|de|es)(?:[-_](?:privacy|cookie|policy|legal|notice|terms|conditions|and|e))*$/i;
  const path = url.pathname
    .split("/")
    .map((segment) => {
      if (!segment) return "";
      const stem = segment.replace(/\.(html?|php|aspx?)$/i, "");
      return readable.test(stem) ? segment : `redacted-${sha256(segment).slice(0, 12)}`;
    })
    .join("/");
  const safe = `${redactTransportUrl(url.href).slice(0, -1)}${path}${url.search ? "?redacted" : ""}`;
  return safe.length <= 2048
    ? safe
    : `${url.origin}/redacted-${sha256(url.pathname)}${url.search ? "?redacted" : ""}`;
}

export function redactText(value: string, max: number): { text: string; truncated: boolean } {
  const cleaned = value
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/https?:\/\/\S+/gi, "[url]")
    .replace(/[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(
      /\b(?:token|session(?:id)?|csrf|password|secret|api[_-]?key|authorization)\s*[:=]\s*\S+/gi,
      "[secret]",
    )
    .replace(/\b[A-Za-z0-9_+/=-]{24,}\b/g, "[identifier]")
    .replace(/\b\d[\d\s()./-]{4,}\d\b/g, "[number]")
    .replace(/\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/gi, "[identifier]")
    .replace(/\s+/g, " ")
    .trim();
  return { text: cleaned.slice(0, max), truncated: cleaned.length > max };
}
export function safeFieldName(value: string | undefined): string | null {
  return value &&
    /^(?:name|first[_-]?name|last[_-]?name|email|phone|message|consent|privacy|terms|newsletter|company|country|password|file)$/i.test(
      value,
    )
    ? value.toLowerCase()
    : null;
}
