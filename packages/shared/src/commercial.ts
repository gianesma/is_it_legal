import { z } from "zod";

/**
 * The single commercial product of this increment, described in code so that no route, presenter
 * or client ever supplies it.
 *
 * The price is a *presentation* value until a payment provider is integrated: nothing here reads a
 * price, a currency or a product code from a request, and the value below is the only authoritative
 * one. Checkout, subscriptions, credit packs and automatic renewal do not exist and are explicitly
 * excluded by the shape of the catalog entry.
 */
export const ENTITLEMENT_PRODUCT_CODE = "full_report_single_v1" as const;

/** ISO 4217 code of the only currency this catalog is denominated in. */
export const PRODUCT_CURRENCY = "EUR" as const;
/** Canonical minor-unit amount (cents): never a float, never a locale-formatted string. */
export const PRODUCT_PRICE_MINOR_UNITS = 890 as const;
/** Presentation form of the same amount, VAT included where applicable. */
export const PRODUCT_PRICE_DISPLAY = "€8,90" as const;

export const fullReportProductCodeSchema = z.literal(ENTITLEMENT_PRODUCT_CODE);

/**
 * One purchase unlocks exactly one report. Every exclusion is part of the contract, not a comment:
 * a future product would be a new, separately reviewed entry.
 */
export const FULL_REPORT_PRODUCT = Object.freeze({
  code: ENTITLEMENT_PRODUCT_CODE,
  kind: "one_time",
  scope: "single_report",
  currency: PRODUCT_CURRENCY,
  priceMinorUnits: PRODUCT_PRICE_MINOR_UNITS,
  priceDisplay: PRODUCT_PRICE_DISPLAY,
  /** The displayed amount already includes VAT where it applies. */
  priceIncludesTax: true,
  subscription: false,
  creditPack: false,
  autoRenew: false,
} as const);

export type FullReportProduct = typeof FULL_REPORT_PRODUCT;
export type FullReportProductCode = z.infer<typeof fullReportProductCodeSchema>;

/**
 * The two durations of the commercial policy, stated once.
 *
 * They are not a second setting: each one is the default of the retention variable that enforces
 * it (`SCAN_RETENTION_UNPAID_REPORT_DAYS` and `SCAN_RETENTION_ENTITLEMENT_DAYS`), and the
 * interface composes its copy from the same constant. There is therefore nothing to keep in sync
 * between what a visitor is told and what the sweep does — unless an operator overrides the
 * retention variable, which is exactly the residual limit documented in `docs/security.md`.
 */

/** How long a terminal scan no entitlement protects stays readable, free projection included. */
export const REPORT_FREE_PREVIEW_DAYS = 7 as const;

/** How long an unlocked report stays available, counted from the grant. */
export const REPORT_UNLOCKED_AVAILABILITY_DAYS = 365 as const;
