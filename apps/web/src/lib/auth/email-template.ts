/**
 * The message that carries a one-time code, as three deterministic parts: a subject, a text/plain
 * body and a minimal HTML body with the same meaning. Nothing here reads the clock, the network or
 * any configuration: the same input always renders the same bytes, so a retry of the same
 * issuance is byte-identical and a test can assert the whole message.
 *
 * What the message does not contain is the point of the whole file: no link, no account
 * identifier, no session token, no scanned address, no commercial promise, no image, no remote
 * resource of any kind. The recipient is never named in the body — the provider already knows who
 * it is delivering to, and the address would then live in a copy of the message.
 */

/** Stated once, so the text and the HTML cannot drift into two different promises. */
export const AUTH_EMAIL_SUBJECT = "Il tuo codice di accesso";

/** The sentence that closes the message, in both parts of it. */
const IGNORE_SENTENCE = "Se non hai richiesto questo codice, ignora questa email.";

export interface AuthenticationEmailContent {
  readonly subject: string;
  readonly text: string;
  readonly html: string;
}

export interface AuthenticationEmailContentInput {
  /** The public service name, from the same constant the interface shows. */
  readonly appName: string;
  /** The six-digit code, already validated: nothing else can reach the markup. */
  readonly code: string;
  /** Whole minutes until the code stops being valid, at least one. */
  readonly expiresInMinutes: number;
}

/**
 * The code this template can carry: exactly six digits, the length the composition configures.
 * Exported so the adapter refuses the same shape before it opens a connection, instead of letting
 * this guard fire after a request has already been prepared.
 */
export function isDeliverableCode(value: string): boolean {
  return /^[0-9]{6}$/.test(value);
}

/**
 * The only escaping this file needs, and it is applied to every interpolated value: the code is
 * already known to be six digits and the name is a constant, but a template that relies on its
 * callers to stay safe is one caller away from an injected tag.
 */
function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Renders the message. The inputs are validated here rather than trusted: a code that is not six
 * digits or a lifetime that is not a positive whole number of minutes is a defect in the caller,
 * and it must fail loudly instead of mailing a broken or a misleading message.
 */
export function renderAuthenticationEmail(
  input: AuthenticationEmailContentInput,
): AuthenticationEmailContent {
  const { appName, code, expiresInMinutes } = input;
  if (!isDeliverableCode(code)) throw new Error("Authentication code must be six digits");
  if (appName.length === 0) throw new Error("Service name must not be empty");
  if (!Number.isInteger(expiresInMinutes) || expiresInMinutes < 1)
    throw new Error("Expiry must be a whole number of minutes, at least one");
  // The singular is reachable: the shortest lifetime the configuration allows is one minute.
  const unit = expiresInMinutes === 1 ? "minuto" : "minuti";
  const expiry = `Il codice scade fra ${expiresInMinutes} ${unit} e può essere usato una sola volta.`;
  const text = [
    appName,
    "",
    `Il tuo codice di accesso è: ${code}`,
    "",
    expiry,
    "",
    IGNORE_SENTENCE,
  ].join("\n");
  const html = [
    "<!doctype html>",
    '<html lang="it">',
    "<head>",
    '<meta charset="utf-8">',
    `<title>${escapeHtml(AUTH_EMAIL_SUBJECT)}</title>`,
    "</head>",
    '<body style="margin:0;padding:24px;background:#f5f3ec;color:#1d1d1b;font-family:Arial,Helvetica,sans-serif;">',
    `<p style="margin:0 0 16px;font-size:14px;">${escapeHtml(appName)}</p>`,
    '<p style="margin:0 0 8px;font-size:16px;">Il tuo codice di accesso è:</p>',
    `<p style="margin:0 0 16px;font-size:32px;font-weight:bold;letter-spacing:6px;">${escapeHtml(code)}</p>`,
    `<p style="margin:0 0 16px;font-size:14px;">${escapeHtml(expiry)}</p>`,
    `<p style="margin:0;font-size:14px;">${escapeHtml(IGNORE_SENTENCE)}</p>`,
    "</body>",
    "</html>",
  ].join("\n");
  return { subject: AUTH_EMAIL_SUBJECT, text, html };
}
