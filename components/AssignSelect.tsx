"use client";
import { LoaderCircle } from "lucide-react";
import { useState, useTransition } from "react";
import { errorMessage } from "@/lib/messages";
import type { ActionResult } from "@/lib/types";

/** Social team: assign or reassign a story to an MSJ in one tap. */
export function AssignSelect({
  storyId,
  currentId,
  options,
  onAssign,
  disabled,
}: {
  storyId: string;
  currentId: string | null;
  options: { id: string; name: string }[];
  onAssign: (storyId: string, msjId: string) => Promise<ActionResult>;
  disabled?: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="inline-flex flex-col gap-1">
      <label className="inline-flex items-center gap-2 text-sm">
        <span className="sr-only">Assign to</span>
        <select
          value={currentId ?? ""}
          disabled={disabled || pending}
          data-testid={`assign-${storyId}`}
          onChange={(e) => {
            const id = e.target.value;
            if (!id) return;
            setError(null);
            start(async () => {
              const r = await onAssign(storyId, id);
              if (!r.ok) setError(errorMessage(r));
            });
          }}
          className={`min-h-10 rounded-full border px-3 text-sm font-semibold transition-colors duration-200 focus:border-blue focus:outline-none disabled:opacity-60 ${
            currentId ? "border-line-strong bg-bg text-ink" : "border-blue bg-blue-soft text-blue-ink"
          }`}
        >
          {!currentId && <option value="">Assign to…</option>}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        {pending && <LoaderCircle aria-hidden size={16} className="animate-spin text-ink-2" />}
      </label>
      {error && (
        <span role="alert" className="text-xs text-red">
          {error}
        </span>
      )}
    </span>
  );
}
