"use client";
import { Check } from "lucide-react";
import { LENGTH_OPTIONS, timecode } from "@/lib/story-input";

/**
 * The target length choices, 00:15 to 01:45, as the platform step and the
 * Editor both show them. Recommended lengths are outlined in green.
 */
export function LengthOptions({ value, recommended = [], onPick, testIdPrefix = "length" }: { value: number | null; recommended?: number[]; onPick: (s: number) => void; testIdPrefix?: string }) {
  return (
    <div role="radiogroup" aria-label="Target length" className="flex flex-wrap gap-2">
      {LENGTH_OPTIONS.map((l) => {
        const on = value === l;
        const rec = recommended.includes(l);
        return (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={`${timecode(l)}${rec ? ", recommended" : ""}`}
            onClick={() => onPick(l)}
            data-testid={`${testIdPrefix}-${l}`}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-semibold tabular-nums transition-colors duration-200 ${
              on ? "border-blue bg-blue-soft text-blue-ink" : rec ? "border-green text-ink hover:bg-surface" : "border-line-strong text-ink hover:bg-surface"
            }`}
          >
            {on && <Check aria-hidden size={14} />}
            {timecode(l)}
          </button>
        );
      })}
    </div>
  );
}
