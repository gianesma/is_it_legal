/** Centralized provisional identity; never impersonates a browser or another product. */
export const PRODUCT_NAME = "site-compliance-scanner";
export const SCANNER_VERSION = "0.1.0";
/** Identifiable application token on every request. */
export const DEFAULT_SCAN_USER_AGENT = `${PRODUCT_NAME}/${SCANNER_VERSION}` as const;
export const AUDIT_DISCLAIMER =
  "Audit informativo: non costituisce consulenza legale né certificazione di conformità." as const;
