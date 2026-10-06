import { z } from "zod";
import { accountIdSchema } from "./account.js";
import { clientScopeHashSchema, opaqueJobIdSchema } from "./scan-lifecycle.js";

/**
 * Discriminated principal. It is produced by a future authentication adapter and handed to the
 * application layer already verified; nothing here authenticates a caller, and no HTTP header is
 * ever read as a principal. `anonymous` carries the hash of the anonymous client scope and
 * `account` carries the internal account identifier — never an email, a provider or a subject.
 */
export const scanPrincipalSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("anonymous"), clientScopeHash: clientScopeHashSchema }),
  z.strictObject({ kind: z.literal("account"), accountId: accountIdSchema }),
]);

/** Anonymous → account claim input; the account is always an internal one already resolved. */
export const scanClaimRequestSchema = z.strictObject({
  scanId: opaqueJobIdSchema,
  clientScopeHash: clientScopeHashSchema,
  accountId: accountIdSchema,
});

/** The ownership view of a scan; a full ManagedScanJob satisfies it. */
export interface ScanOwnership {
  clientScopeHash?: string | undefined;
  accountId?: string | undefined;
}

/**
 * The single ownership decision shared by every read surface — report page, PDF, JSON, future AI
 * prompt and future account dashboard. Routes must not compare scopes or accounts themselves.
 *
 * An account principal reaches exactly the scans of its own account. An anonymous principal
 * reaches exactly the unclaimed scan of its own scope: once a scan is claimed, anonymous access
 * is denied even to the scope that owned it, and no other account can ever reach it. Nothing here
 * grants access to legacy unscoped rows, which no principal can own.
 */
export function canAccessScan(principal: ScanPrincipal, ownership: ScanOwnership): boolean {
  if (principal.kind === "account")
    return ownership.accountId !== undefined && ownership.accountId === principal.accountId;
  return (
    ownership.accountId === undefined &&
    ownership.clientScopeHash !== undefined &&
    ownership.clientScopeHash === principal.clientScopeHash
  );
}

export type ScanPrincipal = z.infer<typeof scanPrincipalSchema>;
export type ScanClaimRequest = z.infer<typeof scanClaimRequestSchema>;
