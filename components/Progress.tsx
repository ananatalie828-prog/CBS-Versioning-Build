import { Check } from "lucide-react";
import { PLATFORM_LABEL } from "@/lib/messages";
import type { ProgressVM } from "@/lib/view-models";

export function ProgressBar({ progress, label = "Posted" }: { progress: ProgressVM; label?: string }) {
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <div className="flex items-center gap-3">
      <div
        className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={progress.total}
        aria-valuenow={progress.done}
        aria-label={`${label} ${progress.done} of ${progress.total}`}
      >
        <div className={`h-full rounded-full transition-[width] duration-300 ${pct === 100 ? "bg-green" : "bg-blue"}`} style={{ width: `${pct}%` }} />
      </div>
      <span className="shrink-0 text-xs font-semibold text-ink-2 tabular-nums">
        {label} {progress.done}/{progress.total}
      </span>
    </div>
  );
}

/** One chip per suggested platform: green with a check once a link is saved. */
export function PlatformChips({ progress }: { progress: ProgressVM }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Platforms">
      {progress.platforms.map((p) => (
        <li
          key={p.platform}
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${p.posted ? "bg-green-soft text-green" : "bg-surface-2 text-ink-2"}`}
        >
          {p.posted && <Check aria-hidden size={12} strokeWidth={3} />}
          {PLATFORM_LABEL[p.platform]}
          <span className="sr-only">{p.posted ? "posted" : "not posted yet"}</span>
        </li>
      ))}
    </ul>
  );
}
