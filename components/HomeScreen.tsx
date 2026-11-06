"use client";
import { ArrowRight, ChevronRight, PenLine, TrendingUp, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { StoryInput } from "@/lib/story-input";
import type { HomeView } from "@/lib/view-models";
import { readStories, removeStory } from "./useCurrentStory";
import { btn, Notice, PageHeader, Pill, SectionTitle } from "./ui";

const CHARTBEAT_NOTE = {
  ok: null,
  stale: { tone: "amber", text: "Chartbeat data is more than 30 minutes old." },
  expired: { tone: "amber", text: "Chartbeat data is more than 2 hours old, so its picks are hidden until it refreshes." },
  no_data: { tone: "neutral", text: "No Chartbeat data yet." },
  none: { tone: "neutral", text: "No trending stories right now." },
} as const;

/** The open hub's front door: version your own story, or start from what's trending. */
export function HomeScreen({ view }: { view: HomeView }) {
  const [stories, setStories] = useState<StoryInput[]>([]);
  useEffect(() => {
    // Reading browser storage after mount is the point of this effect.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStories(readStories());
  }, []);
  const note = CHARTBEAT_NOTE[view.state];

  return (
    <div className="flex flex-col gap-8">
      <PageHeader eyebrow="CBS Stations" title="MSJ Hub" subtitle="Turn a finished story into its social versions: where it should post, what to make, and how." />

      <section aria-labelledby="start" data-testid="start-card" className="flex flex-col gap-4 rounded-3xl bg-blue-soft/60 p-5 ring-1 ring-blue/15 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-blue text-white">
            <PenLine aria-hidden size={20} />
          </span>
          <div className="flex flex-col gap-1">
            <h2 id="start" className="text-xl font-bold tracking-tight">
              What story are you versioning?
            </h2>
            <p className="text-ink-2">Answer a few questions. The hub recommends where it should post and the pieces to make for each platform.</p>
          </div>
        </div>
        <Link href="/version?new=1" data-testid="start-new" className={`${btn.base} ${btn.primary} self-start`}>
          Start a new story
          <ArrowRight aria-hidden size={18} />
        </Link>
        {stories.length > 0 && (
          <div className="flex flex-col gap-2" data-testid="continue-list">
            <p className="text-sm font-semibold text-ink-2">Continue a story</p>
            <ul className="flex flex-col gap-1.5">
              {stories.map((s) => (
                <li key={s.id} className="flex items-center gap-1">
                  <Link
                    href={`/version?id=${encodeURIComponent(s.id)}`}
                    data-testid="resume"
                    className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-bg px-4 text-sm font-semibold ring-1 ring-line transition-colors duration-200 hover:ring-blue"
                  >
                    <span className="shrink-0 text-ink-3">Continue:</span>
                    <span className="truncate">{s.title.trim() || "Untitled story"}</span>
                    {s.tone && <span className="ml-auto hidden shrink-0 text-xs font-normal text-ink-3 sm:inline">{s.tone === "light" ? "Light" : "Serious"}</span>}
                  </Link>
                  <button
                    type="button"
                    data-testid="remove-story"
                    aria-label={`Remove ${s.title.trim() || "untitled story"}`}
                    title="Remove from this device"
                    onClick={() => {
                      if (!window.confirm(`Remove "${s.title.trim() || "Untitled story"}" from this device?`)) return;
                      removeStory(s.id);
                      setStories(readStories());
                    }}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-3 transition-colors duration-200 hover:bg-surface-2 hover:text-red"
                  >
                    <X aria-hidden size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section aria-labelledby="trending" data-testid="chartbeat-list" data-state={view.state} className="flex flex-col gap-3">
        <SectionTitle id="trending" count={view.chartbeat.length || undefined}>
          <span className="inline-flex items-center gap-2">
            <TrendingUp aria-hidden size={18} className="text-blue" />
            Or start from what&apos;s trending on Chartbeat
          </span>
        </SectionTitle>
        <p className="-mt-1 text-sm text-ink-2">Pick a story and the questions come pre-filled. Add your script to get drafts.</p>
        {note && <Notice tone={note.tone}>{note.text}</Notice>}
        <ul className="flex flex-col gap-2">
          {view.chartbeat.map((s) => (
            <li key={s.id}>
              <Link
                href={`/version?from=${s.id}`}
                data-testid="chartbeat-story"
                className="group flex items-start gap-3 rounded-2xl bg-surface p-4 transition-colors duration-200 hover:bg-surface-2"
              >
                <span className="flex min-w-0 flex-1 flex-col gap-2">
                  <span className="flex flex-wrap items-center gap-1.5">
                    {s.tone && <Pill tone={s.tone === "light" ? "amber" : "neutral"}>{s.tone === "light" ? "Light" : "Serious"}</Pill>}
                    {s.concurrents > 0 && <span className="text-xs text-ink-2 tabular-nums">{s.concurrents.toLocaleString()} reading now</span>}
                  </span>
                  <span className="leading-snug font-semibold text-pretty">{s.title}</span>
                </span>
                <ChevronRight aria-hidden size={18} className="mt-1 shrink-0 text-ink-3 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
