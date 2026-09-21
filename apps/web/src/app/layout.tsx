import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter } from "next/font/google";
import { PRODUCT_NAME } from "@site-compliance/shared";
import "../env";
import "./globals.css";

/**
 * The product typeface is really Inter, self-hosted by Next at build time through
 * next/font/google: the variable font is bundled locally, preloaded by Next and served
 * from the same origin — no runtime request to Google. `display: swap` with the
 * metric-compatible fallback keeps layout shift negligible.
 */
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: PRODUCT_NAME,
  description: "Analisi tecnica dei requisiti web.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="it" className={inter.variable}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
