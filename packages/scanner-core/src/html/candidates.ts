import type { ConsentCandidateSource, DocumentCandidate } from "@site-compliance/shared";
import { isConsentSettingsControl } from "./consent.js";
import {
  CANDIDATE_PRIORITY,
  DOCUMENT_INDICATORS,
  normalizeWords,
  stableCompare,
} from "./policy.js";

/** A label a navigation candidate may be matched against. Only these sources are inspected. */
export interface CandidateLabel {
  source: ConsentCandidateSource;
  value: string;
}

export interface DocumentCandidateMatch {
  candidate: DocumentCandidate | null;
  terms: string[];
  matchedSources: ConsentCandidateSource[];
}

/**
 * Locked vocabulary, locked priority, source-aware matching for the additive consent stream.
 * The locked `candidateFor` (visible text plus href path) is untouched by design, so the published
 * catalog keeps reading exactly the link records it read before this stream existed.
 */
export function candidateForLink(
  labels: readonly CandidateLabel[],
  href: string,
): DocumentCandidateMatch {
  let path = "";
  try {
    path = decodeURIComponent(new URL(href).pathname);
  } catch {
    /* malformed escapes are not indicators */
  }
  const sources = labels
    .filter((label) => label.value.trim() !== "")
    .map((label) => ({ source: label.source, words: ` ${normalizeWords(label.value)} ` }));
  if (path) sources.push({ source: "href_path", words: ` ${normalizeWords(path)} ` });
  if (!sources.length) return { candidate: null, terms: [], matchedSources: [] };
  // A control such as "Preferenze cookie" or "Gestisci consenso" opens settings, it is not a document.
  const labelText = labels
    .filter((label) => label.source !== "href_path")
    .map((label) => label.value)
    .join(" ");
  if (isConsentSettingsControl(labelText))
    return { candidate: null, terms: [], matchedSources: [] };
  for (const candidate of CANDIDATE_PRIORITY) {
    const matched = new Set<ConsentCandidateSource>();
    const terms = new Set<string>();
    for (const term of DOCUMENT_INDICATORS[candidate]) {
      const needle = ` ${normalizeWords(term)} `;
      for (const source of sources)
        if (source.words.includes(needle)) {
          matched.add(source.source);
          terms.add(term);
        }
    }
    if (terms.size)
      return {
        candidate,
        terms: [...terms].sort(stableCompare),
        matchedSources: [...matched].sort(stableCompare),
      };
  }
  return { candidate: null, terms: [], matchedSources: [] };
}
