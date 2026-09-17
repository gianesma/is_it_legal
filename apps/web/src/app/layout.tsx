import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PRODUCT_NAME } from "@site-compliance/shared";
import "../env";
import "./globals.css";

export const metadata: Metadata = {
  title: PRODUCT_NAME,
  description: "Base di sviluppo per audit tecnici informativi di siti web pubblici.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
