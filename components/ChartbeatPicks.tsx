import { ChevronRight, TrendingUp } from "lucide-react";
import Link from "next/link";
import type { HomeView } from "@/lib/view-models";
import { Notice, Pill } from "./ui";

const CHARTBEAT_NOTE = {
  ok: null,
  stale: { tone: "amber", text: "Chartbeat data is more than 30 minutes old." },
  expired: { tone: "amber", text: "Chartbeat data is more than 2 hours old, so its picks are hidden until it refreshes." },
  no_data: { tone: "neutral", text: "No Chartbeat data yet." },
  none: { tone: "neutral", text: "No trending stories right now." },
} as const;

/**
 * What's trending on Chartbeat, most important to post first. Picking one
 * fills in the story's name, platforms, length and material.
 */
export function ChartbeatPicks({ view }: { view: HomeView }) {
  const note = CHARTBEAT_NOTE[view.state];
  return (
    <section aria-labelledby="trending" data-testid="chartbeat-list" data-state={view.state} className="flex flex-col gap-3">
      <h2 id="trending" className="inline-flex items-center gap-2 text-lg font-bold">
        <TrendingUp aria-hidden size={18} className="text-blue" />
        Or pull a story from Chartbeat
      </h2>
      <p className="-mt-1 text-sm text-ink-2">
        Most important to post first, from what Chartbeat shows right now: how many are reading, where they came from and how long they stay. Pick one and
        its name and the next questions come pre-filled.
      </p>
      {note && <Notice tone={note.tone}>{note.text}</Notice>}
      <ul className="flex flex-col gap-2">
        {view.chartbeat.map((s) => (
          <li key={s.id}>
            <Link
              href={`/start?from=${s.id}`}
              data-testid="chartbeat-story"
              data-rank={s.rank}
              className="group flex items-start gap-4 rounded border border-line bg-bg p-4 transition-colors duration-200 hover:border-line-strong hover:bg-surface"
            >
              <span className="w-7 shrink-0 font-display text-2xl leading-none font-bold text-ink tabular-nums" aria-label={`Priority ${s.rank}`}>
                {s.rank}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-2">
                <span className="flex flex-wrap items-center gap-1.5">
                  {s.rank === 1 && <Pill tone="red">Post first</Pill>}
                  {s.tone && <Pill tone={s.tone === "light" ? "amber" : "neutral"}>{s.tone === "light" ? "Light" : "Serious"}</Pill>}
                  {s.concurrents > 0 && <span className="text-xs text-ink-2 tabular-nums">{s.concurrents.toLocaleString()} reading now</span>}
                </span>
                <span className="font-display text-[1.0625rem] leading-snug font-bold text-pretty">{s.title}</span>
                {s.why.length > 0 && (
                  <span className="text-sm text-ink-2" data-testid="chartbeat-why">
                    {s.why.join(" · ")}
                  </span>
                )}
                <span className="flex flex-col gap-1 border-t border-line pt-2 text-sm">
                  <span className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1" data-testid="chartbeat-post-to">
                    <span className="font-semibold">Post to</span>
                    {s.postTo.map((p, i) => (
                      <span key={p.platform} title={p.reason} className="text-ink">
                        {p.label}
                        {i < s.postTo.length - 1 && <span className="text-ink-3"> ·</span>}
                      </span>
                    ))}
                  </span>
                  <span data-testid="chartbeat-make">
                    <span className="font-semibold">Make</span> <span className="text-ink-2">{s.make}</span>
                  </span>
                </span>
              </span>
              <ChevronRight aria-hidden size={18} className="mt-1 shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
