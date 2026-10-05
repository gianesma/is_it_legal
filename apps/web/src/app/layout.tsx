import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { PRODUCT_NAME } from "@site-compliance/shared";
import "../env";
import "./globals.css";

/**
 * The product typefaces are Cabinet Grotesk (display) and Satoshi (body/UI), the
 * two fonts of the approved Neo-Brutalist direction. Both are self-hosted from
 * `src/fonts`: next/font/local bundles the exact WOFF2 files, preloads them and
 * serves them from the same origin — no runtime request to any CDN, no
 * third-party font package, and the files are never modified, converted or
 * subsetted. Provenance, licence and SHA-256 of both files are recorded in
 * `src/fonts/README.md` and re-verified by the test suite.
 *
 * `display: swap` keeps text visible while the variable fonts load.
 * `adjustFontFallback: false` is deliberate: the approved direction relies on the
 * real metrics of these faces, and a synthesised fallback would move the layout.
 */
const cabinetGrotesk = localFont({
  src: "../fonts/cabinet-grotesk-variable.woff2",
  variable: "--font-display",
  weight: "400 800",
  display: "swap",
  adjustFontFallback: false,
});

const satoshi = localFont({
  src: "../fonts/satoshi-variable.woff2",
  variable: "--font-body",
  weight: "400 900",
  display: "swap",
  adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: PRODUCT_NAME,
  description: "Analisi tecnica dei requisiti web.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="it" className={`${cabinetGrotesk.variable} ${satoshi.variable}`}>
      <body>{children}</body>
    </html>
  );
}
