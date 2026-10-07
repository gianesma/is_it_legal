import { z } from "zod";
import { accountIdSchema } from "./account.js";
import { opaqueJobIdSchema } from "./scan-lifecycle.js";
import { canAccessScan } from "./scan-ownership.js";
import type { ScanOwnership, ScanPrincipal } from "./scan-ownership.js";

/**
 * Provider-neutral commercial entitlement: the record that says one account bought one product for
 * one scan. Nothing here names a payment provider, carries an email address, a card, a receipt or
 * any other personal data, and no route or client value is ever authoritative for any of it.
 *
 * Three decisions are kept deliberately separate, and only their combination unlocks the complete
 * report:
 *
 * - the anonymous proof (`clientScopeHash` cookie) lets a visitor follow the scan and read the
 *   free preview;
 * - account ownership proves the scan belongs to the caller, and on its own unlocks nothing;
 * - an active entitlement unlocks the complete content, but only for the account that owns the
 *   scan — an entitlement of a different account is ignored.
 *
 * `expired` is derived, never stored: the row holds `active` or `revoked`, and every read resolves
 * the third state against the database clock. Storing it would need a sweep that a stopped
 * process would silently skip, and would let a row claim a state its own `expires_at` contradicts.
 * The observable result is identical: a caller holding an entitlement past its expiry sees
 * exactly what a caller whose entitlement was revoked sees.
 */

/** Opaque internal identifier, generated internally and never derived from a provider value. */
export const entitlementIdSchema = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_-]+$/);

/** Stable lowercase product key; the catalog owns the list of valid values. */
export const entitlementProductCodeSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9][a-z0-9_]*$/);

/** Payment provider key: lowercase and free of personal data, exactly like an authentication one. */
export const entitlementProviderSchema = z
  .string()
  .min(1)
  .max(32)
  .regex(/^[a-z0-9][a-z0-9._-]*$/);

/**
 * The provider's own identifier for the transaction. Printable, non-whitespace ASCII only, so it
 * can never inject a separator, a control character or a line break into a log entry or a report.
 */
export const entitlementExternalReferenceSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[!-~]+$/);

/** The two stored states plus the one derived from `expires_at` against the database clock. */
export const entitlementStateSchema = z.enum(["active", "expired", "revoked"]);

export const reportEntitlementSchema = z
  .strictObject({
    id: entitlementIdSchema,
    accountId: accountIdSchema,
    scanId: opaqueJobIdSchema,
    productCode: entitlementProductCodeSchema,
    /** Already resolved by the repository clock: never recomputed from a caller-supplied time. */
    state: entitlementStateSchema,
    grantedAt: z.iso.datetime(),
    expiresAt: z.iso.datetime().nullable(),
    revokedAt: z.iso.datetime().nullable(),
    provider: entitlementProviderSchema,
    externalReference: entitlementExternalReferenceSchema.nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .superRefine((entitlement, context) => {
    const issue = (message: string) => context.addIssue({ code: "custom", message });
    if ((entitlement.state === "revoked") !== (entitlement.revokedAt !== null))
      issue("Revocation must be timestamped exactly when revoked");
    if (
      entitlement.revokedAt !== null &&
      Date.parse(entitlement.revokedAt) < Date.parse(entitlement.grantedAt)
    )
      issue("Revocation cannot predate the grant");
    if (
      entitlement.expiresAt !== null &&
      Date.parse(entitlement.expiresAt) <= Date.parse(entitlement.grantedAt)
    )
      issue("Expiry must follow the grant");
    if (Date.parse(entitlement.updatedAt) < Date.parse(entitlement.createdAt))
      issue("Invalid entitlement timestamps");
  });

/**
 * The complete grant input. The account, the scan, the product, the provider and the reference are
 * all supplied by trusted internal code — a future payment webhook after it verified its own
 * signature, or a test. None of them is accepted from an HTTP request body or query.
 */
export const entitlementGrantSchema = z.strictObject({
  accountId: accountIdSchema,
  scanId: opaqueJobIdSchema,
  productCode: entitlementProductCodeSchema,
  provider: entitlementProviderSchema,
  externalReference: entitlementExternalReferenceSchema.optional(),
  /** Absent means the entitlement does not expire; it is never taken from the client. */
  expiresAt: z.iso.datetime().optional(),
});

export const entitlementGrantResultSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("granted"), entitlement: reportEntitlementSchema }),
  z.strictObject({ status: z.literal("existing"), entitlement: reportEntitlementSchema }),
  /** The scan does not exist or belongs to another account: indistinguishable on purpose. */
  z.strictObject({ status: z.literal("not_found") }),
  /** The same provider reference already points at a different account, scan or product. */
  z.strictObject({ status: z.literal("conflict") }),
]);

export const entitlementRevokeResultSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("revoked"), entitlement: reportEntitlementSchema }),
  z.strictObject({ status: z.literal("not_found") }),
]);

/**
 * The single access policy for every surface that carries complete content: the report view, the
 * PDF, the complete JSON and the AI prompt all map exactly this value, so none of them can drift
 * into a different decision.
 *
 * It is pure and total. Ownership is decided first, by the shared `canAccessScan`, so a denial is
 * always the same non-enumerable outcome; authentication is required only when the owner is not an
 * account; and an entitlement is consulted only for the owning account, so another account's
 * entitlement can never unlock anything.
 */
export const reportAccessDecisionSchema = z.discriminatedUnion("outcome", [
  /** Not the owner, or no usable principal at all: the caller must not learn the scan exists. */
  z.strictObject({ outcome: z.literal("denied") }),
  /** The owner proved possession with the anonymous scope but is not an authenticated account. */
  z.strictObject({ outcome: z.literal("authentication_required") }),
  /** The owning account holds no entitlement, or one that is expired or revoked. */
  z.strictObject({
    outcome: z.literal("locked"),
    reason: z.enum(["none", "expired", "revoked"]),
  }),
  z.strictObject({ outcome: z.literal("unlocked") }),
]);

export function decideReportAccess(input: {
  principal: ScanPrincipal | null;
  ownership: ScanOwnership;
  entitlement: ReportEntitlement | null;
}): ReportAccessDecision {
  const { principal, ownership, entitlement } = input;
  if (principal === null || !canAccessScan(principal, ownership)) return { outcome: "denied" };
  if (principal.kind !== "account") return { outcome: "authentication_required" };
  // A missing entitlement and one belonging to a different account are the same locked state.
  if (entitlement === null || entitlement.accountId !== principal.accountId)
    return { outcome: "locked", reason: "none" };
  if (entitlement.state === "active") return { outcome: "unlocked" };
  return { outcome: "locked", reason: entitlement.state };
}

/** Commercial flag of the free preview: only an unlocked decision shows it as unlocked. */
export function previewCommercial(decision: ReportAccessDecision): "locked" | "unlocked" {
  return decision.outcome === "unlocked" ? "unlocked" : "locked";
}

export type EntitlementState = z.infer<typeof entitlementStateSchema>;
export type ReportEntitlement = z.infer<typeof reportEntitlementSchema>;
export type EntitlementGrant = z.infer<typeof entitlementGrantSchema>;
export type EntitlementGrantResult = z.infer<typeof entitlementGrantResultSchema>;
export type EntitlementRevokeResult = z.infer<typeof entitlementRevokeResultSchema>;
export type ReportAccessDecision = z.infer<typeof reportAccessDecisionSchema>;
