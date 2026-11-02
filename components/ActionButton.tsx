"use client";
import { useState, useTransition } from "react";
import { errorMessage } from "@/lib/messages";
import type { ActionResult } from "@/lib/types";

/** A button that runs an action, shows pending state, and surfaces the error text. */
export function ActionButton({
  onAction,
  children,
  pendingLabel,
  testId,
  confirm,
  className = "",
}: {
  onAction: () => Promise<ActionResult<never> | ActionResult>;
  children: React.ReactNode;
  pendingLabel?: string;
  testId?: string;
  confirm?: string;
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
        className={`min-h-11 rounded border px-3 disabled:opacity-50 ${className}`}
        onClick={() => {
          if (confirm && !window.confirm(confirm)) return;
          setError(null);
          start(async () => {
            const r = await onAction();
            if (!r.ok) setError(errorMessage(r));
          });
        }}
      >
        {pending ? (pendingLabel ?? "…") : children}
      </button>
      {error && (
        <span role="alert" className="text-sm text-red-700">
          {error}
        </span>
      )}
    </span>
  );
}
