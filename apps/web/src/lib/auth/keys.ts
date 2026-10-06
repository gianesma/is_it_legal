import { createHmac } from "node:crypto";

/**
 * Non-reversible, purpose-scoped identifier. The same input always yields the same digest, so it
 * is usable as a throttle bucket or as a delivery key, while the value it was derived from — an
 * address — can never be recovered from it.
 *
 * The purpose prefix keeps two uses of the same value in two different buckets, and the secret
 * keeps the digest out of reach of anyone who only sees the stored form.
 */
export function opaqueKey(secret: string, purpose: string, value: string): string {
  return createHmac("sha256", secret).update(`${purpose}\u0000${value}`, "utf8").digest("hex");
}
