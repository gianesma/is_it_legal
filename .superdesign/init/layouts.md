# Shared layouts

There is no dashboard shell, sidebar, separate production report route or router config. RootLayout wraps both routes. The production homepage composes PillHeader, main max-width container and an inline footer; ReportView is rendered inside that same main container only for completed/partial jobs. The preview has a distinct development wrapper and is not production ground truth for the homepage width.

## `apps/web/src/app/layout.tsx`

```tsx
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
```

## PillHeader and BrandGlyph

Source: `packages/ui/src/index.tsx`. Full definitions below; complete containing module is in components.md. Header max-width 64rem, px 1rem, top 1rem; brand is a rounded border pill, navigation hidden below sm=40rem, action remains visible.

```tsx
export function BrandGlyph({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} aria-hidden="true" focusable="false">
      <path d="M2 3h12v10H2z" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M5 8h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** Compact pill header: brand on the left, quiet navigation, one action slot on the right. */
export function PillHeader({
  brand,
  nav,
  action,
  className = "",
}: {
  brand: ReactNode;
  nav?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header
      className={`mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 pt-4 ${className}`}
    >
      <div className="flex min-w-0 items-center gap-2 rounded-full border border-zinc-200 bg-white px-3 py-1.5 shadow-sm">
        {brand}
      </div>
      {nav && (
        <nav
          aria-label="Navigazione principale"
          className="hidden items-center gap-5 text-sm text-zinc-600 sm:flex"
        >
          {nav}
        </nav>
      )}
      {action && <div className="shrink-0">{action}</div>}
    </header>
  );
}
```

## Production page composition

Source: `apps/web/src/app/page.tsx`. Header and footer have max-width 64rem; main max-width 64rem with 1rem side gutters. Centered hero precedes overlapping rounded form. Optional scan-state area stays in the form. Terminal report follows form. Three service cards and footer follow report. Full page code is the direct generation context file, not duplicated here.

## Development-only preview wrapper

This wrapper is full source, not a new product page. It opts in under development with SCAN_PREVIEW_REPORT=1, otherwise /preview returns 404. No flag is enabled during init.

## `apps/web/src/app/preview/preview-report-client.tsx`

```tsx
"use client";

import { Alert, BrandGlyph, PillHeader } from "@site-compliance/ui";
import type { ScanResourceV1 } from "@site-compliance/shared/scan-api-v1";
import { PRODUCT_NAME } from "@site-compliance/shared";
import { ReportView } from "../../lib/scan-ui/report-presenter";

/** Client wrapper for the development-only report preview. */
export function PreviewReportClient({ resource }: { resource: ScanResourceV1 }) {
  return (
    <main className="mx-auto max-w-6xl px-4 pb-16 sm:px-6 lg:px-8">
      <PillHeader
        brand={
          <>
            <BrandGlyph className="h-4 w-4 text-indigo-600" />
            <span className="text-sm font-semibold">{PRODUCT_NAME}</span>
          </>
        }
        nav={<span className="text-zinc-400">anteprima report · fixture pubblica</span>}
      />
      <Alert variant="info" role="status" className="mt-6">
        <p>
          Anteprima di sviluppo con una fixture pubblica e redatta: nessun dato reale, nessuna
          scansione, nessuna rete. Il report reale usa gli stessi componenti e la stessa pipeline di
          presentazione.
        </p>
      </Alert>
      <ReportView resource={resource} onReset={() => window.scrollTo({ top: 0 })} />
    </main>
  );
}
```
