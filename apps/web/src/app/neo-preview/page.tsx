import React from "react";
import { notFound } from "next/navigation";
import localFont from "next/font/local";
import { buildPreviewResource } from "../../lib/scan-ui/preview-fixture";
import { NeoPreview } from "./preview";
import styles from "./preview.module.css";

const cabinet = localFont({
  src: "./fonts/cabinet-grotesk-variable.woff2",
  variable: "--neo-display",
  weight: "400 800",
  display: "swap",
  adjustFontFallback: false,
});
const satoshi = localFont({
  src: "./fonts/satoshi-variable.woff2",
  variable: "--neo-body",
  weight: "400 900",
  display: "swap",
  adjustFontFallback: false,
});

export default function NeoPreviewPage() {
  if (process.env.NODE_ENV !== "development" || process.env.SCAN_NEO_PREVIEW !== "1") notFound();
  return (
    <div className={`${styles.root} ${cabinet.variable} ${satoshi.variable}`}>
      <NeoPreview resource={buildPreviewResource()} />
    </div>
  );
}
