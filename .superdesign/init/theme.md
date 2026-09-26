# Theme ground truth

## Part 1 — compact tokens

Scope: existing Modern Product visual evidence for faithful reproduction only. New branch designs may replace the color/composition/component tokens completely. HARD CONSTRAINT in every generation: Inter is the principal and only product typeface; no serif/display/decorative faces. System monospace only for strictly technical values if needed. Existing Inter is loaded by next/font/google with latin subset, display swap and --font-inter; self-hosted at build time, no font files committed or runtime external asset requirement. No dark theme/provider or separate design-token file. No logo images: BrandGlyph is inline SVG.

- Body: background #fdfdfc; text #18181b; white #fff; selection #e0e7ff.
- Zinc scale used: 50 oklch(98.5% 0 none); 100 oklch(96.7% 0.001 286.375); 200 oklch(92% 0.004 286.32); 300 oklch(87.1% 0.006 286.286); 400 oklch(70.5% 0.015 286.067); 500 oklch(55.2% 0.016 285.938); 600 oklch(44.2% 0.017 285.786); 700 oklch(37% 0.013 285.805); 800 oklch(27.4% 0.006 286.033); 900 oklch(21% 0.006 285.885).
- Indigo: 50 oklch(96.2% 0.018 272.314); 200 oklch(87% 0.065 274.039); 300 oklch(78.5% 0.115 274.713); primary/focus 600 oklch(51.1% 0.262 276.966); hover 700 oklch(45.7% 0.24 277.023).
- Danger: red-50 oklch(97.1% 0.013 17.38), red-500 oklch(63.7% 0.237 25.331), red-600 oklch(57.7% 0.245 27.325), red-700 oklch(50.5% 0.213 27.518), red-800 oklch(44.4% 0.177 26.899).
- Warning: amber-50 oklch(98.7% 0.022 95.277), amber-200 oklch(92.4% 0.12 95.746), amber-500 oklch(76.9% 0.188 70.08); amber-600 oklch(66.6% 0.179 58.318), amber-700 oklch(55.5% 0.163 48.998), amber-800 oklch(47.3% 0.137 46.201).
- Information: blue-50 oklch(97% 0.014 254.604), blue-500 oklch(62.3% 0.214 259.815), blue-600 oklch(54.6% 0.245 262.881), blue-800 oklch(42.4% 0.199 265.638).
- Observed/no concern: emerald-50 oklch(97.9% 0.021 166.113), emerald-500 oklch(69.6% 0.17 162.48), emerald-600 oklch(59.6% 0.145 163.225), emerald-700 oklch(50.8% 0.118 165.612), emerald-800 oklch(43.2% 0.095 166.913). Every state uses text too.
- Font stack: var(--font-inter), ui-sans-serif, system-ui, Segoe UI, -apple-system, Helvetica Neue, Arial, Noto Sans, sans-serif. Type sizes used: 10px, xs 12px/16, sm 14px/20, base 16px/24, lg 18px/28, xl 20px/28, 2xl 24px/32, 3xl 30px/36, 4xl 36px/40, 5xl 48px/48; weights 400/500/600/700; tight tracking -0.025em, wide 0.025em, section tracking 0.14em; tight line-height 1.25, snug 1.375, relaxed 1.625.
- Spacing base 0.25rem (4px); half steps supported; common 6/8/12/16/20/24/32/40/48/64px. Max-width homepage/header/footer 64rem, hero 42rem and copy 36rem; preview 72rem. Form gaps 20px, padding 24→32px.
- Radius lg 8px, xl 12px, 2xl 16px, full 9999px. Border 1px; audit left edge 4px. Focus outline 2px, offset 2px. Controls minimum 44px, lg action 48px.
- shadow-sm: 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1). shadow-xl: 0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1); form applies zinc-900/5 shadow color.
- Tailwind defaults verified from installed theme.css: sm 40rem/640px, md 48rem/768px, lg 64rem/1024px, xl 80rem/1280px, 2xl 96rem/1536px. Actual UI uses sm and lg: form 1→2 columns, service cards 1→3, KPI grid 2→4→7; nav hidden under sm. Wrap report actions/filters.
- 150ms transitions, phase bar 500ms width; spinner and pulse only; reduced-motion disables transitions/animations. Print opens details, removes controls/shadows, inverts dark summary to light, prints source URLs.

## Part 2 — complete raw project theme sources

No tailwind.config file exists: Tailwind v4 CSS-first configuration below. The package-provided default theme was inspected for values above; it is not a custom project design system and is not duplicated.

## `apps/web/src/app/globals.css`

```css
@import "tailwindcss";
@source "../../../../packages/ui/src";

/* ---------------------------------------------------------------------------
 * Global styles — Modern Product. The palette is Tailwind's neutral/indigo/zinc
 * set with semantic status colors; the only custom token is the self-hosted
 * Inter variable font injected by next/font on <html>. No console-era tokens
 * remain: nothing references them and Tailwind emits no dead CSS.
 * ------------------------------------------------------------------------- */

@theme {
  --font-sans:
    var(--font-inter), ui-sans-serif, system-ui, "Segoe UI", -apple-system, "Helvetica Neue", Arial,
    "Noto Sans", sans-serif;
}

body {
  margin: 0;
  background: #fdfdfc;
  color: #18181b;
  font-family: var(--font-sans);
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}

:focus-visible {
  outline: 2px solid var(--color-indigo-600);
  outline-offset: 2px;
}

::selection {
  background: #e0e7ff;
}

/* Heavy motion is off by design; transitions are 150ms fades at most, and they are
 * disabled entirely for users who ask for reduced motion. */
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
  }
}

/* ---------------------------------------------------------------------------
 * Print: an essential, readable paper version of the report. Interactive chrome
 * disappears, the summary panel is inverted for paper, every expandable section
 * opens and source links print their URL.
 * ------------------------------------------------------------------------- */

@media print {
  body {
    background: #fff;
    color: #18181b;
  }

  .no-print {
    display: none !important;
  }

  /* The dark KPI panel would print white-on-white: on paper it becomes a light
   * surface with dark text, so hostname, metadata and counts stay legible. */
  [data-print-surface="summary"] {
    background: #fff !important;
    border: 1px solid #d4d4d8;
    color: #18181b !important;
  }

  [data-print-surface="summary"] * {
    color: #18181b !important;
  }

  /* Closed disclosures open on paper. The pseudo-element covers the browsers that
   * hide the content in the details slot; the attribute rule covers the rest. */
  details[data-expandable]:not([open])::details-content,
  details[data-expandable]:not([open]) > *:not(summary),
  [data-expandable="content"][hidden] {
    display: block !important;
  }

  [data-expandable] {
    break-inside: avoid;
  }

  /* An audit row and its heading are never split across pages. */
  li:has([data-expandable]) {
    break-inside: avoid;
  }

  h1,
  h2,
  h3 {
    break-after: avoid;
  }

  a[href^="http"]::after {
    content: " (" attr(href) ")";
    word-break: break-all;
  }

  [class*="shadow-"] {
    box-shadow: none !important;
  }
}
```

## `apps/web/postcss.config.mjs`

```js
export default { plugins: { "@tailwindcss/postcss": {} } };
```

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
