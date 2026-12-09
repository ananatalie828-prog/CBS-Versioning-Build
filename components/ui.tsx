import { Check } from "lucide-react";
import type { ReactNode } from "react";

/** A rounded choice: a checkbox among several picks, or a radio (`radio`) when only one can be on. */
export function ChoiceChip({ on, onClick, children, testId, radio = false, disabled = false }: { on: boolean; onClick: () => void; children: ReactNode; testId?: string; radio?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      role={radio ? "radio" : "checkbox"}
      aria-checked={on}
      disabled={disabled}
      onClick={onClick}
      data-testid={testId}
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${on ? "border-blue bg-blue-soft text-blue-ink" : "border-line-strong text-ink enabled:hover:bg-surface"}`}
    >
      {on && <Check aria-hidden size={14} />}
      {children}
    </button>
  );
}

/** Deck-style page header: blue eyebrow, big bold title, gray subtitle. */
export function PageHeader({ eyebrow, title, subtitle, aside }: { eyebrow?: string; title: string; subtitle?: ReactNode; aside?: ReactNode }) {
  return (
    <header className="flex flex-col gap-1.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          {eyebrow && <p className="text-sm font-semibold text-blue">{eyebrow}</p>}
          <h1 className="text-[2rem] leading-[1.15] font-bold text-balance sm:text-[2.25rem]">{title}</h1>
        </div>
        {aside}
      </div>
      {subtitle && <p className="text-base text-ink-2 text-pretty">{subtitle}</p>}
    </header>
  );
}

export function SectionTitle({ id, children, count }: { id: string; children: ReactNode; count?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <h2 id={id} className="text-xl font-bold">
        {children}
      </h2>
      {count != null && <span className="text-sm text-ink-2">{count}</span>}
    </div>
  );
}

type PillTone = "neutral" | "blue" | "green" | "amber" | "red" | "dark";
const PILL: Record<PillTone, string> = {
  neutral: "bg-surface-2 text-ink-2",
  blue: "bg-blue-soft text-blue-ink",
  green: "bg-green-soft text-green",
  amber: "bg-amber-soft text-amber-ink",
  red: "bg-red-soft text-red",
  dark: "bg-ink text-bg",
};

export function Pill({ tone = "neutral", children, testId }: { tone?: PillTone; children: ReactNode; testId?: string }) {
  return (
    <span data-testid={testId} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${PILL[tone]}`}>
      {children}
    </span>
  );
}

/** Small uppercase label like the deck's "BUILT INTO THE HUB" / "LINKED OUT" chips. */
export function Kicker({ tone = "neutral", children }: { tone?: "neutral" | "green" | "blue"; children: ReactNode }) {
  const color = tone === "green" ? "text-green" : tone === "blue" ? "text-blue-ink" : "text-ink-3";
  return <p className={`text-[0.6875rem] font-bold tracking-[0.08em] uppercase ${color}`}>{children}</p>;
}

export function Card({ children, className = "", as: As = "div", ...rest }: { children: ReactNode; className?: string; as?: "div" | "article" | "section" | "li" } & Record<string, unknown>) {
  return (
    <As className={`rounded border border-line bg-bg p-4 ${className}`} {...rest}>
      {children}
    </As>
  );
}

export function Notice({ tone = "neutral", children, role }: { tone?: "neutral" | "amber" | "red" | "blue"; children: ReactNode; role?: "status" | "alert" }) {
  const cls = tone === "amber" ? "bg-amber-soft text-amber-ink" : tone === "red" ? "bg-red-soft text-red" : tone === "blue" ? "bg-blue-soft text-blue-ink" : "bg-surface text-ink-2";
  return (
    <p role={role} className={`rounded-xl px-3.5 py-2.5 text-sm ${cls}`}>
      {children}
    </p>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line-strong px-4 py-6 text-center">
      <p className="font-semibold">{title}</p>
      {children && <p className="mt-1 text-sm text-ink-2">{children}</p>}
    </div>
  );
}

export const btn = {
  base: "inline-flex min-h-11 items-center justify-center gap-2 rounded px-4 text-[0.9375rem] font-semibold transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50",
  primary: "bg-ink text-bg hover:bg-ink/85",
  secondary: "bg-surface-2 text-ink hover:bg-line",
  ghost: "text-blue-ink hover:bg-blue-soft",
  danger: "bg-red-soft text-red hover:bg-red-soft/70",
};

export const field =
  "min-h-11 w-full min-w-0 rounded-xl border border-line-strong bg-bg px-3 text-base text-ink placeholder:text-ink-3 transition-colors duration-200 focus:border-blue focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-0";

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <span aria-hidden className="inline-flex shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold text-ink-2" style={{ width: size, height: size }}>
      {initials || "?"}
    </span>
  );
}
