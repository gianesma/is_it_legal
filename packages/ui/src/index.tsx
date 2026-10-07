import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  Ref,
  SelectHTMLAttributes,
} from "react";

/**
 * Shared primitive library — Neo-Brutalist art direction (docs/ui-art-direction.md),
 * promoted from the approved preview. Flat near-white surfaces, 2px black borders,
 * hard shadows with no blur, yellow/charcoal/sage palette, and buttons that move
 * under the finger instead of fading.
 *
 * These primitives are the single styled component layer used by the production
 * homepage and the terminal report, so they cannot diverge. Their class names
 * (`nb-*`) come from the host application's global stylesheet
 * (`apps/web/src/app/globals.css`), which is the one source of truth for the
 * design system; the package deliberately ships no CSS of its own because it is
 * built by tsc and cannot consume a stylesheet.
 *
 * Motion stays minimal — the press translation and the status pulse — and is
 * disabled entirely under prefers-reduced-motion. Interactive controls keep a
 * touch target of at least 44px and a visible focus ring. No remote assets.
 */

/* ------------------------------------------------------------------ Button */

const buttonVariants = {
  primary: "nb-button nb-button-black",
  secondary: "nb-button",
  dark: "nb-button nb-button-black",
  quiet: "nb-text-button",
} as const;

const buttonSizes = {
  sm: "min-h-11 text-sm",
  md: "min-h-11 text-sm",
  lg: "min-h-12 text-base",
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof buttonVariants;
  size?: keyof typeof buttonSizes;
  loading?: boolean;
  /**
   * React 19 hands `ref` to a function component as an ordinary prop, so no `forwardRef` is
   * needed: it travels with the rest and lands on the real button. The funnel uses it to return
   * focus to the call to action when the dialog closes.
   */
  ref?: Ref<HTMLButtonElement> | undefined;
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
      className={`${buttonVariants[variant]} ${buttonSizes[size]} ${className}`}
      {...props}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

function Spinner() {
  return (
    <svg className="nb-spinner" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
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
    <div className="nb-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="nb-fine">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="nb-field-error">
          {error}
        </p>
      )}
    </div>
  );
}

export interface TextInputProps extends InputHTMLAttributes<HTMLInputElement> {
  invalid?: boolean;
}

export function TextInput({ invalid = false, className = "", ...props }: TextInputProps) {
  return (
    <input aria-invalid={invalid || undefined} className={`nb-input ${className}`} {...props} />
  );
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  invalid?: boolean;
}

export function Select({ invalid = false, className = "", children, ...props }: SelectProps) {
  return (
    <select aria-invalid={invalid || undefined} className={`nb-input ${className}`} {...props}>
      {children}
    </select>
  );
}

/* ------------------------------------------------------------------ Alert */

const alertVariants = {
  info: "nb-alert",
  warn: "nb-alert nb-alert-warn",
  danger: "nb-alert nb-alert-danger",
  ok: "nb-alert nb-alert-ok",
} as const;

const alertRoles = {
  info: "status",
  warn: "status",
  danger: "alert",
  ok: "status",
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
  return (
    <div
      role={role ?? alertRoles[variant]}
      className={`${alertVariants[variant]} ${className}`}
      {...props}
    >
      {title && <p className="nb-alert-title">{title}</p>}
      <div>{children}</div>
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
    <details open={defaultOpen} className={`nb-expandable ${className}`} data-expandable>
      <summary>
        <span aria-hidden="true">↗</span>
        {summary}
      </summary>
      <div data-expandable="content" className="nb-expandable-body">
        {children}
      </div>
    </details>
  );
}

/* ------------------------------------------------------------------ PillHeader */

/** Product mark: the black square with the bolt, as in the approved direction. */
export function BrandGlyph({ className = "" }: { className?: string }) {
  return (
    <span aria-hidden="true" className={className}>
      ϟ
    </span>
  );
}

/** Fixed top bar: brand on the left, quiet anchors in the middle, one action slot. */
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
    <header className={`nb-header ${className}`}>
      <span className="nb-brand">{brand}</span>
      {nav && (
        <nav aria-label="Navigazione principale" className="nb-tabs">
          {nav}
        </nav>
      )}
      {action && <span className="nb-header-cta">{action}</span>}
    </header>
  );
}

/* ------------------------------------------------------------------ StatusPill */

export type PillState = "running" | "done" | "error" | "neutral" | "partial";

const pillState: Record<PillState, string> = {
  running: "nb-status nb-status-running",
  done: "nb-status nb-status-done",
  partial: "nb-status nb-status-partial",
  error: "nb-status nb-status-error",
  neutral: "nb-status nb-status-neutral",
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
  return (
    <span className={`${pillState[state]} ${className}`}>
      <span aria-hidden="true" className="nb-status-dot" />
      {label}
    </span>
  );
}

/* ------------------------------------------------------------------ ProgressTrack */

/** Deterministic phase track: shows the CURRENT phase progress, never an invented percent. */
export function ProgressTrack({ ratio, className = "" }: { ratio: number; className?: string }) {
  const clamped = Math.min(100, Math.max(0, Math.round(ratio * 100)));
  return (
    <div aria-hidden="true" className={`nb-progress ${className}`}>
      <span style={{ inlineSize: `${clamped}%` }} />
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
    <ol className={`nb-chips ${className}`}>
      {phases.map((phase, index) => (
        <li
          key={phase.key}
          aria-current={index === current ? "step" : undefined}
          data-state={index === current ? "current" : index < current ? "done" : "pending"}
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
    <div role="group" aria-label={label} className={`nb-filters ${className}`}>
      {options.map((option) => (
        <button
          key={option.key}
          type="button"
          aria-pressed={option.key === selected}
          onClick={() => onSelect(option.key)}
          className="nb-button"
        >
          {option.label} <span className="nb-count">({option.count})</span>
        </button>
      ))}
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
    <div className={className}>
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ AuditDisclosure */

export type AuditEdge = "danger" | "warn" | "info" | "ok" | "neutral";

/** Audit row: a jurisdictional outcome, progressively expandable, label always with the color. */
export function AuditDisclosure({
  edge,
  title,
  meta,
  outcome,
  outcomeKey,
  children,
  className = "",
}: {
  edge: AuditEdge;
  title: ReactNode;
  meta?: ReactNode;
  outcome: string;
  /** Machine-readable classification: lets the exclusive presentation counts be asserted on the DOM. */
  outcomeKey?: string;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <details
      className={`nb-audit ${className}`}
      data-edge={edge}
      data-outcome={outcomeKey}
      data-expandable
    >
      <summary>
        <span aria-hidden="true" className="nb-audit-mark">
          ↗
        </span>
        <span className="nb-audit-head">
          <strong>{title}</strong>
          {meta && <small>{meta}</small>}
        </span>
        <span className="nb-audit-outcome">{outcome}</span>
      </summary>
      <div data-expandable="content" className="nb-audit-body">
        {children}
      </div>
    </details>
  );
}
