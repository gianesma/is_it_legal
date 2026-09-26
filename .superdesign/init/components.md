# Shared UI component ground truth

Framework: Next.js 16.3.5 App Router, React 19.3.0, TypeScript ESM. Custom component library `@site-compliance/ui`; no third-party UI kit. Tailwind CSS 4.3.3 via PostCSS, no Tailwind config file. Sources inspected 2026-09-26. Existing Modern Product styles are reproduction evidence only, not direction constraints for the two fresh alternatives. Inter is mandatory in every design.

## Primitive export index

All live in `packages/ui/src/index.tsx`; full implementation follows once.

| Component        | Purpose                                     | Key props                                                              |
| ---------------- | ------------------------------------------- | ---------------------------------------------------------------------- |
| Button           | Accessible action with loading spinner      | variant primary/secondary/dark/quiet, size sm/md/lg, loading, disabled |
| Field            | Label with hint or error                    | id, label, hint, error, children                                       |
| TextInput        | Native input                                | invalid plus native input props                                        |
| Select           | Native select with inline chevron           | invalid plus native select props                                       |
| Alert            | Semantic notification                       | variant info/warn/danger/ok, title, role                               |
| ExpandableDetail | Native details/summary                      | summary, defaultOpen, children                                         |
| BrandGlyph       | Existing inline SVG brand mark              | className                                                              |
| PillHeader       | Brand, desktop navigation and action slot   | brand, nav, action                                                     |
| StatusPill       | Dot plus readable lifecycle label           | state, label                                                           |
| ProgressTrack    | Phase position, never fabricated percentage | ratio                                                                  |
| PhaseChips       | Ordered lifecycle stages                    | phases, current                                                        |
| FilterPills      | Outcome category filters with counts        | options, selected, onSelect, label                                     |
| KpiBlock         | Summary category count                      | label, value                                                           |
| AuditDisclosure  | Expandable audit row                        | edge, title, meta, outcome, children                                   |

## `packages/ui/src/index.tsx`

```tsx
import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";

/**
 * Shared primitive library — Modern Product art direction. Premium and compact: clean
 * near-white surfaces, pill-shaped chrome, soft elevation, indigo action color with
 * zinc neutrals, emerald/amber/red status colors that always travel with a text label.
 * These primitives are the single source used by the production homepage, the terminal
 * report and the development-only preview, so they cannot diverge. Motion is limited to
 * fades and one status pulse, disabled under prefers-reduced-motion. Interactive controls
 * keep a touch target of at least 44px and a visible focus ring. No remote assets: the
 * typeface comes from the app's self-hosted Inter.
 */

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600";

/* ------------------------------------------------------------------ Button */

const buttonVariants = {
  primary:
    "bg-indigo-600 text-white hover:bg-indigo-700 active:bg-indigo-700 disabled:bg-indigo-600 disabled:opacity-50",
  secondary:
    "bg-white text-zinc-700 border border-zinc-200 hover:border-zinc-400 disabled:opacity-50",
  dark: "bg-zinc-900 text-white hover:bg-zinc-700 disabled:opacity-50",
  quiet: "bg-transparent text-zinc-700 hover:bg-zinc-100 disabled:opacity-50",
} as const;

const buttonSizes = {
  sm: "min-h-11 px-3 py-2 text-sm",
  md: "min-h-11 px-4 py-2.5 text-sm",
  lg: "min-h-12 px-6 py-3 text-base",
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof buttonVariants;
  size?: keyof typeof buttonSizes;
  loading?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors duration-150 disabled:cursor-not-allowed ${buttonVariants[variant]} ${buttonSizes[size]} ${focusRing} ${className}`}
      {...props}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  );
}

function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`animate-spin ${className}`}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="8"
        cy="8"
        r="6"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.3"
        strokeWidth="2"
      />
      <path
        d="M8 2a6 6 0 0 1 6 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* ------------------------------------------------------------------ Field */

export interface FieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}

