import type { ConsentAction } from "@site-compliance/shared";

/**
 * Conservative IT/EN vocabulary for static cookie/consent markup. Observations only:
 * no JavaScript, no CSS, no vendor list, no consent validity and no compliance claim.
 * Only words from these fixed lists can be retained; page text never leaves this module.
 */
export const CONSENT_TOKENS: readonly string[] = Object.freeze([
  "banner",
  "cmp",
  "consent",
  "cookie",
  "gdpr",
]);
const TOKEN_ALIASES: Readonly<Record<string, string>> = Object.freeze({
  banners: "banner",
  consenso: "consent",
  consents: "consent",
  cookies: "cookie",
});
export const CONSENT_ACTION_VOCABULARY: Readonly<Record<ConsentAction, readonly string[]>> =
  Object.freeze({
    reject: Object.freeze([
      "accetta solo i cookie necessari",
      "accetta solo i necessari",
      "continue without accepting",
      "decline",
      "decline all",
      "deny",
      "deny all",
      "disagree",
      "essential only",
      "nega",
      "nega tutto",
      "non accetto",
      "only essential",
      "only necessary",
      "only necessary cookies",
      "refuse",
      "refuse all",
      "reject",
      "reject all",
      "reject all cookies",
      "reject cookies",
      "rifiuta",
      "rifiuta i cookie",
      "rifiuta tutti",
      "rifiuta tutti i cookie",
      "rifiuta tutto",
      "rifiutare",
      "rifiuto",
      "solo cookie necessari",
      "solo essenziali",
      "solo i cookie necessari",
      "solo i necessari",
      "solo necessari",
      "use necessary cookies only",
    ]),
    preferences: Object.freeze([
      "configura",
      "configure",
      "cookie preferences",
      "cookie settings",
      "customise",
      "customize",
      "customize settings",
      "gestione cookie",
      "gestione preferenze",
      "gestisci",
      "gestisci consenso",
      "gestisci cookie",
      "gestisci il consenso",
      "gestisci le preferenze",
      "impostazioni",
      "impostazioni cookie",
      "manage consent",
      "manage cookies",
      "manage preferences",
      "options",
      "opzioni",
      "personalizza",
      "personalizza i cookie",
      "preferences",
      "preferenze",
      "preferenze cookie",
      "scelte cookie",
      "settings",
    ]),
    accept: Object.freeze([
      "accept",
      "accept all",
      "accept all cookies",
      "accept cookies",
      "accetta",
      "accetta i cookie",
      "accetta tutti",
      "accetta tutti i cookie",
      "accetta tutto",
      "accettare",
      "accetto",
      "agree",
      "allow",
      "allow all",
      "allow cookies",
      "capito",
      "consenti",
      "consenti i cookie",
      "consenti tutti",
      "continua",
      "got it",
      "ho capito",
      "i agree",
      "ok",
      "okay",
      "prosegui",
      "va bene",
    ]),
    close: Object.freeze([
      "chiudi",
      "chiudi banner",
      "chiudi la finestra",
      "close",
      "dismiss",
      "hide",
      "nascondi",
      "x",
    ]),
  });
/** Reject is evaluated first: an opt-out label must never be read as acceptance. */
export const CONSENT_ACTION_PRIORITY: readonly ConsentAction[] = Object.freeze([
  "reject",
  "preferences",
  "accept",
  "close",
]);
/** Only these resource elements can load or preload an external consent component. */
export const CONSENT_HINT_ELEMENTS: readonly string[] = Object.freeze(["script", "iframe", "link"]);
export const CONSENT_HINT_ATTRIBUTE_SOURCES: readonly string[] = Object.freeze([
  "id",
  "class",
  "aria-label",
]);
export const CONSENT_CONTAINER_STRUCTURE = Object.freeze({
  dialogElement: "element:dialog",
  dialogRole: "role:dialog",
  alertDialogRole: "role:alertdialog",
  ariaModal: "aria:modal",
});

