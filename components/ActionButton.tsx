"use client";
import { LoaderCircle } from "lucide-react";
import { useState, useTransition } from "react";
import { errorMessage } from "@/lib/messages";
import type { ActionResult } from "@/lib/types";
import { btn } from "./ui";

type Variant = "primary" | "secondary" | "ghost" | "danger";

/** A button that runs an action, shows pending state, and surfaces the error text. */
export function ActionButton({
  onAction,
  children,
  pendingLabel,
  testId,
  confirm,
  variant = "secondary",
  pressed,
  className = "",
}: {
  onAction: () => Promise<ActionResult<never> | ActionResult>;
  children: React.ReactNode;
  pendingLabel?: string;
  testId?: string;
  confirm?: string;
  variant?: Variant;
  pressed?: boolean;
  className?: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col gap-1">
      <button
        type="button"
        data-testid={testId}
        disabled={pending}
        aria-busy={pending || undefined}
        aria-pressed={pressed}
        className={`${btn.base} ${btn[variant]} ${className}`}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          setError(null);
          start(async () => {
            const r = await onAction();
            if (!r.ok) setError(errorMessage(r));
          });
        }}
      >
        {pending && <LoaderCircle aria-hidden size={16} className="animate-spin" />}
        {pending ? (pendingLabel ?? children) : children}
      </button>
      {error && (
        <span role="alert" className="text-sm text-red">
          {error}
        </span>
      )}
    </span>
  );
}