export function Field({ id, label, hint, error, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-zinc-700">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-zinc-500">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

const controlBase =
  "w-full rounded-xl border border-zinc-300 bg-white px-4 py-3 text-base text-zinc-900 shadow-sm placeholder:text-zinc-400 transition-colors duration-150 disabled:cursor-not-allowed disabled:bg-zinc-50 disabled:opacity-70 aria-invalid:border-red-500";

export interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function TextInput({ invalid = false, className = "", ...props }: TextInputProps) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={`${controlBase} ${focusRing} ${className}`}
      {...props}
    />
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export function Select({ invalid = false, className = "", children, ...props }: SelectProps) {
  return (
    <div className="relative">
      <select
        aria-invalid={invalid || undefined}
        className={`appearance-none pr-10 ${controlBase} ${focusRing} ${className}`}
        {...props}
      >
        {children}
      </select>
      <svg
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400"
        viewBox="0 0 16 16"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M4 6l4 4 4-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

/* ------------------------------------------------------------------ Alert */

const alertVariants = {
  info: { box: "bg-blue-50", title: "text-blue-800", role: "status" },
  warn: { box: "bg-amber-50", title: "text-amber-800", role: "status" },
  danger: { box: "bg-red-50", title: "text-red-800", role: "alert" },
  ok: { box: "bg-emerald-50", title: "text-emerald-800", role: "status" },
} as const;

export interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  variant?: keyof typeof alertVariants;
  title?: string;
  role?: "alert" | "status";
  children?: ReactNode;
}

export function Alert({
  variant = "info",
  title,
  role,
  className = "",
  children,
  ...props
}: AlertProps) {
  const styles = alertVariants[variant];
  return (
    <div
      role={role ?? styles.role}
      className={`rounded-xl px-4 py-3 ${styles.box} ${className}`}
      {...props}
    >
      {title && <p className={`text-sm font-semibold ${styles.title}`}>{title}</p>}
      <div className="text-sm leading-relaxed text-zinc-700">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ ExpandableDetail */

export function ExpandableDetail({
  summary,
  children,
  defaultOpen = false,
  className = "",
}: {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  return (
    <details open={defaultOpen} className={`group ${className}`} data-expandable>
      <summary
        className={`flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 text-sm font-medium text-zinc-700 hover:text-zinc-900 ${focusRing}`}
      >
        <svg
          className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 group-open:rotate-90"
          viewBox="0 0 16 16"
          aria-hidden="true"
          focusable="false"
        >
          <path
            d="M6 4l4 4-4 4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {summary}
      </summary>
      <div data-expandable="content" className="pb-2 pl-5">
        {children}
      </div>
    </details>
  );
}

/* ------------------------------------------------------------------ PillHeader */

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

/* ------------------------------------------------------------------ StatusPill */

export type PillState = "running" | "done" | "error" | "neutral" | "partial";

const pillState: Record<PillState, { dot: string; text: string }> = {
  running: { dot: "bg-indigo-600 animate-pulse", text: "text-indigo-700" },
  done: { dot: "bg-emerald-500", text: "text-emerald-700" },
  partial: { dot: "bg-amber-500", text: "text-amber-700" },
  error: { dot: "bg-red-500", text: "text-red-700" },
  neutral: { dot: "bg-zinc-400", text: "text-zinc-600" },
};

/** State pill: dot + label together, never color as the only signal. */
export function StatusPill({
  state,
  label,
  className = "",
}: {
  state: PillState;
  label: string;
  className?: string;
}) {
  const styles = pillState[state];
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium ${styles.text} ${className}`}
    >
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${styles.dot}`} />
      {label}
    </span>
  );
}

/* ------------------------------------------------------------------ ProgressTrack */

/** Deterministic phase track: shows the CURRENT phase progress, never an invented percent. */
export function ProgressTrack({ ratio, className = "" }: { ratio: number; className?: string }) {
  const clamped = Math.min(100, Math.max(0, Math.round(ratio * 100)));
  return (
    <div
      aria-hidden="true"
      className={`h-1.5 overflow-hidden rounded-full bg-zinc-100 ${className}`}
    >
      <span
        className="block h-full rounded-full bg-indigo-600 transition-[width] duration-500"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ PhaseChips */

export function PhaseChips({
  phases,
  current,
  className = "",
}: {
  phases: readonly { key: string; label: string }[];
  current: number;
  className?: string;
}) {
  return (
    <ol className={`flex flex-wrap gap-2 ${className}`}>
      {phases.map((phase, index) => (
        <li
          key={phase.key}
          className={`rounded-full px-3 py-1 text-xs ${
            index === current
              ? "bg-indigo-600 font-medium text-white"
              : index < current
                ? "bg-emerald-50 text-emerald-700"
                : "bg-zinc-100 text-zinc-400"
          }`}
        >
          {phase.label}
        </li>
      ))}
    </ol>
  );
}

/* ------------------------------------------------------------------ FilterPills */

export interface PillOption {
  key: string;
  label: string;
  count: number;
}

export function FilterPills({
  options,
  selected,
  onSelect,
  label,
  className = "",
}: {
  options: readonly PillOption[];
  selected: string;
  onSelect: (key: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={`flex flex-wrap gap-2 ${className}`}>
      {options.map((option) => {
        const active = option.key === selected;
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(option.key)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm transition-colors ${active ? "bg-zinc-900 font-medium text-white" : "border border-zinc-200 bg-white text-zinc-600 hover:border-zinc-400"} ${focusRing}`}
          >
            {option.label}
            <span className="text-xs tabular-nums text-zinc-400">{option.count}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ KpiBlock */

export function KpiBlock({
  label,
  value,
  className = "",
}: {
  label: string;
  value: string;
  className?: string;
}) {
  return (
    <div className={`rounded-lg bg-white/5 px-3 py-2 ${className}`}>
      <p className="text-[10px] leading-tight uppercase tracking-wide break-words text-zinc-400">
        {label}
      </p>
      <p className="mt-0.5 text-lg font-bold tabular-nums">{value}</p>
    </div>
  );
}

/* ------------------------------------------------------------------ AuditDisclosure */

export type AuditEdge = "danger" | "warn" | "info" | "ok" | "neutral";

const edgeColor: Record<AuditEdge, string> = {
  danger: "bg-red-500",
  warn: "bg-amber-500",
  info: "bg-blue-500",
  ok: "bg-emerald-500",
  neutral: "bg-zinc-300",
};

const edgeText: Record<AuditEdge, string> = {
  danger: "text-red-600",
  warn: "text-amber-600",
  info: "text-blue-600",
  ok: "text-emerald-600",
  neutral: "text-zinc-500",
};

/** Compact audit row: a colored left edge, progressive detail, label always next to color. */
export function AuditDisclosure({
  edge,
  title,
  meta,
  outcome,
  children,
  className = "",
}: {
  edge: AuditEdge;
  title: ReactNode;
  meta?: ReactNode;
  outcome: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`relative overflow-hidden rounded-xl border border-zinc-200 bg-white ${className}`}
    >
      <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${edgeColor[edge]}`} />
      <details className="group" data-expandable>
        <summary
          className={`flex min-h-11 cursor-pointer list-none items-center gap-3 py-3 pl-5 pr-4 ${focusRing}`}
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold break-words text-zinc-900">{title}</span>
            {meta && <span className="block text-xs break-words text-zinc-400">{meta}</span>}
          </span>
          <span className={`shrink-0 text-xs font-semibold ${edgeText[edge]}`}>{outcome}</span>
          <svg
            className="h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform duration-150 group-open:rotate-90"
            viewBox="0 0 16 16"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M6 4l4 4-4 4"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </summary>
        <div
          data-expandable="content"
          className="space-y-2 pb-4 pl-5 pr-4 text-sm leading-relaxed text-zinc-600"
        >
          {children}
        </div>
      </details>
    </div>
  );
}
```

## Form pattern

MarketSelector is shared by the form state: searchable country checkboxes, clear selection, mutually exclusive worldwide toggle and explanatory warning. Native controls, expanded state and disabled handling must survive.

## `apps/web/src/lib/scan-ui/market-selector.tsx`

```tsx
"use client";

import { useState } from "react";
import { SUPPORTED_COUNTRIES } from "./countries";

/**
 * Destination-market selector of the production form: same semantic values as the submitted
 * payload (the supported country codes and the worldwide flag), progressively expandable and
 * searchable, keyboard-operable native controls with touch targets of at least 44px.
 * The submitted payload is untouched — this is purely the presentation of the same state.
 */

/** Pure search over the supported countries (case-insensitive name and code). */
export function filterMarketCountries(query: string): readonly {
  code: string;
  name: string;
}[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return SUPPORTED_COUNTRIES;
  return SUPPORTED_COUNTRIES.filter((country) =>
    `${country.name} ${country.code}`.toLowerCase().includes(needle),
  );
}

/** Pure selection toggle with the same semantics as the production checkbox grid. */
export function toggleMarketCode(
  markets: readonly string[],
  code: string,
  checked: boolean,
): string[] {
  if (checked) return markets.includes(code) ? [...markets] : [...markets, code];
  return markets.filter((item) => item !== code);
}

export interface MarketSelectorProps {
  worldwide: boolean;
  onWorldwideChange(value: boolean): void;
  markets: string[];
  onMarketsChange(markets: string[]): void;
  className?: string;
  panelClassName?: string;
}

export function MarketSelector({
  worldwide,
  onWorldwideChange,
  markets,
  onMarketsChange,
  className = "",
  panelClassName = "",
}: MarketSelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const visible = filterMarketCountries(query);

  return (
    <div className={className}>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 shadow-sm transition-colors has-checked:border-indigo-300 has-checked:bg-indigo-50/50">
        <input
          type="checkbox"
          checked={worldwide}
          onChange={(event) => {
            onWorldwideChange(event.target.checked);
            if (event.target.checked) onMarketsChange([]);
          }}
          className="mt-1 h-5 w-5 shrink-0 accent-indigo-600"
        />
        <span className="text-sm text-zinc-800">
          <span className="font-medium">Mercato mondiale (worldwide)</span>
          <span className="block text-xs leading-relaxed text-zinc-500">
            Ambito esteso soggetto a revisione: non significa copertura mondiale.
          </span>
        </span>
      </label>

      <div className="mt-2">
        <button
          type="button"
          aria-expanded={open}
          disabled={worldwide}
          onClick={() => setOpen((value) => !value)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 shadow-sm hover:border-zinc-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {worldwide
            ? "Mercati: worldwide"
            : markets.length > 0
              ? `Mercati selezionati: ${markets.length}`
              : "Scegli i mercati di destinazione"}
          <span aria-hidden="true" className="ml-1 text-xs text-zinc-400">
            {open ? "▲" : "▼"}
          </span>
        </button>
        {!worldwide && markets.length > 0 && (
          <button
            type="button"
            onClick={() => onMarketsChange([])}
            className="ml-2 min-h-11 rounded-lg px-2 text-xs text-zinc-500 underline underline-offset-2 hover:text-zinc-800"
          >
            svuota
          </button>
        )}

        {open && !worldwide && (
          <div
            className={`mt-2 max-h-72 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-3 shadow-sm ${panelClassName}`}
          >
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cerca un paese…"
              aria-label="Cerca un paese"
              className="mb-2 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
            />
            <ul className="space-y-0.5">
              {visible.map((country) => (
                <li key={country.code}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-1 text-sm text-zinc-800">
                    <input
                      type="checkbox"
                      checked={markets.includes(country.code)}
                      onChange={(event) =>
                        onMarketsChange(
                          toggleMarketCode(markets, country.code, event.target.checked),
                        )
                      }
                      className="h-4 w-4 shrink-0 accent-indigo-600"
                    />
                    {country.name} ({country.code})
                  </label>
                </li>
              ))}
              {visible.length === 0 && (
                <li className="px-1 py-2 text-xs text-zinc-500">
                  Nessun paese corrisponde alla ricerca.
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
```

## `apps/web/src/lib/scan-ui/countries.ts`

```ts
/** Format-valid ISO 3166-1 codes covered by the supported documentary catalogs. */
export const SUPPORTED_COUNTRIES: readonly { code: string; name: string }[] = [
  { code: "AT", name: "Austria" },
  { code: "BE", name: "Belgio" },
  { code: "BG", name: "Bulgaria" },
  { code: "HR", name: "Croazia" },
  { code: "CY", name: "Cipro" },
  { code: "CZ", name: "Cechia" },
  { code: "DK", name: "Danimarca" },
  { code: "EE", name: "Estonia" },
  { code: "FI", name: "Finlandia" },
  { code: "FR", name: "Francia" },
  { code: "DE", name: "Germania" },
  { code: "GR", name: "Grecia" },
  { code: "HU", name: "Ungheria" },
  { code: "IE", name: "Irlanda" },
  { code: "IT", name: "Italia" },
  { code: "LV", name: "Lettonia" },
  { code: "LT", name: "Lituania" },
  { code: "LU", name: "Lussemburgo" },
  { code: "MT", name: "Malta" },
  { code: "NL", name: "Paesi Bassi" },
  { code: "PL", name: "Polonia" },
  { code: "PT", name: "Portogallo" },
  { code: "RO", name: "Romania" },
  { code: "SK", name: "Slovacchia" },
  { code: "SI", name: "Slovenia" },
  { code: "ES", name: "Spagna" },
  { code: "SE", name: "Svezia" },
  { code: "GB", name: "Regno Unito" },
] as const;

export type TargetMarketSelection = { kind: "worldwide" } | { kind: "countries"; codes: string[] };

export function toTargetMarkets(selection: TargetMarketSelection) {
  if (selection.kind === "worldwide") return [{ kind: "worldwide" } as const];
  return selection.codes.map((countryCode) => ({ kind: "country" as const, countryCode }));
}
```
