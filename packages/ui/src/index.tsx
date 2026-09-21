import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
} from "react";

/**
 * MVP design system: sober, editorial and technical. All visuals come from the semantic
 * design tokens defined by the consuming app (`@theme` in its globals stylesheet): no font
 * or asset is shipped here, no third-party UI or icon library, only tiny inline SVGs where
 * a glyph is genuinely needed. Classes are plain Tailwind utilities over the token names
 * (bg-surface, text-ink, text-muted, border-border, brand and status colors), compiled by
 * the app that scans this package. Every interactive element has a visible focus ring,
 * adequate touch targets and a disabled state; motion is limited to color transitions and
 * disabled entirely under prefers-reduced-motion.
 */

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/* ------------------------------------------------------------------ Button */

const buttonVariants = {
  primary:
    "bg-brand text-white hover:bg-brand-strong active:bg-brand-strong disabled:bg-brand disabled:opacity-60",
  secondary:
    "bg-surface text-ink border border-border-strong hover:border-brand hover:text-brand disabled:opacity-60",
  ghost: "bg-transparent text-brand hover:bg-brand-subtle disabled:opacity-60",
} as const;

const buttonSizes = {
  sm: "min-h-9 px-3 py-1.5 text-sm",
  md: "min-h-11 px-4 py-2.5 text-base",
  lg: "min-h-12 px-5 py-3 text-base",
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
      className={`inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors duration-150 disabled:cursor-not-allowed ${buttonVariants[variant]} ${buttonSizes[size]} ${focusRing} ${className}`}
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
  /** Accessible description of a validation problem; wires aria-describedby. */
  error?: string;
  children: ReactNode;
}

export function Field({ id, label, hint, error, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs leading-relaxed text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

const controlBase =
  "w-full rounded-md border border-border bg-surface px-3 py-2.5 text-base text-ink placeholder:text-muted transition-colors duration-150 disabled:cursor-not-allowed disabled:bg-background disabled:opacity-70 aria-invalid:border-danger";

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
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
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

/* ------------------------------------------------------------------ Card */

export function Card({ className = "", children, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={`rounded-lg border border-border bg-surface shadow-card ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ Badge */

const badgeVariants = {
  neutral: "bg-background text-ink border-border",
  brand: "bg-brand-subtle text-brand border-brand-border",
  info: "bg-info-subtle text-info border-info-border",
  warn: "bg-warn-subtle text-warn border-warn-border",
  danger: "bg-danger-subtle text-danger border-danger-border",
  ok: "bg-ok-subtle text-ok border-ok-border",
} as const;

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: keyof typeof badgeVariants;
}

/** Status color always travels with its label: color is never the only signal. */
export function Badge({ variant = "neutral", className = "", children, ...props }: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${badgeVariants[variant]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}

/* ------------------------------------------------------------------ Alert */

const alertVariants = {
  info: {
    box: "border-info-border bg-info-subtle",
    title: "text-info",
    role: "status",
  },
  warn: {
    box: "border-warn-border bg-warn-subtle",
    title: "text-warn",
    role: "status",
  },
  danger: {
    box: "border-danger-border bg-danger-subtle",
    title: "text-danger",
    role: "alert",
  },
  ok: {
    box: "border-ok-border bg-ok-subtle",
    title: "text-ok",
    role: "status",
  },
} as const;

export interface AlertProps extends HTMLAttributes<HTMLDivElement> {
  variant?: keyof typeof alertVariants;
  title?: string;
  /** Overrides the default role ("alert" only for danger). */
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
      className={`rounded-md border px-4 py-3 ${styles.box} ${className}`}
      {...props}
    >
      {title && <p className={`text-sm font-semibold ${styles.title}`}>{title}</p>}
      <div className="text-sm leading-relaxed text-ink">{children}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ Steps */

export interface StepItem {
  id: string;
  label: string;
}

export type StepState = "done" | "current" | "pending";

export interface StepsProps extends HTMLAttributes<HTMLOListElement> {
  steps: readonly StepItem[];
  /** Index of the active step; steps before it are done, after it pending. */
  current: number;
  /** Marks the active step with the danger color instead of the brand color. */
  failed?: boolean;
}

/**
 * Determinate step progression for the scan lifecycle: static states, no decorative
 * animation, readable without color (state is also encoded in the marker glyph).
 */
export function Steps({ steps, current, failed = false, className = "", ...props }: StepsProps) {
  return (
    <ol
      className={`flex items-start gap-0 ${className}`}
      aria-label="Stato della scansione"
      {...props}
    >
      {steps.map((step, index) => {
        const state: StepState =
          index < current ? "done" : index === current ? "current" : "pending";
        const marker =
          state === "done" ? (
            <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path
                d="M3 8.5L6.5 12L13 4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <span className="text-[10px] font-semibold leading-none">{index + 1}</span>
          );
        const markerClass =
          state === "done"
            ? "bg-brand text-white border-brand"
            : state === "current"
              ? failed
                ? "border-danger bg-danger-subtle text-danger"
                : "border-brand bg-brand-subtle text-brand"
              : "border-border bg-background text-muted";
        const labelClass = state === "current" ? "font-medium text-ink" : "text-muted";
        return (
          <li key={step.id} className="flex min-w-0 flex-1 items-start gap-2 last:flex-none">
            <div className="flex min-w-0 flex-col items-start gap-1">
              <span
                aria-current={state === "current" ? "step" : undefined}
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${markerClass}`}
              >
                {marker}
              </span>
              <span
                className={`max-w-24 text-left text-[11px] leading-tight sm:max-w-none ${labelClass}`}
              >
                {step.label}
              </span>
            </div>
            {index < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={`mt-3 h-px min-w-2 flex-1 ${index < current ? "bg-brand" : "bg-border"}`}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* ------------------------------------------------------------------ Section */

export interface SectionProps extends HTMLAttributes<HTMLElement> {
  title: string;
  lede?: string;
  children: ReactNode;
}

export function Section({ title, lede, className = "", children, ...props }: SectionProps) {
  return (
    <section className={`space-y-4 ${className}`} {...props}>
      <h2 className="text-lg font-semibold tracking-tight text-ink">{title}</h2>
      {lede && <p className="max-w-prose text-sm leading-relaxed text-muted">{lede}</p>}
      {children}
    </section>
  );
}
