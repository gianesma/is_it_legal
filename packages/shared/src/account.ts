import { z } from "zod";

/**
 * Provider-neutral account foundation. Nothing here authenticates anybody: a future
 * authentication adapter produces the verified principal consumed by the application layer,
 * and no route accepts one in this increment.
 *
 * None of these contracts stores email, password, one-time codes or payment profiles. The only
 * external value that is ever persisted is the pair (provider, subject), and it never leaves the
 * repository: no log line, public error message or report may carry it.
 */

/**
 * Opaque internal account identifier. Generated internally and never derived from an external
 * identity, an email address or a provider subject, so it carries no personal data on its own.
 */
export const accountIdSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_-]+$/);

/** External authentication provider key: lowercase, stable and free of personal data. */
export const authProviderSchema = z
  .string()
  .min(1)
  .max(32)
  .regex(/^[a-z0-9][a-z0-9._-]*$/);

/**
 * The one provider key the passwordless email-code flow resolves identities under. It names the
 * authentication system, never a person: the subject paired with it is that system's own stable
 * user identifier, and neither value is an email address, a code or a session token.
 */
export const EMAIL_CODE_AUTH_PROVIDER = "betterauth" satisfies z.infer<typeof authProviderSchema>;

/**
 * Provider-scoped subject. Printable, non-whitespace ASCII only, so a subject can never inject a
 * separator, a control character or a line break into a log entry, an error or a report.
 */
export const authSubjectSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[!-~]+$/);

/** The complete external identity: one pair resolves to exactly one account, forever. */
export const externalIdentitySchema = z.strictObject({
  provider: authProviderSchema,
  subject: authSubjectSchema,
});

/**
 * Idempotent identity resolution: `created` means the pair was unknown and the supplied account
 * was created for it; `existing` means an earlier resolution won and that account is unchanged.
 * A concurrent creation of the same identity can therefore never produce two accounts.
 */
export const accountResolutionSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("created"), accountId: accountIdSchema }),
  z.strictObject({ status: z.literal("existing"), accountId: accountIdSchema }),
]);

/** Sanitized lookup outcome: presence or absence of a pair, and nothing about its contents. */
export const accountLookupSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("found"), accountId: accountIdSchema }),
  z.strictObject({ status: z.literal("not_found") }),
]);

/**
 * Sanitized claim outcome. A wrong scope, an unknown scan, a scan already owned by a different
 * account and (for the owning account) a repeated claim are all indistinguishable: the repeat is
 * idempotent and reports exactly what the first claim reported.
 */
export const scanClaimOutcomeSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("claimed") }),
  z.strictObject({ status: z.literal("not_found") }),
]);

export type AccountId = z.infer<typeof accountIdSchema>;
export type AuthProvider = z.infer<typeof authProviderSchema>;
export type AuthSubject = z.infer<typeof authSubjectSchema>;
export type ExternalIdentity = z.infer<typeof externalIdentitySchema>;
export type AccountResolution = z.infer<typeof accountResolutionSchema>;
export type AccountLookup = z.infer<typeof accountLookupSchema>;
export type ScanClaimOutcome = z.infer<typeof scanClaimOutcomeSchema>;