const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** NFKC + camelCase separation; identifiers are never retained, only vocabulary words. */
function words(value: string): string[] {
  return value
    .normalize("NFKC")
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/** "cookieconsent" is a concatenation of vocabulary words; "cookieshop" is not. */
function compositeTokens(word: string): string[] {
  if (word.length < 6 || word.length > 40) return [];
  const longestFirst = [...CONSENT_TOKENS].sort((a, b) => b.length - a.length);
  const parts: string[] = [];
  let rest = word;
  while (rest) {
    const next = longestFirst.find((token) => rest.startsWith(token));
    if (!next) return [];
    parts.push(next);
    rest = rest.slice(next.length);
  }
  return parts.length > 1 ? parts : [];
}

export function consentTokensIn(value: string): string[] {
  const found = new Set<string>();
  for (const word of words(value)) {
    const direct = TOKEN_ALIASES[word] ?? (CONSENT_TOKENS.includes(word) ? word : undefined);
    for (const token of direct ? [direct] : compositeTokens(word)) found.add(token);
  }
  return [...found].sort(compare);
}

export interface ConsentActionMatch {
  action: ConsentAction;
  terms: string[];
}

/**
 * Whole-word matching on a bounded vocabulary; unmatched labels stay unclassified.
 * A single generic word ("continua", "ok") only classifies a label that consists of that word,
 * so "Continua a leggere" is never read as acceptance; multi-word phrases may be contained.
 */
export function consentActionForLabel(value: string): ConsentActionMatch | null {
  const joined = words(value).join(" ");
  if (joined === "") return null;
  const text = ` ${joined} `;
  for (const action of CONSENT_ACTION_PRIORITY) {
    const terms = CONSENT_ACTION_VOCABULARY[action].filter((term) => {
      const needle = words(term).join(" ");
      return needle.includes(" ") ? text.includes(` ${needle} `) : joined === needle;
    });
    if (terms.length) return { action, terms: [...terms].sort(compare) };
  }
  return null;
}

/** A settings control such as "Preferenze cookie" is not a policy document candidate. */
export function isConsentSettingsControl(value: string): boolean {
  return consentTokensIn(value).length > 0 && consentActionForLabel(value) !== null;
}

export interface ConsentAttribute {
  name: string;
  value: string;
}

export interface ConsentContainerInput {
  tagName: string;
  role: string | undefined;
  ariaModal: boolean;
  attributes: readonly ConsentAttribute[];
}

/** Static hints only: element/role attributes, id/class/aria-label values and data-* names. */
export function consentContainerSignals(input: ConsentContainerInput): string[] {
  const signals = new Set<string>();
  for (const token of consentTokensIn(input.tagName)) signals.add(`tag:${token}`);
  if (input.tagName === "dialog") signals.add(CONSENT_CONTAINER_STRUCTURE.dialogElement);
  if (input.role === "dialog") signals.add(CONSENT_CONTAINER_STRUCTURE.dialogRole);
  if (input.role === "alertdialog") signals.add(CONSENT_CONTAINER_STRUCTURE.alertDialogRole);
  if (input.ariaModal) signals.add(CONSENT_CONTAINER_STRUCTURE.ariaModal);
  for (const attribute of input.attributes) {
    const name = attribute.name.toLowerCase();
    if (CONSENT_HINT_ATTRIBUTE_SOURCES.includes(name)) {
      for (const token of consentTokensIn(attribute.value)) signals.add(`${name}:${token}`);
      continue;
    }
    if (name.startsWith("data-"))
      for (const token of consentTokensIn(name)) signals.add(`data-attribute:${token}`);
  }
  return [...signals].sort(compare);
}

/** True only when a consent vocabulary token is present, not for structure alone. */
export function hasConsentTokenSignal(signals: readonly string[]): boolean {
  return signals.some((signal) =>
    CONSENT_TOKENS.includes(signal.slice(signal.lastIndexOf(":") + 1)),
  );
}
